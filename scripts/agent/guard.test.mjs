import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge } from './guard.mjs';

// Stands in for the GitHub API.
const github = (ref, files, { changed = files.length, laterSha = 'abc' } = {}) => {
  let reads = 0;
  return async (path) => {
    const page = Number(/&page=(\d+)/.exec(path)?.[1]);
    if (page) return files.slice((page - 1) * 100, page * 100);
    return { head: { ref, sha: reads++ ? laterSha : 'abc' }, changed_files: changed };
  };
};
const state = async (...args) => (await judge(5, github(...args))).state;
const file = (filename, previous_filename, status = 'modified') => ({
  filename,
  previous_filename,
  status,
});
const many = Array.from({ length: 250 }, (_, i) => file(`src/${i}.ts`));

test('an agent branch may change the app', async () => {
  assert.equal(await state('agent/issue-1-2', [file('src/a.ts'), file('README.md')]), 'success');
});

test('an agent branch may not change a protected file', async () => {
  for (const name of [
    '.github/workflows/agent-guard.yml',
    '.github/CODEOWNERS',
    'deploy/x',
    'platform/x',
    'scripts/agent/guard.mjs',
    'package.json',
    'tests/load.js',
  ])
    assert.equal(await state('agent/issue-1-2', [file('src/a.ts'), file(name)]), 'failure', name);
  assert.equal(await state('Agent/x', [file('scripts/x')]), 'failure');
});

test('sees files moved out of a protected folder, and files on later pages', async () => {
  assert.equal(await state('agent/x', [file('src/x.sh', 'scripts/x.sh')]), 'failure');
  assert.equal(await state('agent/x', many), 'success');
  assert.equal(await state('agent/x', [...many, file('deploy/x')]), 'failure');
});

test('points out changed, moved and deleted tests, but not new ones', async () => {
  const tests = async (...files) => (await judge(5, github('agent/x', files))).tests;
  assert.deepEqual(await tests(file('src/a.test.ts')), ['src/a.test.ts']);
  assert.deepEqual(await tests(file('src/a.test.ts', undefined, 'removed')), ['src/a.test.ts']);
  assert.deepEqual(await tests(file('src/a.ts', 'src/a.test.ts', 'renamed')), ['src/a.test.ts']);
  assert.deepEqual(await tests(file('src/b.test.ts', undefined, 'added'), file('src/b.ts')), []);
  const { state, description } = await judge(5, github('agent/x', [file('src/a.test.ts')]));
  assert.equal(state, 'success');
  assert.match(description, /REVIEW: changes 1 existing test/);
});

test('fails when the list is incomplete or the branch moved', async () => {
  assert.equal(await state('agent/x', many, { changed: 251 }), 'failure');
  assert.equal(await state('agent/x', many, { laterSha: 'def' }), 'failure');
});

test('other branches are left to code owners', async () => {
  assert.equal(await state('security-by-design', [file('scripts/x')]), 'success');
});
