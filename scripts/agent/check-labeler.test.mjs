import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

// A stand-in for the GitHub CLI that answers with $PERMISSION, or fails when it is empty.
const bin = mkdtempSync(join(tmpdir(), 'labeler-'));
writeFileSync(join(bin, 'gh'), '#!/bin/sh\n[ -n "$PERMISSION" ] && echo "$PERMISSION"\n');
chmodSync(join(bin, 'gh'), 0o755);
after(() => rmSync(bin, { recursive: true }));

const allowed = (login, permission) =>
  spawnSync('bash', [join(import.meta.dirname, 'check-labeler.sh'), login], {
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'owner/repo',
      PERMISSION: permission,
    },
  }).status === 0;

test('write and admin may start agent work', () => {
  assert.ok(allowed('octocat', 'write'));
  assert.ok(allowed('octocat', 'admin'));
});

test('everyone else may not, also when GitHub gives no answer', () => {
  for (const permission of ['read', 'none', '']) assert.ok(!allowed('octocat', permission));
  assert.ok(!allowed('some-app[bot]', 'write'));
});
