import Link from "next/link";

export function AgePills({
  age,
  includePlayoffs,
  basePath,
  preset,
}: {
  age: number;
  includePlayoffs: boolean;
  basePath: string;
  preset?: string;
}) {
  return (
    <nav aria-label="Age cutoff" className="mb-4 flex flex-wrap gap-2">
      {Array.from({ length: 11 }, (_, index) => 20 + index).map((value) => {
        const query = new URLSearchParams({ age: String(value) });
        if (includePlayoffs) query.set("includePlayoffs", "1");
        if (preset) query.set("preset", preset);
        return (
          <Link
            key={value}
            href={`${basePath}?${query.toString()}`}
            aria-current={value === age ? "page" : undefined}
            className={`rounded border px-3 py-1 ${
              value === age
                ? "border-blue-600 bg-blue-600 text-white"
                : "bg-white hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            }`}
          >
            Age {value}
          </Link>
        );
      })}
    </nav>
  );
}
