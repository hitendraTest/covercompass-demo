// The pause switch and the run log, against a stand-in for GitHub and a throwaway repository.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { toRecord } from './record.mjs';

const root = mkdtempSync(join(tmpdir(), 'controls-'));
after(() => rmSync(root, { recursive: true }));

const needs = (results, outputs = {}) =>
  JSON.stringify(
    Object.fromEntries(
      ['ticket', 'work', 'check', 'publish', 'guard'].map((stage, i) => [
        stage,
        { result: results[i], outputs: outputs[stage] ?? {} },
      ]),
    ),
  );
const env = {
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_RUN_ID: '99',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_SHA: 'abc',
  ISSUE: '7',
  STARTED_BY: 'someone',
};

test('a record says where a run stopped and why', () => {
  const ok = Array(5).fill('success');
  const outputs = {
    ticket: { sha256: 't' },
    work: { sha256: 'p', model: 'm:free', use: '{"requests":3}' },
    publish: { pr: '12' },
  };
  const done = toRecord({ ...env, NEEDS: needs(ok, outputs) });
  assert.equal(done.result, 'success');
  assert.equal(done.stoppedAt, null);
  assert.deepEqual([done.ticketSha256, done.patchSha256, done.pullRequest], ['t', 'p', 12]);

  assert.deepEqual([done.model, done.use], ['m:free', { requests: 3 }]);

  const failed = ['success', 'success', 'failure', 'skipped', 'skipped'];
  const stopped = toRecord({ ...env, NEEDS: needs(failed) });
  assert.deepEqual([stopped.result, stopped.stoppedAt], ['failure', 'check']);
  assert.deepEqual([stopped.pullRequest, stopped.use], [null, null]);

  const paused = ['success', 'cancelled', 'skipped', 'skipped', 'skipped'];
  assert.equal(toRecord({ ...env, NEEDS: needs(paused) }).result, 'cancelled');
});

test('the log keeps every record, also when runs finish together, and never replaces one', async () => {
  const [repo, remote] = [join(root, 'log'), join(root, 'log.git')];
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  git('init', '-q', '--bare', remote);
  git('init', '-q', '-b', 'main', repo);
  cpSync(import.meta.dirname, join(repo, 'scripts/agent'), { recursive: true });
  const inRepo = ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  git(...inRepo, 'add', '-A');
  git(...inRepo, 'commit', '-qm', 'start');
  git(...inRepo, 'remote', 'add', 'origin', remote);
  const clones = [1, 2, 3].map((n) => {
    git('clone', '-q', repo, join(root, `clone${n}`));
    git('-C', join(root, `clone${n}`), 'remote', 'set-url', 'origin', remote);
    return join(root, `clone${n}`);
  });
  const add = (cwd, path, text) =>
    new Promise((resolve) => {
      const child = spawn('bash', ['scripts/agent/log.sh', path], { cwd, stdio: 'pipe' });
      child.on('close', resolve);
      child.stdin.on('error', () => {});
      child.stdin.end(text);
    });

  assert.equal(await add(clones[0], 'runs/1-1.json', '{"n":1}'), 0);
  const codes = await Promise.all(clones.map((c, i) => add(c, `runs/${i + 2}-1.json`, '{"n":2}')));
  assert.deepEqual(codes, [0, 0, 0]);
  assert.notEqual(await add(clones[0], 'runs/1-1.json', '{"n":9}'), 0);
  assert.notEqual(await add(clones[0], '../x.json', '{}'), 0);
  assert.notEqual(await add(clones[0], 'runs/9-1.json', 'not json'), 0);

  const files = git('-C', remote, 'ls-tree', '-r', '--name-only', 'agent-log').trim().split('\n');
  assert.deepEqual(files, ['runs/1-1.json', 'runs/2-1.json', 'runs/3-1.json', 'runs/4-1.json']);
  assert.match(git('-C', remote, 'show', 'agent-log:runs/1-1.json'), /"n": 1/);
});

// A stand-in for the GitHub CLI. Keeps the workflow state and the active runs in files. A cancelled
// run stays visible for one more look, as on GitHub.
const GH = `#!/bin/bash
cd "$(dirname "$0")"; echo "$*" >> calls
case "$*" in
  *PUT*disable*) [ -e stuck ] || echo disabled_manually > state ;;
  *PUT*enable*) echo active > state ;;
  *force-cancel*) rm -f run ;;
  *cancel*) [ -e stubborn ] || echo ending > run ;;
  *status=in_progress*) [ -e run ] || exit 0; echo 41; [ "$(cat run)" != ending ] || rm run ;;
  *status=*) ;;
  *) cat state ;;
esac
`;
function pause(action, files) {
  const bin = mkdtempSync(join(root, 'gh-'));
  mkdirSync(bin, { recursive: true });
  for (const [name, text] of Object.entries({ gh: GH, calls: '', ...files }))
    writeFileSync(join(bin, name), text);
  chmodSync(join(bin, 'gh'), 0o755);
  const { status } = spawnSync('bash', [join(import.meta.dirname, 'pause.sh'), action], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'o/r',
      WAIT: '0',
    },
  });
  const calls = execFileSync('cat', [join(bin, 'calls')], { encoding: 'utf8' });
  return { ok: status === 0, calls };
}

test('pause blocks new runs before it cancels the running one, once', () => {
  const { ok, calls } = pause('pause', { state: 'active', run: 'busy' });
  assert.ok(ok);
  assert.ok(calls.indexOf('/disable') < calls.indexOf('/runs/41/cancel'));
  assert.equal(calls.split('/runs/41/cancel').length, 2);
  assert.doesNotMatch(calls, /force-cancel/);
});

test('pause forces a run that does not stop', () => {
  const { ok, calls } = pause('pause', { state: 'active', run: 'busy', stubborn: '' });
  assert.ok(ok);
  assert.match(calls, /41\/force-cancel/);
});

test('pause fails loudly when GitHub does not block new runs', () => {
  assert.ok(!pause('pause', { state: 'active', stuck: '' }).ok);
});

test('pausing twice and resuming work, anything else is refused', () => {
  const again = pause('pause', { state: 'disabled_manually' });
  assert.ok(again.ok);
  assert.doesNotMatch(again.calls, /PUT/);
  const resume = pause('resume', { state: 'disabled_manually' });
  assert.ok(resume.ok);
  assert.match(resume.calls, /\/enable/);
  assert.ok(!pause('stop', { state: 'active' }).ok);
});
