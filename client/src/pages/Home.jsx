import { useState } from "react";
import { Link } from "react-router";
import AccountMenu from "../components/AccountMenu.jsx";
import DetectionVideo from "../components/DetectionVideo.jsx";
import ThemeSwitcher from "../components/ThemeSwitcher.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const GITHUB = "https://github.com/Onyekachukwu-aniakor/SentinelVision";

const SECTIONS = {
  "#how": "How it works",
  "#results": "Results",
  "#features": "Features",
  "#built": "How it's built",
};
const APP_PAGES = { "/monitor": "Monitor", "/incidents": "History", "/analytics": "Analytics" };

const HERO = { zones: true, alert: true };

// `from` is where the clip starts when the step is chosen, in seconds.
const STEPS = [
  {
    name: "Find people",
    text: "YOLO11n looks at one frame and draws a box round each person.",
    note: "The percentage is how sure the model is. It has no memory of earlier frames.",
    from: 1.5,
    show: {},
  },
  {
    name: "Follow them",
    text: "ByteTrack links the boxes, so each person keeps one ID.",
    note: "The dots show where this person has walked so far.",
    from: 1.5,
    show: { ids: true },
  },
  {
    name: "Check the zones",
    text: "The app times how long someone's feet are inside a zone you drew.",
    note: "On this walkway, the limit is 10 seconds.",
    from: 1.5,
    show: { ids: true, zones: true },
  },
  {
    name: "Raise one alert",
    text: "Past the limit, you get a single alert with a photo.",
    note: "The zone stays quiet until it has been clear for 10 seconds, so one visit gives one alert.",
    from: 8.5,
    show: { ids: true, zones: true, alert: true },
  },
];

// From the evaluation at 6 frames a second. Keep in step with the README.
const INCIDENTS = 27;
const REPORTED = 24;
const RESULTS = [
  ["96%", "of alerts were right"],
  ["1", "false alarm in 35 minutes"],
  ["0.2 s", "typical delay after a zone's time limit is reached"],
];

const AFTER_ALERT = [
  ["See when and where it happens", "Charts show alerts by day, by hour and by zone."],
  ["Look back through every alert", "Filter past alerts by date, camera, type and severity."],
  ["Get an email when it matters", "High-severity alerts are sent to your confirmed address."],
  [
    "Keep going when the connection drops",
    "Alerts wait in the browser and are sent later, without duplicates.",
  ],
];
const SETUP = [
  ["Draw your own zones", "Mark any shape on the video, then set its time limit and severity."],
  [
    "A photo with each alert",
    "Only you can open your photos. They are deleted after 30 days, or sooner if you choose.",
  ],
  ["One account, several cameras", "Each camera has its own zones and its own history."],
  ["Four themes", "Dark, light, sunset and high contrast."],
];

const ON_DEVICE = [
  ["OpenCV.js", "prepares each frame"],
  ["YOLO11n", "finds people, on the graphics card if there is one"],
  ["ByteTrack", "keeps the same ID on each person"],
  ["Rules", "time each visit to a zone"],
];
const ON_SERVER = [
  ["Express API", "accounts, checks and rate limits"],
  ["Neon Postgres", "cameras, zones and alerts"],
  ["Cloudinary and Resend", "private photos and email"],
];
const BUILT = [
  [
    "ByteTrack, written from scratch",
    "The tracker is plain JavaScript, checked against saved results from the Python version.",
  ],
  [
    "More than 170 automated tests",
    "They run on every push. If a client or server test fails, the last good version stays live.",
  ],
  [
    "Works without a graphics card",
    "If WebGPU isn't available, detection moves to the processor by itself. In one check, a frame took about 0.1 s with it and 0.2 s without.",
  ],
];

const band = "scroll-mt-16 px-5 py-16 sm:px-8 lg:py-24";
const inner = "mx-auto max-w-7xl";
const title = "heading text-3xl sm:text-4xl lg:text-5xl";
const lead = "mt-4 max-w-2xl text-lg text-content-muted";
const button = "inline-flex min-h-12 items-center rounded-md border-2 px-5 font-semibold";
const mainButton = `${button} border-accent bg-accent text-on-accent hover:opacity-90`;
const otherButton = `${button} border-edge hover:border-content-muted`;
const linkStyle = "text-accent underline";

function List({ items }) {
  return (
    <ul>
      {items.map(([name, text]) => (
        <li key={name} className="border-t border-edge py-4">
          <h3 className="text-lg font-semibold">{name}</h3>
          <p className="mt-1 text-content-muted">{text}</p>
        </li>
      ))}
    </ul>
  );
}

function Header() {
  const { user } = useAuth();
  const navLink = "text-content-muted hover:text-content";
  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-surface px-5 sm:px-8">
      <div className={`${inner} flex min-h-16 items-center gap-x-6`}>
        <Link to="/" className="heading mr-auto text-lg">
          SentinelVision
        </Link>
        <nav aria-label="Main" className="hidden gap-x-6 lg:flex">
          {user
            ? Object.entries(APP_PAGES).map(([path, label]) => (
                <Link key={path} to={path} className={navLink}>
                  {label}
                </Link>
              ))
            : Object.entries(SECTIONS).map(([hash, label]) => (
                <a key={hash} href={hash} className={navLink}>
                  {label}
                </a>
              ))}
        </nav>
        <ThemeSwitcher />
      </div>
    </header>
  );
}

