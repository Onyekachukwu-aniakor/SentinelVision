# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**SentinelVision: Real-Time Incident Detection and Monitoring Platform.** Detects and tracks people in a webcam or video file, and raises an incident when a rule is broken (zone intrusion, loitering, too many people).

**Status: all ten phases done.** Both apps are deployed and connected to Neon, and the Monitor page detects people from the webcam, gives each one a lasting ID, and raises on-screen alerts for the zones the user draws. Signed-in users have their zones and incidents saved, with a photo of each incident. They confirm their email, can reset their password, and can delete their account. They can have several cameras, each with its own zones, look through past incidents on the History page (`/incidents`), and see totals and charts on the Analytics page. Visitors can use the monitor without an account, and a refresh clears their zones and alerts. The Assistant page (`/assistant`) answers questions about their alerts. The Demo page (`/demo`) runs the same detection on a recorded video, with no account or camera. Correct this file when the code differs from it.

## Fixed decisions

- **JavaScript (ES modules) everywhere.** No TypeScript. One small exception, in Python: `client/tests/fixtures/generate.py` exports `yolo11n.onnx` and saves the Python results that `detector.test.js` and `byteTrack.test.js` compare against.
- **MVC with flat folders.** `server/controllers/` is one folder holding every controller file. `models/`, `routes/`, `middleware/`, `config/`, `validators/` and `utils/` sit beside it, directly under `server/`. No subfolders inside them and no wrapper folder (such as `src/`) around them. React is the View.
- **Vision runs in the browser, never in Express.** Vercel Functions are short-lived and have no GPU.
- **Python never runs in the live app.** The client loads an ONNX model and a labels file.
- **Client:** React, Vite, Tailwind CSS v4, React Router, Axios, Context API, ONNX Runtime Web, OpenCV.js.
- **Server:** Node, Express 5, npm, Zod, Drizzle ORM, Neon serverless Postgres, JWT, Cloudinary, Upstash Redis (rate limits), Resend (email), Sentry.
- **Hosting:** two Vercel projects from one repo, with root directories `client` and `server`.

## System diagram

```
 ┌─────────────────── CLIENT (React, Vercel) ─────────────────────┐
 │  Webcam / demo video                                           │
 │        ↓                                                       │
 │  ┌─ Web Worker ─────────────────────────────────────────────┐  │
 │  │ OpenCV.js  →  YOLO (ONNX)  →  ByteTrack  →  Incident     │  │
 │  │ prepare       detect          assign IDs    rules        │  │
 │  └──────┬──────────────────────────────────────┬────────────┘  │
 │         ↓ every frame                          ↓ incidents only│
 │   Boxes and IDs on canvas        On-screen alert + retry queue │
 └────────────────────────────────────────────────┬───────────────┘
                                                  ↓ Axios, /api
 ┌─────────────────── SERVER (Express, Vercel) ───────────────────┐
 │  Routes → Middleware → Controllers → Models                    │
 │           rate limit, auth, Zod                                │
 └──────┬──────────────┬──────────────┬──────────────┬────────────┘
        ↓              ↓              ↓              ↓
  Neon Postgres    Cloudinary      Resend         LLM API
  all app data     snapshots       email alerts   assistant
```

One incident, end to end:

```
Person enters zone → YOLO detects → ByteTrack assigns #4 → #4 stays 3 seconds
  → rule fires → on-screen alert → snapshot uploaded → POST /api/incidents
  → rate limit → auth → Zod → controller → model → Neon → email → history page
```

## Core vision components: OpenCV, YOLO, ByteTrack, incident rules

**All four are required and used directly in the app's own code.** Do not replace them with a hosted vision API or another detection or tracking library, and do not leave any of them as a mock once its phase is done.

- **OpenCV:** an open-source image processing library. It prepares video frames and handles zone geometry. Used through OpenCV.js (`@techstark/opencv-js`).
- **YOLO** ("You Only Look Once"): a fast object detection model. It finds what is in a frame and where. Used as an ONNX file run by `onnxruntime-web`.
- **ByteTrack:** a multi-object tracking algorithm. It gives each detected person an ID that lasts across frames. Written in JavaScript in this repo.
- **Incident rules:** this project's own logic. They turn tracked movement into incidents, using zones, time and cooldowns. Written in JavaScript in this repo.

