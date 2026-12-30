import { useQuery } from '@tanstack/react-query';

type Version = { commit: string };

/** Shows which commit served this page, so a canary is visible in the browser. */
export function ReleaseBadge() {
  const { data } = useQuery({
    queryKey: ['version'],
    queryFn: async (): Promise<Version> => {
      const response = await fetch('/version.json');
      if (!response.ok) throw new Error('No version file');
      return response.json();
    },
    retry: false,
  });
  return (
    <span className="font-mono text-xs text-slate-400">
      release {data?.commit.slice(0, 7) ?? 'local'}
    </span>
  );
}
