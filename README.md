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
The Vercel deployment uses PostgreSQL; set `DATABASE_URL` and `WATCHLIST_SECRET`
in the Vercel project before running `npm run db:import:postgres`.

## Scripts

- `npm run migrate:source` - import the source database
- `npm run db:import:postgres` - import the local database to hosted PostgreSQL
- `npm run refresh:nba` - refresh the current and previous NBA seasons
- `npm run dev` - start the development server
- `npm run test` - run focused domain tests
- `npm run typecheck` - run TypeScript checks
- `npm run lint` - run ESLint
- `npm run build` - create a production build
