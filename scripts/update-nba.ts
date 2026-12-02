import { loadEnvConfig } from "@next/env";
import { refreshNba } from "./refresh-nba";
import { syncPostgresDelta } from "./sync-postgres-delta";

async function main() {
  loadEnvConfig(process.cwd());
  const dryRun = process.argv.includes("--dry-run");

  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is missing. Add the production PostgreSQL URL to .env.local.",
    );
  }

  if (dryRun) {
    console.log("Dry run: checking the local delta and PostgreSQL connection only.");
    await syncPostgresDelta({ dryRun: true });
    return;
  }

  console.log(
    "Refreshing NBA Stats into local SQLite. No production changes are made until this finishes successfully.",
  );
  await refreshNba();
  console.log("Applying the refreshed seasons to PostgreSQL without replacing existing data.");
  await syncPostgresDelta();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