All four run in the browser's Web Worker, in this order, on each processed frame. `visionWorker.js` connects them.

| Step | Component | File in `client/src/vision/` | What it does | Passes on | Phase |
|---|---|---|---|---|---|
| 1 | **OpenCV.js** | `detector.js` (frame prep), `incidentRules.js` (zone check) | Resizes and pads frames for YOLO; tests whether a point is inside a zone | Prepared frame | 2, 4 |
| 2 | **YOLO** (through ONNX Runtime Web) | `detector.js` | Finds objects in one frame, with no memory of earlier frames | Boxes, class names, confidence scores | 2 |
| 3 | **ByteTrack** | `byteTrack.js` | Links boxes across frames so each person keeps an ID. Matches high-confidence boxes first, then uses low-confidence ones to recover people who are partly hidden | Boxes with track IDs | 3 |
| 4 | **Incident rules** | `incidentRules.js` | Decides whether tracked behaviour is an incident, using zone, time and cooldown | Incident events | 4, 8 |

Incident rules:

| Rule | Fires when | Default threshold | Phase |
|---|---|---|---|
| Zone intrusion | A person stays inside a restricted zone | 3 seconds | 4 |
| Loitering | A person stays inside a monitored zone for a long time | 60 seconds | 4 |
| Crowding | A crowd zone holds more people than its limit | 10 seconds | 8 |

Thresholds, severity and the limit on people are stored per zone, so users can change them.

## Structure

