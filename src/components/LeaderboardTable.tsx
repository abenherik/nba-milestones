export function LeaderboardTable({
  rows,
  valueHeader,
}: {
  rows: Array<{
    key: string;
    name: string;
    value: number;
    isActive?: boolean | null;
    inHunt?: boolean;
  }>;
  valueHeader: string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <table className="w-full min-w-[360px] text-sm">
        <thead className="bg-zinc-50 dark:bg-zinc-900">
          <tr>
            <th scope="col" className="w-16 px-4 py-2 text-left">#</th>
            <th scope="col" className="px-4 py-2 text-left">Player</th>
            <th scope="col" className="w-28 px-4 py-2 text-right">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key} className="border-t border-zinc-200 dark:border-zinc-800">
              <td className="px-4 py-2 text-zinc-500">{index + 1}</td>
              <td className="px-4 py-2">
                <span>{row.name}</span>
                {row.isActive === true && (
                  <span className="ml-2 inline-flex items-center rounded bg-green-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-green-800 dark:bg-green-900/40 dark:text-green-300">
                    Active
                  </span>
                )}
                {row.inHunt && (
                  <span className="ml-2 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    In the Hunt
                  </span>
                )}
              </td>
              <td className="px-4 py-2 text-right font-semibold tabular-nums">
                {row.value.toLocaleString()}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="px-4 py-8 text-center text-zinc-500">
                No leaderboard results for this cutoff.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
