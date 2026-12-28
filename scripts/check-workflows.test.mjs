import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems } from './check-workflows.mjs';

const sha = 'a'.repeat(40);
const workflow = (step, permissions = '    permissions: {}\n') =>
  `on: push\npermissions: {}\njobs:\n  one:\n${permissions}    steps:\n      - ${step}\n`;

test('accepts full commit SHAs, local files and image digests', () => {
  for (const action of [
    `actions/checkout@${sha}`,
    `a/b/c@${sha} # v1`,
    './.github/actions/x',
    `docker://a@sha256:${'b'.repeat(64)}`,
  ])
    assert.deepEqual(problems(workflow(`uses: ${action}`)), []);
});

test('rejects tags, branches, short SHAs and image tags', () => {
  for (const action of [
    'actions/checkout@v7',
    'a/b@main',
    `a/b@${sha.slice(1)}`,
    'a/b',
    'docker://a:1',
    `a/b@v1 # ${sha}`,
  ])
    for (const step of [
      `uses: ${action}`,
      `uses: "${action}"`,
      `"uses": ${action}`,
      `{ name: x, uses: ${action} }`,
    ])
      assert.equal(problems(workflow(step)).length, 1, step);
});

test('rejects a job or workflow without permissions, and write-all', () => {
  assert.deepEqual(problems(workflow('run: x', '')), ['job one: no permissions']);
  assert.deepEqual(problems('on: push\njobs:\n  one:\n    permissions: {}\n'), [
    'no top-level permissions',
  ]);
  assert.equal(problems(workflow('run: x', '    permissions: write-all\n')).length, 1);
});
