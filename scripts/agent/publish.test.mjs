import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { protectedPaths } from './check-paths.mjs';

const root = mkdtempSync(join(tmpdir(), 'publish-'));
after(() => rmSync(root, { recursive: true }));
const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    cwd,
    encoding: 'utf8',
  });

// A throwaway repository with its own remote, and a stand-in for the GitHub CLI.
let count = 0;
function publish(change, issue = '7') {
  const dir = join(root, String(count++));
  const [repo, remote, bin] = ['repo', 'remote.git', 'bin'].map((name) => join(dir, name));
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho https://github.com/owner/repo/pull/12\n');
  chmodSync(join(bin, 'gh'), 0o755);
  git(dir, 'init', '-q', '--bare', remote);
  git(dir, 'init', '-q', '-b', 'main', repo);
  const write = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  cpSync(import.meta.dirname, join(repo, 'scripts/agent'), { recursive: true });
  write('src/app.ts', 'one\n');
  write('.github/workflows/ci.yml', 'name: CI\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
  git(repo, 'remote', 'add', 'origin', remote);
  git(repo, 'push', '-q', 'origin', 'main');
  change({ repo, write });
  git(repo, 'add', '-A');
  const patch = join(dir, 'agent.patch');
  writeFileSync(patch, git(repo, 'diff', '--cached', '--binary', '--no-renames', 'HEAD'));
  git(repo, 'reset', '-q', '--hard', 'HEAD');
  const { status } = spawnSync('bash', ['scripts/agent/publish.sh', issue, patch], {
    cwd: repo,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '99',
      GITHUB_OUTPUT: join(dir, 'output'),
    },
  });
  const branches = git(remote, 'for-each-ref', '--format=%(refname:short)').trim().split('\n');
  return { ok: status === 0, branches };
}

test('an ordinary change becomes an agent/* branch and leaves main alone', () => {
  const { ok, branches } = publish(({ write }) => write('src/app.ts', 'two\n'));
  assert.ok(ok);
  assert.deepEqual(branches, ['agent/issue-7-99', 'main']);
});

const refused = {
  'a change to a protected folder': ({ write }) => write('.github/workflows/ci.yml', 'x\n'),
  'a new file in a protected folder': ({ write }) => write('deploy/new.yaml', 'x\n'),
  'a change to the test command': ({ write }) => write('package.json', '{}\n'),
  'lint settings next to the code': ({ write }) => write('src/.eslintrc.json', '{}\n'),
  'a file moved out of a protected folder': ({ repo }) =>
    git(repo, 'mv', '.github/workflows/ci.yml', 'src/ci.yml'),
  'a symbolic link': ({ repo }) => symlinkSync('/etc/passwd', join(repo, 'src/link')),
  'an empty patch': () => {},
};
for (const [name, change] of Object.entries(refused))
  test(`refuses ${name} and pushes nothing`, () => {
    assert.deepEqual(publish(change), { ok: false, branches: ['main'] });
  });

test('refuses an issue number that is not a number', () => {
  assert.ok(!publish(({ write }) => write('src/app.ts', 'two\n'), '7; id').ok);
});

test('agents may change the app and its documents', () => {
  const allowed = [
    'src/pages/New.tsx',
    'src/lib/premium.test.ts',
    'src/deploy/a.ts',
    'src/config.ts',
    'docs/agent/ticket-7.md',
    'README.md',
    'index.html',
  ];
  assert.deepEqual(protectedPaths(allowed), []);
});

test('everything that judges or builds the work is protected', () => {
  const paths = [
    '.github/CODEOWNERS',
    'deploy/a',
    'platform/b/c',
    'scripts/x.sh',
    'Scripts/x.sh',
    'deploy',
    'package.json',
    'package-lock.json',
    'yarn.lock',
    '.npmrc',
    '.eslintrc.cjs',
    'eslint.config.js',
    'tsconfig.app.json',
    'vite.config.ts',
    'Dockerfile',
    'docker/nginx.conf',
    'tests/load.js',
    'a-new-tool.toml',
    // inside the allowed folders
    'src/.eslintrc.json',
    'src/lib/.prettierrc',
    'src/package.json',
    'src/tsconfig.json',
    'src/vite.config.ts',
    'src/node_modules/x/index.js',
    'src/api/generated/types.ts',
    'docs/architecture/openapi-phase1.yaml',
    'docs/Architecture/x',
    'src/AGENTS.md',
    'docs/AGENTS.override.md',
    'SRC/x.ts',
  ];
  assert.deepEqual(protectedPaths(paths), paths);
});
