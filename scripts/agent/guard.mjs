// The required check for agent branches. Reads the list of files a pull request changes from the
// GitHub API and posts the result on the pull request's last commit. It never checks out or runs
// anything from the pull request.
// Usage: node scripts/agent/guard.mjs <pull request number>   (needs GH_TOKEN, GITHUB_REPOSITORY)
import { pathToFileURL } from 'node:url';
import { isTest, protectedPaths } from './check-paths.mjs';

export const CONTEXT = 'Agent path guard';

export async function judge(number, api) {
  const pull = await api(`pulls/${number}`);
  const { sha, ref } = pull.head;
  if (!ref.toLowerCase().startsWith('agent/'))
    return { sha, state: 'success', description: 'Not an agent branch' };

  const files = [];
  for (let page = 1, batch; page === 1 || batch.length === 100; page++) {
    batch = await api(`pulls/${number}/files?per_page=100&page=${page}`);
    files.push(...batch);
  }
  // GitHub lists at most 3000 files, and a push can arrive in between. Never pass on a partial list.
  if (files.length !== pull.changed_files || (await api(`pulls/${number}`)).head.sha !== sha)
    return { sha, state: 'failure', description: 'Could not read the full list of files' };

  const paths = files.flatMap((file) => [file.filename, file.previous_filename ?? []].flat());
  const found = protectedPaths(paths);
  if (found.length)
    return {
      sha,
      state: 'failure',
      description: `Agents may not change ${found.length} protected file(s)`,
      found,
    };

  // A changed, moved or deleted test can hide a fault, so a person has to look. New tests are fine.
  const tests = files
    .filter((file) => file.status !== 'added')
    .map((file) => file.previous_filename ?? file.filename)
    .filter(isTest);
  const warning = tests.length ? `. REVIEW: changes ${tests.length} existing test(s)` : '';
  return {
    sha,
    state: 'success',
    description: `${files.length} file(s), none protected${warning}`,
    tests,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const number = process.argv[2];
  if (!/^\d+$/.test(number ?? '')) throw new Error('Give a pull request number');
  const api = async (path, body) => {
    const response = await fetch(
      `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${process.env.GH_TOKEN}`,
          Accept: 'application/vnd.github+json',
        },
        body: body && JSON.stringify(body),
      },
    );
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
    return response.json();
  };
  const { sha, state, description, found = [], tests = [] } = await judge(number, api);
  for (const path of found) console.error(`Protected: ${JSON.stringify(path)}`);
  for (const path of tests) console.log(`Existing test: ${JSON.stringify(path)}`);
  if (tests.length) console.log(`::warning::Review ${tests.length} changed existing test(s)`);
  await api(`statuses/${sha}`, { state, description, context: CONTEXT });
  console.log(`${state}: ${description}`);
  if (state !== 'success') process.exitCode = 1;
}
