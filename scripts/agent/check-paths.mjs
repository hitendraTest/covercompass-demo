// The folders an agent may never change: they define the pipeline, the cluster and this rule.
// Usage: git diff --name-only --no-renames -z ... | node scripts/agent/check-paths.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PROTECTED = ['.github', 'deploy', 'platform', 'scripts'];

// Upper and lower case count as the same, because some computers treat them so.
export const protectedPaths = (paths) =>
  paths.filter((path) => PROTECTED.includes(path.split('/')[0].toLowerCase()));

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  const found = protectedPaths(paths);
  for (const path of found) console.error(`Protected: ${JSON.stringify(path)}`);
  if (found.length) process.exit(1);
  console.log(`${paths.length} changed file(s), none protected`);
}