```
Real Time Computer Vision/
├── client/
│   ├── public/          yolo11n.onnx  yolo11n.labels.json  demo.mp4
│   │                    home-*.mp4  home-*.jpg (clips and pictures on the home page)
│   │                    share.jpg (the preview when the link is shared)
│   ├── benchmark/       index.html  page.js  worker.js (speed test, not in the built site)
│   ├── src/
│   │   ├── api/         axios.js
│   │   ├── components/  VideoCanvas.jsx  ZoneEditor.jsx  ZoneOverlay.jsx  IncidentCard.jsx
│   │   │                ThemeSwitcher.jsx  CameraNotice.jsx  ErrorState.jsx
│   │   │                ModelStatus.jsx  FrameStats.jsx  DetectionVideo.jsx
│   │   │                CameraPicker.jsx  PageHeader.jsx  SelectField.jsx  BarChart.jsx
│   │   │                AccountPage.jsx  AccountForm.jsx  AccountMenu.jsx  EmailNotice.jsx
│   │   │                SignOutButton.jsx  RecordingReview.jsx  RecordingPlayer.jsx
│   │   │                ReplayView.jsx  NavMenu.jsx  VideoCredit.jsx
│   │   ├── context/     AuthContext.jsx  ThemeContext.jsx
│   │   ├── hooks/       useMonitorData.js  useCameraOptions.js  useVisionWorker.js
│   │   │                useRecorder.js  useReplay.js
│   │   ├── pages/       Home.jsx  Demo.jsx  Login.jsx  Register.jsx  Monitor.jsx
│   │   │                ForgotPassword.jsx  ResetPassword.jsx  ConfirmEmail.jsx  Account.jsx
│   │   │                Incidents.jsx  Analytics.jsx  NotFound.jsx
│   │   │                Assistant.jsx  Recordings.jsx
│   │   ├── vision/      visionWorker.js  openCv.js  detector.js  byteTrack.js
│   │   │                incidentRules.js
│   │   ├── utils/       incidentQueue.js  reportError.js  storage.js
│   │   │                demoZones.js  homeDetections.json  formatSeconds.js
│   │   │                pendingRecording.js  saveRecording.js  pages.js
│   │   ├── App.jsx  main.jsx  index.css  errorReporting.js
│   ├── tests/           byteTrack.test.js  incidentRules.test.js  detector.test.js
│   │                Home.test.jsx  Monitor.test.jsx  account.test.jsx  pages.test.jsx
│   │                Demo.test.jsx  recording.test.jsx  headers.test.js
│   │                incidentQueue.test.js  errorReporting.test.js
│   │                fixtures/  generate.py  expected.json  tracks.json  tall.png  wide.png
│   ├── vite.config.js
│   └── vercel.json
├── server/
│   ├── config/          env.js  db.js  cloudinary.js  rateLimit.js  email.js  sentry.js
│   │                    claude.js
│   ├── controllers/     authController.js  cameraController.js  zoneController.js
│   │                    healthController.js
│   │                    incidentController.js  uploadController.js
│   │                    assistantController.js  cronController.js
│   │                    recordingController.js
│   ├── middleware/      authMiddleware.js  validateMiddleware.js
│   │                    rateLimitMiddleware.js  errorMiddleware.js
│   ├── models/          schema.js  userModel.js  cameraModel.js  zoneModel.js
│   │                    incidentModel.js  sessionModel.js  assistantModel.js
│   │                    recordingModel.js
│   ├── routes/          authRoutes.js  cameraRoutes.js  zoneRoutes.js
│   │                    incidentRoutes.js  uploadRoutes.js  assistantRoutes.js
│   │                    cronRoutes.js  healthRoutes.js  recordingRoutes.js
│   ├── validators/      authSchema.js  cameraSchema.js  zoneSchema.js
│   │                    incidentSchema.js  assistantSchema.js  recordingSchema.js
│   ├── utils/           generateToken.js
│   ├── migrations/      generated by Drizzle, never hand-edited
│   ├── tests/           auth.test.js  incident.test.js  ownership.test.js
│   │                    health.test.js  schema.test.js  account.test.js
│   │                    email.test.js  sentry.test.js  assistant.test.js
│   │                    recording.test.js
│   │                    assistant.evaluate.js (scores the assistant, not part of the tests)
│   │                    setup.js  testApp.js (shared by the tests)
│   ├── drizzle.config.js
│   ├── vercel.json      cron schedule
│   └── index.js         entry file: all app setup, see Server rules
├── evaluation/          clips/  labels.json  runEvaluation.js  scoring.js  scoring.test.js
│                        package.json  assistantQuestions.json
├── docs/                demo-video.mp4
├── .github/workflows/   ci.yml
└── README.md
```

## Commands

All of these work now.

```bash
# In client/ or server/
npm install
npm run dev
npm run lint
npm test
npx vitest run tests/incidentRules.test.js                # one file
npx vitest run tests/incidentRules.test.js -t "cooldown"  # one test

# client/ only
npm run build
# speed test: npm run dev, then open http://localhost:5173/benchmark/ and press Start

# server/ only, after changing models/schema.js
npx drizzle-kit generate
npm run migrate             # the development database, in .env
npm run migrate:production  # the live one, in .env.production, before pushing

# server/ only: asks the real model the scored questions. Costs money, so ask first
npm run evaluate

# In evaluation/, after npm install there and in client/: play the labelled clips
# through the pipeline and score the alerts
npm test                      # the scoring only
npm run evaluate              # every clip
npm run evaluate -- shop      # clips with "shop" in the name
```

This project is inside OneDrive. Exclude `node_modules` from sync if installs are slow or files get locked.

## Vision pipeline rules

