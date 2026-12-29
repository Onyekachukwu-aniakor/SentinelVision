# SentinelVision

Real-time incident detection and monitoring. SentinelVision will detect and track people in a webcam or video file, and raise an incident when a rule is broken: zone intrusion, loitering, or a missing helmet. All vision work is designed to run in the browser.

**Live site:** https://sentinelvision-client.vercel.app

## Status

Phase 1 of 10 (setup) is complete: the React client, the Express API and the Postgres database are deployed and connected. Detection starts in phase 2. The full plan is in [CLAUDE.md](CLAUDE.md#phases).

## Stack

- **Client:** React, Vite, Tailwind CSS v4, React Router, Axios
- **Server:** Node, Express 5, Zod, Drizzle ORM, Neon Postgres
- **Hosting:** two Vercel projects, with root directories `client` and `server`

## Run it locally

You need Node 22.13 or later and a [Neon](https://neon.com) database.

```bash
# Terminal 1: API on http://localhost:4000
cd server
npm install
cp .env.example .env      # then set DATABASE_URL
npx drizzle-kit migrate
npm run dev

# Terminal 2: client on http://localhost:5173
cd client
npm install
npm run dev
```

The Vite dev server forwards `/api` to the API.

## Checks

Run `npm run lint` and `npm test` in either folder, and `npm run build` in `client/`. The tests need no database: the schema tests apply the real migrations to an in-memory Postgres.

## Deployment

The server project needs `DATABASE_URL`. If the server's domain changes, update the rewrite in `client/vercel.json`. Migrations are run by hand with `npx drizzle-kit migrate`.

## Licence

[AGPL-3.0](LICENSE)
