# SentinelVision

Real-time incident detection and monitoring. SentinelVision will detect and track people in a webcam or video file, and raise an incident when a rule is broken: zone intrusion, loitering, or a missing helmet. All vision work is designed to run in the browser.

**Live site:** https://sentinelvision-client.vercel.app

## Status

Phases 1 to 6 of 10 are complete. The [Monitor page](https://sentinelvision-client.vercel.app/monitor) detects people from your webcam and gives each one an ID that stays with them as they move. Draw a zone on the video to be alerted when someone enters it or stays too long. With an account, your zones and incidents are saved, each incident with a photo, and high-severity ones are emailed to you once you confirm your email address. You can reset a forgotten password, and delete your account with everything in it. Photos are private: only you can open them, while signed in. Incidents that happen while the connection is down are kept in the browser and sent later, without duplicates. Photos are deleted after 30 days, or sooner if you choose. You can add several cameras, each with its own zones, look through and filter past alerts on the History page, and see when and where they happen on the Analytics page. There are four themes: dark, light, sunset and high contrast. A demo that needs no camera or account is next, in phase 7. The full plan is in [CLAUDE.md](CLAUDE.md#phases).

## Stack

- **Client:** React, Vite, Tailwind CSS v4, React Router, Axios
- **Vision, in a Web Worker:** OpenCV.js prepares each frame, and YOLO11n finds people through ONNX Runtime Web, using WebGPU or, without it, WASM. ByteTrack, written in this repo, links the boxes from frame to frame, and the incident rules time how long each person stays in a zone
- **Server:** Node, Express 5, Zod, Drizzle ORM, Neon Postgres, Cloudinary (photos), Upstash Redis (rate limits), Resend (email)
- **Hosting:** two Vercel projects, with root directories `client` and `server`

## Run it locally

You need Node 22.13 or later, a [Neon](https://neon.com) database, and free [Cloudinary](https://cloudinary.com), [Upstash](https://upstash.com) and [Resend](https://resend.com) accounts.

```bash
# Terminal 1: API on http://localhost:4000
cd server
npm install
cp .env.example .env      # then fill in every value
npx drizzle-kit migrate
npm run dev

# Terminal 2: client on http://localhost:5173
cd client
npm install
npm run dev
```

The Vite dev server forwards `/api` to the API.

## Checks

Run `npm run lint` and `npm test` in either folder, and `npm run build` in `client/`. GitHub Actions runs them on every push, and Vercel runs them before each deployment, so a failing test leaves the previous version live. The tests need no accounts: they run on an in-memory Postgres with the real migrations, and the other services are faked.

`client/tests/detector.test.js` and `client/tests/byteTrack.test.js` check detection and tracking against saved results from Ultralytics in Python. `client/tests/fixtures/generate.py` recreates the model file and those results.

## Deployment

A push to `main` deploys both projects. The server project needs every variable in `server/.env.example` except `PORT` and the optional ones. To get reports of errors on the live site, set `SENTRY_DSN` in the server project and `VITE_SENTRY_DSN` in the client project. To make browser errors readable, also set `SENTRY_AUTH_TOKEN` in the client project: a Sentry organization token, which the build uses to upload source maps. `server/vercel.json` schedules the daily photo cleanup. If the server's domain changes, update the rewrite in `client/vercel.json`. 

Use a different database for development than for the live site. Migrations are run by hand: `npm run migrate` for the database in `server/.env`, and `npm run migrate:production` for the live one, whose `DATABASE_URL` goes in `server/.env.production`. Migrate the live database before pushing code that needs it.

## Licence

[AGPL-3.0](LICENSE). The YOLO11n model and the test images come from [Ultralytics](https://github.com/ultralytics/ultralytics), under the same licence.
