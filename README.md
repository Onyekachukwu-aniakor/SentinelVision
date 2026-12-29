# SentinelVision

Real-time incident detection and monitoring. SentinelVision will detect and track people in a webcam or video file, and raise an incident when a rule is broken: zone intrusion, loitering, or a missing helmet. All vision work is designed to run in the browser.

**Live site:** https://sentinelvision-client.vercel.app

## Status

Phases 1 to 4 of 10 are complete. The [Monitor page](https://sentinelvision-client.vercel.app/monitor) detects people from your webcam and gives each one an ID that stays with them as they move. Draw a zone on the video to be alerted when someone enters it or stays too long. Zones and alerts are cleared by a refresh for now; accounts and saved incidents are next, in phase 5. The full plan is in [CLAUDE.md](CLAUDE.md#phases).

## Stack

- **Client:** React, Vite, Tailwind CSS v4, React Router, Axios
- **Vision, in a Web Worker:** OpenCV.js prepares each frame, and YOLO11n finds people through ONNX Runtime Web, using WebGPU or, without it, WASM. ByteTrack, written in this repo, links the boxes from frame to frame, and the incident rules time how long each person stays in a zone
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

`client/tests/detector.test.js` and `client/tests/byteTrack.test.js` check detection and tracking against saved results from Ultralytics in Python. `client/tests/fixtures/generate.py` recreates the model file and those results.

## Deployment

A push to `main` deploys both projects. The server project needs `DATABASE_URL`. If the server's domain changes, update the rewrite in `client/vercel.json`. Migrations are run by hand with `npx drizzle-kit migrate`.

## Licence

[AGPL-3.0](LICENSE). The YOLO11n model and the test images come from [Ultralytics](https://github.com/ultralytics/ultralytics), under the same licence.