- `detector.js` receives its model and labels URLs as arguments. Class numbers come from the labels file and are never hard-coded, so that models can be swapped.
- Preprocessing must match Ultralytics: letterbox to 640×640, RGB order, pixels scaled to 0-1, NCHW layout. A mismatch lowers accuracy without raising an error. `detector.test.js` compares results with saved Python output for the same images.
- `yolo11n.onnx` stores its weights as 16-bit numbers and turns them back into 32-bit ones when it loads, which halves the download. `generate.py` does this. When the file changes, update `MODEL_SIZE` in `visionWorker.js`, which the loading bar uses.
- The model starts downloading when the Monitor or Demo page opens, before the camera or video is started, unless the browser is set to save data.
- Use WebGPU and fall back to WASM. `visionWorker.js` picks the backend itself and does one warm-up run, so a GPU that fails at that point also falls back.
- The site is cross-origin isolated so that WASM can use several threads. The headers are in both `vercel.json` and `vite.config.js`; keep them in step. Images from other domains (such as Cloudinary) load without cookies because of this.
- No site may show this one in a frame, so nobody can trick a signed-in user into clicking something hidden. Those two headers (`Content-Security-Policy: frame-ancestors` and `X-Frame-Options`) are kept in the same two files.
- `detect()` returns boxes in frame pixels. `useVisionWorker.js` sets the model, the classes and the score threshold, for the Monitor and Demo pages; `runEvaluation.js` repeats them. The threshold is 0.1 so that ByteTrack gets low-confidence boxes; do not raise it.
- ByteTrack counts milliseconds, not frames, because the app handles roughly 3-12 frames a second. It differs from Ultralytics on purpose in three defaults: confident boxes start at 0.4 (not 0.25), a lost person is remembered for 2 seconds, and `predictNewTracks` is on. `byteTrack.test.js` turns the last one off to compare with Python.
- The worker sends `tracks`: confirmed people only, each a detection box plus `trackId`. IDs count up from 1 for as long as the worker lives, and are not reset when the camera is stopped.
- `byteTrack.js` and `incidentRules.js` are pure modules: no DOM access, and timestamps are passed in, never read from the clock. This lets tests and `evaluation/` run them in Node at video time. For the same reason, OpenCV, the file loader and the ONNX runtime are passed into `detector.js` (`onnxruntime-web` in the app, `onnxruntime-node` in evaluation).
- Process only the newest frame. Drop frames while the worker is busy instead of queueing them.
- A person's position is the bottom centre of their box. Zone points are stored as 0-1 fractions of the frame, never pixels.
- Rules fire once per incident. In `incidentRules.js`:
  - A visit survives 3 seconds without being seen inside (longer than ByteTrack remembers a lost person). Time undetected counts towards the threshold; time seen outside does not.
  - A brand-new ID that appears where another one just vanished takes over that visit, because ByteTrack can give the same person a new ID.
  - After an alert, the zone stays quiet until it has been clear of reported people for 10 seconds. Anyone who reaches the threshold meanwhile belongs to the same incident, so a second person joining does not raise another alert.
  - A crowd zone counts only the people in the current frame. Adding the ones just lost, as visits do, would count someone twice whenever their ID changes. The timing is for the crowd as a whole: it survives 3 seconds at or below the limit, and the zone stays quiet until the crowd has been gone for 10 seconds.
- Zones use the field names in `schema.js`. `restricted` zones raise intrusions, `monitored` zones raise loitering, and `crowd` zones raise crowding. Only crowd zones have `maxPeople`, and `zoneSchema.js` clears it for the others. `useVisionWorker.js` sends them to the worker in a `zones` message, and `useMonitorData.js` adds `clientId` and `occurredAt` to each incident.
- Zone corners drawn within 3% of the frame's edge snap to it, because someone close to the camera has a box that ends at the bottom of the frame.
- When incidents fire, the worker adds a JPEG `photo` of that same frame to the result.

## Client rules