function HowItWorks() {
  const [step, setStep] = useState(STEPS.length - 1);
  const [seek, setSeek] = useState(null);

  function choose(i) {
    setStep(i);
    setSeek({ time: STEPS[i].from });
  }

  return (
    <section id="how" className={band}>
      <div className={inner}>
        <h2 className={title}>From a video frame to an alert in four steps</h2>
        <p className={lead}>Choose a step to see what the app knows at that point.</p>
        <div className="mt-10 grid items-start gap-6 lg:grid-cols-[5fr_8fr] lg:gap-14">
          <div className="min-w-0 lg:order-last">
            <DetectionVideo clip="walkway" show={STEPS[step].show} seek={seek} />
            <p aria-live="polite" className="mt-3 text-sm text-content-muted">
              {STEPS[step].note}
            </p>
          </div>
          <ol className="border-b border-edge">
            {STEPS.map(({ name, text }, i) => (
              <li key={name} className="border-t border-edge">
                <button
                  type="button"
                  aria-pressed={i === step}
                  onClick={() => choose(i)}
                  className="group w-full cursor-pointer px-5 py-4 text-left hover:bg-surface-raised aria-pressed:bg-accent aria-pressed:text-on-accent"
                >
                  <span className="block text-lg font-semibold">{name}</span>
                  <span className="mt-1 block text-content-muted group-aria-pressed:text-on-accent">
                    {text}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Results() {
  return (
    <section id="results" className={`${band} border-y border-edge bg-surface-raised`}>
      <div className={inner}>
        <h2 className={title}>Tested on video it had never been tuned for</h2>
        <p className={lead}>
          Ten clips, 35 minutes in all, went through the app&apos;s own detection code at 6 frames a
          second: a shop, a school lobby, a car park, a bus station and more.
        </p>
        <div className="mt-10 grid items-end gap-10 lg:grid-cols-[7fr_6fr] lg:gap-20">
          <div>
            <p>
              <span className="heading text-8xl sm:text-9xl">{REPORTED}</span>{" "}
              <span className="heading text-4xl sm:text-5xl">of {INCIDENTS}</span>
              <span className="mt-3 block text-lg">real incidents were reported.</span>
            </p>
            <div aria-hidden="true" className="mt-6 flex gap-0.5 sm:gap-1.5">
              {Array.from({ length: INCIDENTS }, (_, i) => (
                <span
                  key={i}
                  className={`h-10 flex-1 rounded-xs sm:h-14 ${i < REPORTED ? "bg-accent" : "border-2 border-content-muted"}`}
                />
              ))}
            </div>
          </div>
          <dl>
            {RESULTS.map(([value, text]) => (
              <div
                key={text}
                className="grid grid-cols-[6rem_1fr] items-baseline gap-4 border-t border-edge py-4 sm:grid-cols-[8rem_1fr]"
              >
                <dt className="heading text-3xl">{value}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-12 grid gap-8 border-t-2 border-content pt-7 md:grid-cols-2 lg:gap-20">
          <div>
            <h3 className="text-lg font-semibold">Where it struggles</h3>
            <p className="mt-2 text-content-muted">
              People who look small in the picture, about a tenth of its height, are easily missed.
              An empty bench was once taken for a person, which also hid the real visitor who came
              next.
            </p>
          </div>
          <div>
            <h3 className="text-lg font-semibold">How far to trust this</h3>
            <p className="mt-2 text-content-muted">
              27 incidents is a small sample. The expected answers were labelled by an AI assistant
              and have not been checked by a person.{" "}
              <a href={`${GITHUB}#how-well-it-works`} className={linkStyle}>
                Read the full results
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Features() {
  const picture = "h-auto w-full rounded-lg border border-edge";
  return (
    <section id="features" className={band}>
      <div className={inner}>
        <h2 className={title}>Everything after the alert is covered too</h2>
        <div className="mt-10 grid items-center gap-8 lg:grid-cols-[8fr_5fr] lg:gap-14">
          <figure>
            <img
              src="/home-analytics.jpg"
              width="1232"
              height="856"
              loading="lazy"
              alt="The Analytics page: total alerts, alerts per day, alerts by time of day and zones with the most alerts"
              className={picture}
            />
            <figcaption className="mt-3 text-sm text-content-muted">
              The Analytics page, filled with sample data.
            </figcaption>
          </figure>
          <List items={AFTER_ALERT} />
        </div>
        <div className="mt-14 grid items-center gap-8 lg:mt-20 lg:grid-cols-[5fr_8fr] lg:gap-14">
          <img
            src="/home-demo.jpg"
            width="1256"
            height="620"
            loading="lazy"
            alt="The demo: a worker inside the Storage zone, with the alert, its photo and the list of zones beside the video"
            className={`${picture} lg:order-last`}
          />
          <List items={SETUP} />
        </div>
      </div>
    </section>
  );
}

function HowItIsBuilt() {
  return (
    <section id="built" className={`${band} border-t border-edge bg-surface-raised`}>
      <div className={inner}>
        <h2 className={title}>The video never crosses this line</h2>
        <p className={lead}>
          Detection happens on the visitor&apos;s device. Only alert details and photos go to the
          server, and only for people who sign in.
        </p>
        <div className="mt-10 grid overflow-hidden rounded-lg border border-edge bg-surface lg:grid-cols-[8fr_1.125rem_5fr]">
          <div className="p-5 sm:p-8">
            <h3 className="text-lg font-semibold">On your device</h3>
            <p className="mt-1 text-content-muted">
              A Web Worker does the heavy work, so the page stays responsive.
            </p>
            <ol className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {ON_DEVICE.map(([name, text], i) => (
                <li key={name} className="rounded-md border border-edge bg-surface-raised p-4">
                  <strong className="font-semibold">
                    {i + 1}. {name}
                  </strong>
                  <span className="mt-1 block text-content-muted">{text}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="tape h-4.5 lg:h-auto" />
          <div className="p-5 sm:p-8">
            <h3 className="text-lg font-semibold">On the server</h3>
            <p className="mt-1 text-content-muted">Only when you&apos;re signed in.</p>
            <ul className="mt-5">
              {ON_SERVER.map(([name, text]) => (
                <li key={name} className="border-t border-edge py-3">
                  <strong className="font-semibold">{name}</strong>
                  <span className="block text-content-muted">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-12 grid gap-8 md:grid-cols-3 lg:gap-14">
          {BUILT.map(([name, text]) => (
            <div key={name}>
              <h3 className="text-lg font-semibold">{name}</h3>
              <p className="mt-2 text-content-muted">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="px-5 py-10 text-sm text-content-muted sm:px-8">
      <div className={`${inner} grid gap-8 lg:grid-cols-[8fr_5fr]`}>
        <div className="flex max-w-2xl flex-col gap-2">
          <p>
            Built with React, Vite, Tailwind CSS, ONNX Runtime Web, Express and Drizzle. Next:
            helmet detection, and an assistant that answers questions about your alerts.
          </p>
          <p>
            Open source under AGPL-3.0. Video:{" "}
            <a href="https://github.com/intel-iot-devkit/sample-videos" className={linkStyle}>
              Intel IoT DevKit sample videos
            </a>
            , trimmed and made smaller, under{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" className={linkStyle}>
              CC BY 4.0
            </a>
            .
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-start gap-x-6 gap-y-3 text-base">
          <a href={GITHUB} className={linkStyle}>
            GitHub
          </a>
          <Link to="/demo" className={linkStyle}>
            Demo
          </Link>
          <Link to="/monitor" className={linkStyle}>
            Monitor
          </Link>
          <Link to="/incidents" className={linkStyle}>
            History
          </Link>
          <Link to="/analytics" className={linkStyle}>
            Analytics
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <>
      <title>SentinelVision</title>
      <Header />
      <main>
        <section className="px-5 py-10 sm:px-8 lg:py-16">
          <div className={`${inner} grid items-center gap-10 lg:grid-cols-[5fr_8fr] lg:gap-14`}>
            <div>
              <h1 className="heading text-4xl sm:text-5xl xl:text-6xl">
                Know when someone enters a danger zone
              </h1>
              <p className="mt-6 text-lg text-content-muted">
                SentinelVision watches a camera, follows each person and raises an alert when they
                enter a restricted area or stay too long. The AI runs in your browser, so the video
                never leaves your device.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/demo" className={mainButton}>
                  Try the live demo
                </Link>
                <a href={GITHUB} className={otherButton}>
                  View the code
                </a>
              </div>
              <p className="mt-4 mb-4">The demo needs no account or camera.</p>
              <AccountMenu />
            </div>
            <figure className="min-w-0">
              <DetectionVideo clip="storage" show={HERO} />
              <figcaption className="mt-3 text-sm text-content-muted">
                Recorded video, shown with the app&apos;s own detections. In the demo, detection
                runs live on your computer.
              </figcaption>
            </figure>
          </div>
        </section>
        <div className="tape h-4.5" />
        <HowItWorks />
        <Results />
        <Features />
        <HowItIsBuilt />
        <section className="bg-accent px-5 py-16 text-on-accent sm:px-8 lg:py-24">
          <div className={`${inner} grid items-end gap-8 lg:grid-cols-[8fr_5fr]`}>
            <h2 className="heading text-4xl sm:text-6xl lg:text-7xl">Watch it catch someone</h2>
            <div>
              <p className="text-lg">
                The demo plays a 76-second warehouse video. Move the zones and see what changes.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/demo"
                  className={`${button} border-on-accent bg-on-accent text-accent hover:opacity-90`}
                >
                  Try the live demo
                </Link>
                <Link to="/monitor" className={`${button} border-on-accent hover:underline`}>
                  Use your camera
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
