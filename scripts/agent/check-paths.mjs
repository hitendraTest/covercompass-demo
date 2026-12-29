// What an agent may change: the app and its documents. Everything else is protected, because it
// defines the pipeline, the cluster, the build or the checks that judge the agent's work. A new kind
// of config file is therefore protected without anyone adding it here.
// Usage: git diff --name-only --no-renames -z ... | node scripts/agent/check-paths.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ALLOWED = /^(src\/.|docs\/.|README\.md$|index\.html$)/;

// Protected inside the allowed folders too. The API contract is a decision for people, and the types
// are generated from it. Tools also read settings from files next to the code, and skip some folders.
const PROTECTED = [
  /^docs\/architecture(\/|$)/i,
  /^src\/api\/generated(\/|$)/i,
  /(^|\/)\./, // .eslintrc, .prettierrc, .editorconfig, .gitattributes, .semgrepignore
  /(^|\/)(node_modules|dist)(\/|$)/i,
  /(^|\/)(package|package-lock|tsconfig[^/]*|jsconfig)\.json$/i,
  /\.config\.[^/.]+$/i,
  /(^|\/)(agents|claude|gemini)(\.[^/]+)?\.md$/i, // instructions that the next agent would follow
];

export const protectedPaths = (paths) =>
  paths.filter((path) => !ALLOWED.test(path) || PROTECTED.some((rule) => rule.test(path)));

export const isTest = (path) => /\.test\.[cm]?[jt]sx?$/i.test(path);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  const found = protectedPaths(paths);
  for (const path of found) console.error(`Protected: ${JSON.stringify(path)}`);
  if (found.length) process.exit(1);
  console.log(`${paths.length} changed file(s), none protected`);
}