- **Leaving the Monitor page stops the camera**, so while it is on, links to other pages open in a new tab (`keepOpen` in `PageHeader.jsx`).
- **Navbar:** always one line. Below 1024 px the pages are behind a menu icon (`NavMenu.jsx`). Check 320 and 375 px after changing it.
- **Cameras:** a saved camera is a name with its own zones. Which video device shows it is remembered only in the browser, because device IDs differ between computers. Without a remembered device, ask for the back camera; computers ignore that. Phones report `facingMode`, and only then is there a button to switch between front and back. Ask for a device with `exact`: with `ideal`, Chrome may open another one.
- **Recordings:** `useRecorder.js` records the stream for up to 2 minutes. The result waits in `pendingRecording.js`, outside the page, so it is still there after signing in. Nothing is uploaded before Save. `/recordings` plays a saved one through detection; those alerts are never saved or emailed, because they did not happen now.
- **Camera notice:** shown once per browser, before the first request for the camera.
- **Demo:** `demo.mp4` waits for the model, then plays once at normal speed. It uses `useMonitorData` without a user, so nothing is saved, even for someone who is signed in. It shares `useReplay.js` and `ReplayView.jsx` with the recordings. Every page that shows the video must credit it (`VideoCredit.jsx`), because it is CC BY 4.0.
- **Home:** its two clips are cut from `demo.mp4` (11.5 to 31.5 s, and 57.5 to 75.5 s) and play with detections saved from the app's own code in `homeDetections.json`, so the page does not download the model. If detection or the demo zones change, save them again and correct the times in `DetectionVideo.jsx`. It follows the theme, with Archivo for headings only. Its pictures of the app exist once per theme (`home-demo-dark.jpg` and so on), so take all four again when those pages change, and add them when a theme is added.
- **History and Analytics** keep their filters in the address. Older incidents are loaded with `before` and `beforeId`, the last incident on the page, not with page numbers, so new incidents do not shift the list. `GET /api/incidents/summary` counts days and hours in the time zone the browser sends.
- **Charts** use `BarChart.jsx`, with the `series-1` to `series-3` tokens in that order. Each incident type keeps its colour, and every chart has a table for people who cannot read it by colour.
- Preferences go through `utils/storage.js`, because `localStorage` throws when the browser blocks it.

## Evaluation rules

- `client/benchmark/` times each step on WebGPU and WASM with the app's own modules. Its worker repeats the settings of `visionWorker.js`; keep them in step. Run it again after changing the model or `detector.js`, on a plugged-in computer, and update the README.
- `labels.json` records who stood in each zone, and when, as seen in the clip. Claude labelled the current clips from still frames, and no person has checked them. For a crowd zone, each "visit" is a time with more people than the limit. `scoring.js` works out the expected incidents from that with the app's own thresholds and cooldown; keep its `COOLDOWN` in step with `incidentRules.js`.
- Label a clip before running the app on it. Afterwards, change a label only when the video shows that it is wrong, never to make a score better.
- Visits within a second of a zone's limit, or marked `unsure`, are left out of the score.
- `demo.mp4` is not an evaluation clip, because the demo's zones were adjusted to suit what the app does with it.
- Run the evaluation again after any change to detection, tracking, the rules or the model, and update the numbers in the README.

## Server rules

