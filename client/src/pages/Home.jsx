import { useState } from "react";
import { Link } from "react-router";
import AccountMenu from "../components/AccountMenu.jsx";
import DetectionVideo from "../components/DetectionVideo.jsx";
import ThemeSwitcher from "../components/ThemeSwitcher.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const GITHUB = "https://github.com/Onyekachukwu-aniakor/SentinelVision";
const PORTFOLIO = "https://myportfolio-two-iota-99.vercel.app/";

const SECTIONS = {
  "#how": "How it works",
  "#results": "Results",
  "#features": "Features",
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

function Footer() {
  return (
    <footer className="border-t border-edge px-5 py-10 sm:px-8">
      <div className={`${inner} flex flex-wrap items-center justify-between gap-x-6 gap-y-4`}>
        <p>© 2026 Aniakor Onyekachukwu. All rights reserved.</p>
        <a href={PORTFOLIO} className={mainButton}>
          My Portfolio
        </a>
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
      </main>
      <Footer />
    </>
  );
}
