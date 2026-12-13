# NBA Milestones

A focused greenfield rebuild of the NBA Milestones application.

## Working on the production app

The production Watchlist app is
`https://nba-milestones-20250822-123137.vercel.app`, deployed from the root of
the GitHub repository `abenherik/nba-milestones` on `main`. In this workspace,
use the linked checkout `C:\NBA Milestones\nba-milestones-vercel`. Do not use
the similarly named `C:\NBA Milestones\nba-milestones-v2` checkout for this
Vercel app.

Before changing or deploying code, confirm the checkout and Vercel link:

```powershell
git remote -v
git branch --show-current
vercel inspect https://nba-milestones-20250822-123137.vercel.app --json
```

The remote should be `abenherik/nba-milestones`, the branch should be `main`,
and the inspected deployment should be the production target in `READY` state.
Run the project's complete validation before deploying:

```powershell
npm run verify
vercel deploy --dry --json
```

The dry run should exclude `.env*`, `data/*.sqlite*`, `node_modules`, `.vercel`,
and `*.tsbuildinfo` as configured in `.vercelignore`. Never print or share
`.env.local` or database connection strings. A production deploy from the CLI
uses the current local files; it does not commit or push them to GitHub.
Preserve code changes in the repository separately, and check the production
alias after deploying:

```powershell
vercel deploy --prod
vercel inspect https://nba-milestones-20250822-123137.vercel.app --json
```

Verify user-visible changes on `/watchlist` and, for the update timestamp,
confirm that `GET /api/watchlist` returns a non-null `lastUpdated` value. The
page formats that timestamp in the visitor's local time zone.

For production NBA data refreshes, first run
`npm run update:nba -- --dry-run`, then run `npm run update:nba` only when the
database update is intended. This script fetches NBA data and writes the delta
to the configured PostgreSQL database; it is separate from deploying app
code. The last verified production refresh (2026-12-13) took about 11 minutes
28 seconds, made 867 NBA Stats requests, and synced 5,183 players, 1,666 games,
and 34,795 player-game rows. The API returned
`2026-12-13T15:32:42.667Z` as `lastUpdated`, and the Watchlist displayed it.
Treat these as a baseline for that run, not guaranteed counts or duration for
future updates.

## Data

The source database is preserved at `../archive/app-source.sqlite`. The greenfield
database is created at `data/nba-milestones.sqlite`.

```powershell
npm run migrate:source
npm run dev
```

The migration imports 5,002 players and 328,315 game records from the preserved
source. It normalizes age-at-game values and creates indexes for leaderboard queries.
The Vercel deployment uses PostgreSQL. `npm run db:import:postgres` is only for
the initial load or an intentional full replacement; it requires an explicit
confirmation flag because replacing players can erase saved watchlists.

## Updating NBA stats

For routine updates, configure `.env.local` once with:

- `DATABASE_URL`: the production PostgreSQL connection string from the Vercel
  project settings.
- `DATABASE_PATH`: the path to the existing local `nba-milestones.sqlite` file.

Then run:

```powershell
npm run update:nba
```

This refreshes the current and previous NBA seasons from NBA Stats, including
the previous season's playoffs, and then upserts those seasons into PostgreSQL.
The sync is transactional and idempotent: it never truncates tables or deletes
watchlist entries. If any NBA Stats request fails, the local update stops before
the production sync. The command prints the seasons, row counts, and newest game
date it applied. It can take several minutes because requests are deliberately
rate-limited.

Before deploying the Watchlist last-updated display to an existing PostgreSQL
database, run `migrations/002_app_metadata.sql` once. It only creates the
metadata table and does not change player, game, or watchlist data. The timestamp
will be recorded by the next successful `npm run update:nba`; older refresh
times cannot be reconstructed if they were not previously stored.

To check the local delta and database connection without fetching or writing:

```powershell
npm run update:nba -- --dry-run
```

Season defaults follow the calendar and can be overridden with `SEASON` and
`PREVIOUS_SEASON`. `npm run refresh:nba` updates local SQLite only;
`npm run db:sync:delta` syncs its current and previous seasons to PostgreSQL
without fetching new data.

To restore the historical game logs for known missing players, run
`npm run backfill:player-logs`. The targeted list currently includes Baron
Davis, Tracy McGrady, Metta World Peace (Ron Artest), Benoit Benjamin, John
Drew, Bob McAdoo, DeMarcus Cousins, and Chris Bosh. This idempotent backfill
checks game counts against NBA season totals and reconciles steals with
official season totals when game logs omit per-game steals. A season correction
is used only if every game in that season has the same player age, preserving
the app's strict before-age cutoff. It updates the configured local SQLite
database and PostgreSQL database. If `.env.local` and the database are in a
different project directory, set `NBA_MILESTONES_ENV_DIR` to that directory
before running the script.

## Features

- Before-age leaderboards for points, rebounds, assists, steals, and blocks, with
  optional playoff games and age cutoffs.
- Milestone-game leaderboards for scoring combinations, rebound/assist counts,
  double-doubles, triple-doubles, and 5x5 games.
- A player watchlist with the original five stat categories and every
  milestone-game category across the next five age cutoffs. Each top-25 entry
  shows its rank, value, and amount needed to pass the next-ranked player.
- Persistent navigation and responsive watchlist cards for phone-sized screens.
- An About page explaining age cutoffs, milestone definitions, and why
  game-log totals can differ from other sources.

## Scripts

- `npm run migrate:source` - import the source database
- `npm run db:import:postgres -- --confirm-full-replace` - initial/full replacement import; can erase watchlists
- `npm run db:sync:delta` - safely upsert the current and previous seasons from local SQLite to PostgreSQL
- `npm run refresh:nba` - refresh current and previous NBA seasons in local SQLite
- `npm run update:nba` - refresh local stats and safely apply the delta to PostgreSQL
- `npm run dev` - start the development server
- `npm run test` - run focused domain tests
- `npm run typecheck` - run TypeScript checks
- `npm run lint` - run ESLint
- `npm run build` - create a production build