- **Entry file:** `server/index.js` is the one file that shows the whole server at a glance. It imports `express` and the other app-level packages (such as `cookie-parser`) directly, creates the app with `express()`, applies global middleware, mounts every route file under `/api`, adds the error middleware last, and starts and exports the app. Do not move this setup into another file (such as `app.js` or `server.js`) and import it into `index.js`. Route handlers, queries and service configuration stay in their own folders, and `index.js` imports only what it uses from them.
- **Ownership:** `cameras`, `zones`, `incidents` and `recordings` each have a `userId`. Every model query filters by the logged-in user's ID, and creating a zone or incident checks that its parent belongs to them. Return 404 for another user's record. `ownership.test.js` covers this.
- **No duplicate incidents:** the browser creates a UUID (`clientId`) for each incident, and the database has a unique constraint on `(userId, clientId)`. `incidentQueue.js` keeps unsent incidents and their photos in IndexedDB and retries with the same ID, and a repeat returns the existing record without a second email.
- **Sessions:** the cookie's JWT holds the ID of a row in `sessions`. Signing out deletes that row, and a password change or reset deletes the user's other rows, so a copied cookie stops working. Every JWT names its purpose as its audience; never read one without checking it.
- **Errors the app handles itself** go to Sentry through `reportError`. The vision worker posts its errors to the page with its debug IDs, which Sentry needs to find the source lines.
- **Emailed links** (confirm email, reset password) are signed tokens tied to the current email or password hash, so a reset link works once. The token goes after the `#`, which keeps it out of server logs and Sentry. The pages act only after a click, because mail scanners open links. No alerts are emailed to an unconfirmed address.
- **Rate limits** use Upstash Redis because memory is not shared between Vercel Functions. Apply them to login, registration, incident creation, uploads, emails and the assistant. Limits per user run after auth, and limits per IP before it. When Redis is down, requests are let through.
- **Snapshots** upload from the browser straight to Cloudinary with a signature from `uploadController.js`. The browser sends back Cloudinary's signed answer, and the server checks it and builds the URL itself, so a made-up URL is never stored. Neon stores only the public ID. Photos are Cloudinary `authenticated` images: `GET /api/incidents/:id/photo` checks the owner, then redirects to a link that lasts a minute.
- **Recordings** upload from the browser straight to Cloudinary, because Vercel refuses requests over 4.5 MB. After the upload the server asks Cloudinary for the length and size, and deletes the file when it is over 125 seconds or 60 MB, or when the user already has 5. The files are `authenticated`, and `GET /api/recordings/:id/video` gives the owner a link that lasts 10 minutes.
- **Email** is sent for high-severity incidents. Without a domain verified in Resend and set in `EMAIL_FROM`, Resend only delivers to its own account's address. Await it before responding, because work left running after the response may be stopped. A failed email must not fail the request.
- **Errors** go through `reportError` in `config/sentry.js`. It drops Drizzle's message, which contains the query's values. Without a DSN it only logs.
- **Assistant:** the LLM (Claude, through `@anthropic-ai/sdk`) chooses from a fixed set of Zod-validated queries scoped to the logged-in user. It never writes SQL. Set a spending cap with the provider.
  - The searches are in `assistantSchema.js` and `assistantModel.js`, and `assistantController.js` runs them. They are read-only, and the user's ID comes from the login, never from the model.
  - A name or value that is wrong goes back to the model as an error to correct, because "no such zone" would otherwise look like "no alerts".
  - Conversations are not stored. The browser sends the last few messages again with each question.
  - Without `ANTHROPIC_API_KEY` the assistant answers 503 and everything else works.
  - `no_helmet` is still a value of the database's `incident_type`, left from a dropped idea. Use `incidentTypes` from `schema.js`, which leaves it out.
  - After changing the model, the instructions or the searches, run `npm run evaluate` in `server/` and update the score in the README. Fix a known answer only when it is wrong, never to make the score better.
- **Privacy:** users can delete their snapshots, their recordings or their whole account, and a daily Vercel cron job (`server/vercel.json`) removes photos and recordings older than 30 days from both Cloudinary and Neon, keeping the incidents. Always delete from Cloudinary before Neon, which holds the only record of what to delete. The cron route checks `CRON_SECRET`.

## Deployment rules

- `server/index.js` ends with `export default app` and calls `app.listen` only when not running on Vercel.
- `client/vercel.json` rewrites `/api/*` to the server project first, then all other paths to `/index.html`. Axios uses `baseURL: "/api"`, and the Vite dev server proxies `/api` to the local server. Do not call the server domain directly: separate `vercel.app` domains count as different sites, which breaks the login cookie.
- The JWT is kept in an `httpOnly`, `SameSite=Lax` cookie that is `Secure` in production, never in localStorage.
- Do not use Socket.IO. Alerts are instant in the browser that is monitoring; other viewers poll.

Server environment variables, validated with Zod in `config/env.js`: `DATABASE_URL`, `JWT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` and `SENTRY_DSN` and `ANTHROPIC_API_KEY` (all optional), `CRON_SECRET`. Require each one only from the phase that uses it.

The live site is `sentinelvision-client.vercel.app` and the API is `sentinelvision-server.vercel.app`. The local API uses port 4000, because Windows holds port 5000 on the development PC.

Both Vercel projects are connected to GitHub, so a push to `main` deploys them. The `buildCommand` in each `vercel.json` runs lint and tests first, so a failure keeps the previous version live. Development uses its own Neon database, never the live one. Migrations must also work with the code that is live while the new version deploys.

## Themes

