# NBA Milestones

A focused greenfield rebuild of the NBA Milestones application.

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

To check the local delta and database connection without fetching or writing:

```powershell
npm run update:nba -- --dry-run
```

Season defaults follow the calendar and can be overridden with `SEASON` and
`PREVIOUS_SEASON`. `npm run refresh:nba` updates local SQLite only;
`npm run db:sync:delta` syncs its current and previous seasons to PostgreSQL
without fetching new data.

To restore the historical game logs for Baron Davis, Tracy McGrady, and Metta
World Peace (Ron Artest), run `npm run backfill:player-logs`. This targeted,
idempotent backfill verifies NBA Stats game-by-game game counts and steals
against the players' career totals before updating the configured local SQLite
database and PostgreSQL database. If `.env.local` and the database are in a
different project directory, set `NBA_MILESTONES_ENV_DIR` to that directory
before running the script.

## Features

- Before-age leaderboards for points, rebounds, assists, steals, and blocks, with
  optional playoff games and age cutoffs.
- Milestone-game leaderboards for scoring combinations, rebound/assist counts,
  double-doubles, triple-doubles, and 5x5 games.
- A player watchlist with the original five stat categories and nine scoring
  milestone categories across the next five age cutoffs. Each top-25 entry shows
  its rank, value, and amount needed to pass the next-ranked player.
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
