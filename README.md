# SentinelVision

Real-time incident detection and monitoring in the browser. SentinelVision finds and follows people in a camera's video, and raises an alert when someone enters a restricted zone, stays too long in a monitored one, or when a zone gets too crowded. The video is processed on your own device. If you sign in, a photo of each alert is uploaded, and so is any recording you choose to save.

**[Try the demo](https://sentinelvision-client.vercel.app/demo)**: a recorded video with live detection. It needs no account and no camera.

**Live site:** https://sentinelvision-client.vercel.app

[![The demo: a worker in the storage zone, with the alert and its photo beside the video](client/public/home-demo-dark.jpg)](docs/demo-video.mp4)

**[Watch the demo video](docs/demo-video.mp4)** (41 seconds, no sound)

## What it does

- **Monitor:** detects people from your webcam and gives each one an ID that stays with them as they move. Draw a zone on the video to be alerted when someone enters it, stays too long, or when it holds more people than you allow. No account needed.
- **Recordings:** record up to 2 minutes of the camera, without sound, then choose Save or Delete. Nothing is uploaded before Save, which needs an account. A saved recording can be played through detection again, with other zones. An account keeps up to 5.
- **Account:** saves your cameras, zones and alerts, each alert with a photo. High-severity alerts are emailed to you once you confirm your email address. Alerts raised while the connection is down are kept in the browser and sent later, without duplicates.
- **History and Analytics:** look through and filter past alerts, and see when and where they happen.
- **Assistant:** answers questions such as "which zone had the most alerts last week?". It can only read your own alerts, cameras and zones, through a fixed set of searches. In a test with made-up alerts, it answered 26 of 26 questions correctly, typically in 2.4 seconds. That is a small test, written alongside the feature by an AI assistant (Claude), so it can still make mistakes. The questions are in `evaluation/assistantQuestions.json`.
- **Privacy:** other users cannot open your photos and recordings, but the owner of the site can see them in Cloudinary. They are deleted after 30 days, or sooner if you choose, and deleting your account deletes everything in it. When you use the assistant, your question and the details of matching alerts go to Claude, an AI service run by Anthropic. Photos and video never do.
- **Themes:** dark, light, sunset and high contrast.

All ten phases are complete. The plan is in [CLAUDE.md](CLAUDE.md#phases).

## How well it works

Twelve clips, 37 minutes in all, were played through the app's own detection, tracking and rules. They show a shop, a school entrance and lobby, a courtyard, a driveway, a car park, a bus station's tunnel and waiting room, a classroom, a corridor, and two studio scenes.

| Speed | Incidents | Reported | Missed | False alarms | Precision | Recall | False alarms per hour | Typical delay |
|---|---|---|---|---|---|---|---|---|
| 6 frames a second | 36 | 32 | 4 | 1 | 97.0% | 88.9% | 1.6 | 0.2 s |
| 3 frames a second | 36 | 30 | 6 | 1 | 96.8% | 83.3% | 1.6 | 0.6 s |

Precision is the share of alerts that were right, and recall is the share of incidents that were reported. The app handles about 3 to 12 frames a second on the laptop in [How fast it is](#how-fast-it-is). The delay is counted from the moment the zone's time limit was reached.

Nine of the 36 incidents were crowds. Eight were reported at both speeds, with no false crowd alerts.

What went wrong:

- **People who are small in the picture are easily missed.** This explains every miss except two: a distant cyclist, and people crossing a courtyard. At 3 frames a second, all three incidents in the courtyard were missed. They were about a tenth of the picture's height, so place the camera where people look larger than that.
- **An empty bench was once taken for a person.** The false alarm also hid the real visitor who arrived seconds later, because a zone does not report again until it has been clear for 10 seconds.
- **People who hide each other are undercounted.** In the missed crowd, five people were in the shop, but the app mostly saw four, which was the limit. Set a crowd limit a little lower where people stand close together.

How far to trust these numbers: 36 incidents is a small sample, so expect different results from another camera, and one false alarm is too few for a reliable hourly rate. Nine more incidents were left out because they were too close to the time limit to call. The expected incidents were labelled by an AI assistant (Claude) from frames of the clips, before the app was run on each one, and no person has checked them. They are in `evaluation/labels.json`. The clips ran on a computer's processor with the same model file as the site; graphics cards can differ slightly.

To repeat the measurement, which takes about 15 minutes, run `npm install` in `client/` and `evaluation/`, then `npm run evaluate` in `evaluation/`.

## How fast it is

The app uses the graphics card through WebGPU, and falls back to the processor through WASM. On the laptop tested, WebGPU was about 2.6 to 2.8 times faster.

| Typical time per frame | WebGPU | WASM, 4 threads |
|---|---|---|
| Read the frame | 4 ms | 3 ms |
| Prepare it (OpenCV) | 12 ms | 8 ms |
| Find people (YOLO11n) | 63 ms | 203 ms |
| Read the boxes | 3 ms | 3 ms |
| Follow people (ByteTrack) | 0.1 ms | 0.1 ms |
| Check the zones | 0.1 ms | under 0.1 ms |
| **Whole frame** | **82 ms** | **215 ms** |
| **Frames a second** | **12.2** | **4.6** |

Both found the same number of people and raised the same number of alerts. The table shows medians of 100 frames for each backend. A second run, on a busier computer, was slower: 103 ms and 291 ms a frame, or 9.7 and 3.4 frames a second.

This is one laptop (Intel Core i5-1335U with its built-in Iris Xe graphics, Windows 11, Chrome 159, plugged in, other programs open), so other computers will differ. The frames came from the demo video at 960×540. Showing the video at the same time, as the app does, can slow it further. To run the test on your own computer, run `npm run dev` in `client/` and open `http://localhost:5173/benchmark/`. If the page reloads itself the first time, press Start again.

## Limits

- Monitoring stops when the tab closes, and may pause in a background tab.
- Browsers cannot open RTSP security cameras directly.
- Someone who is hidden for a long time can get a new ID.
- Alerts come from the browser, so users could fake their own.

A separate, always-on program that posts to the same API would solve the first two.

## Stack

- **Client:** React, Vite, Tailwind CSS v4, React Router, Axios
- **Vision, in a Web Worker:** OpenCV.js prepares each frame, and YOLO11n finds people through ONNX Runtime Web, using WebGPU or, without it, WASM. ByteTrack, written in this repo, links the boxes from frame to frame, and the incident rules time how long each person stays in a zone
- **Server:** Node, Express 5, Zod, Drizzle ORM, Neon Postgres, Cloudinary (photos and recordings), Upstash Redis (rate limits), Resend (email), Claude (assistant)
- **Hosting:** two Vercel projects, with root directories `client` and `server`

## Run it locally

You need Node 22.13 or later, a [Neon](https://neon.com) database, and free [Cloudinary](https://cloudinary.com), [Upstash](https://upstash.com) and [Resend](https://resend.com) accounts.

```bash
# Terminal 1: API on http://localhost:4000
cd server
npm install
cp .env.example .env      # then fill in every value that is not marked optional
npx drizzle-kit migrate
npm run dev

# Terminal 2: client on http://localhost:5173
cd client
npm install
npm run dev
```

The Vite dev server forwards `/api` to the API.

## Checks

Run `npm run lint` and `npm test` in either folder, and `npm run build` in `client/`. GitHub Actions runs them on every push, along with the tests of the evaluation's scoring, and Vercel runs them before each deployment, so a failing test leaves the previous version live. The tests need no accounts: they run on an in-memory Postgres with the real migrations, and the other services are faked.

`client/tests/detector.test.js` and `client/tests/byteTrack.test.js` check detection and tracking against saved results from Ultralytics in Python. `client/tests/fixtures/generate.py` recreates the model file and those results.

## Deployment

A push to `main` deploys both projects. The server project needs every variable in `server/.env.example` except `PORT` and the optional ones. To get reports of errors on the live site, set `SENTRY_DSN` in the server project and `VITE_SENTRY_DSN` in the client project. To make browser errors readable, also set `SENTRY_AUTH_TOKEN` in the client project: a Sentry organization token, which the build uses to upload source maps. The assistant is switched off until `ANTHROPIC_API_KEY` is set in the server project. `server/vercel.json` schedules the daily cleanup of photos and recordings. If the server's domain changes, update the rewrite in `client/vercel.json`.

Use a different database for development than for the live site. Migrations are run by hand: `npm run migrate` for the database in `server/.env`, and `npm run migrate:production` for the live one, whose `DATABASE_URL` goes in `server/.env.production`. Migrate the live database before pushing code that needs it.

## Licence

[AGPL-3.0](LICENSE). The YOLO11n model and the test images come from [Ultralytics](https://github.com/ultralytics/ultralytics), under the same licence. The demo video and the six short evaluation clips come from [Intel's sample videos](https://github.com/intel-iot-devkit/sample-videos), and the long ones from the [MEVA dataset](https://mevadata.org), both under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were made smaller, and the home page and `docs/demo-video.mp4` show parts of them. Nothing else was changed. The home page's heading font is [Archivo](https://github.com/Omnibus-Type/Archivo), under the SIL Open Font Licence. `evaluation/labels.json` names the source of each clip.