Dark, light, sunset and high contrast. `ThemeContext` sets `data-theme` on `<html>` and saves the choice, a small script in `index.html` applies it before the first paint, and `index.css` maps CSS variables to Tailwind tokens with `@theme inline`. Components use tokens such as `bg-surface` and `text-content`, never fixed colours. Tailwind v4 is configured in CSS, so there is no `tailwind.config.js`.

## Phases

Build in order. Phases 1-7 are the core version. Do not start 8-10 until phase 7 is live.

```
CORE:  1 Setup → 2 Detect → 3 Track → 4 Rules → 5 Server → 6 Client → 7 Launch
                                                                         ↓
AI UPGRADE:                          10 Polish ← 9 Assistant ← 8 Crowds
```

Where each vision component is used (**Build** = first written, **Update** = changed, **Use** = runs or is measured, unchanged):

| Phase | OpenCV | YOLO | ByteTrack | Incident rules |
|---|---|---|---|---|
| 1. Setup | - | - | - | - |
| 2. Detection | **Build:** frame prep | **Build:** detect people | - | - |
| 3. Tracking | Use | Use | **Build:** person IDs | - |
| 4. Incident rules | **Update:** zone check | Use | Use | **Build:** intrusion, loitering |
| 5. Server | Use | Use | Use: track ID saved | Use: incidents saved |
| 6. Client | Use | Use: boxes shown | Use: IDs shown | Use: alerts and history |
| 7. Test and launch | Use | Use: evaluated | Use: evaluated | Use: evaluated |
| 8. Crowd limit | Use | Use | Use: people counted | **Update:** crowding |
| 9. AI assistant | - | - | - | Use: saved incidents queried |
| 10. Polish | Use: timed | Use: WebGPU vs WASM | Use: timed | Use: timed |

- [x] **1. Setup (JS).** Scaffold both apps, connect Neon, create the Drizzle schema and first migration, deploy a blank version. *Done when the live site reaches the API.*
- [x] **2. Detection (JS).** Prepare webcam frames with OpenCV.js and run pretrained YOLO on them in a Web Worker, with a loading bar and messages for denied camera, no WebGPU and failed model load. *Done when boxes appear around people on the live site.*
- [x] **3. Tracking (JS).** Write ByteTrack in JavaScript and feed it YOLO's boxes, including low-confidence ones. *Done when IDs stay stable as people move and briefly overlap.*
- [x] **4. Incident rules (JS).** Zone editor with 0-1 coordinates, OpenCV.js zone check, intrusion and loitering rules timed by ByteTrack ID, grace period, cooldown. *Done when one intrusion creates exactly one alert.*
- [x] **5. Server (JS).** Auth, cameras, zones, incidents, ownership checks, rate limits, signed uploads, retry queue, email alerts, snapshot deletion and cleanup. *Done when incidents survive a refresh and a dropped connection, with no duplicates.*
- [x] **6. Client (JS).** All pages except Assistant and Demo, incident history, analytics, four themes, camera notice. *Done when a user can do everything from the interface.*
- [x] **7. Test and launch (JS).** Tests, GitHub Actions, Sentry, no-login demo using `demo.mp4`, README, and an incident evaluation reporting precision, recall and false alarms per hour. *Done when a stranger can try it from a link.*
- [x] **8. Crowd limit (JS).** A zone type with a limit on people, which raises an alert when more than that stay for too long. *Done when it has been scored on labelled clips and works in the live app.*
- [x] **9. AI assistant (JS).** Answer questions about the user's incidents. *Done when it has been scored on 20-30 questions with known answers.*
- [x] **10. Polish (JS).** Compare WebGPU with WASM, record a demo video, finish the README. *Done when every published claim has a measured number.*

## Accepted limits

Do not try to fix these; list them in the README. Monitoring stops when the tab closes, and may pause in a background tab. Browsers cannot open RTSP cameras. ByteTrack can lose someone who is hidden for a long time. Incidents come from the browser, so users could fake their own. The way past the first two is a separate always-on worker that posts to the same API.

Ultralytics YOLO is AGPL-3.0, so the repository is intended to be public under that licence.
