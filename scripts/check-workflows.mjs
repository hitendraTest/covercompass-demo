// Fails when a workflow uses an action that is not pinned to a full commit SHA, or has a job that
// does not state its permissions. Reads lines, not YAML, so that no package is needed: anything it
// does not recognise counts as a problem.
// Usage: node scripts/check-workflows.mjs
import { globSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PINNED = /^(\.\/[\w./-]+|[\w.-]+\/[\w./-]+@[0-9a-f]{40}|docker:\/\/\S+@sha256:[0-9a-f]{64})$/;

export function problems(text, { workflow = true } = {}) {
  const found = [];
  const lines = text.split(/\r?\n/).map((line) => line.replace(/(^|\s)#.*$/, '').trimEnd());

  lines.forEach((line, index) => {
    const uses = /(?:^|[\s{,-])["']?uses["']?\s*:\s*(.*)$/.exec(line);
    if (!uses) return;
    const action = uses[1]
      .replace(/[,}].*$/, '')
      .trim()
      .replace(/^(["'])(.*)\1$/, '$2');
    if (!PINNED.test(action))
      found.push(`line ${index + 1}: not pinned to a full commit SHA: ${action}`);
  });
  if (!workflow) return found;

  if (lines.some((line) => /write-all/.test(line))) found.push('write-all is not allowed');
  if (!lines.some((line) => /^permissions:/.test(line))) found.push('no top-level permissions');
  const start = lines.indexOf('jobs:');
  if (start < 0) return [...found, 'no jobs found'];
  let job;
  const jobs = new Map();
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const name = /^ {2}(\S.*?):/.exec(line)?.[1];
    if (name) jobs.set((job = name), false);
    else if (/^ {4}permissions:/.test(line)) jobs.set(job, true);
  }
  if (!jobs.size) found.push('no jobs found');
  for (const [name, stated] of jobs) if (!stated) found.push(`job ${name}: no permissions`);
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = globSync('.github/{workflows,actions}/**/*.{yml,yaml}');
  let bad = files.length === 0;
  for (const file of files) {
    const workflow = file.startsWith('.github/workflows/');
    for (const problem of problems(readFileSync(file, 'utf8'), { workflow })) {
      console.error(`${file}: ${problem}`);
      bad = true;
    }
  }
  if (bad) process.exit(1);
  console.log(`${files.length} files: every action is pinned and every job states its permissions`);
}
