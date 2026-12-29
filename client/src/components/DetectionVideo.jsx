import { useEffect, useRef, useState } from "react";
import saved from "../utils/homeDetections.json";
import { DEMO_ZONES } from "../utils/demoZones.js";
import ZoneOverlay from "./ZoneOverlay.jsx";

const FPS = 8;
const ALERT_SECONDS = 7;

// Two parts of demo.mp4. `entered` and `left` are when the person's feet are in the zone.
const CLIPS = {
  storage: {
    zone: DEMO_ZONES[0],
    entered: 3.875,
    left: 14.875,
    title: "Intrusion in Storage",
    label: "Warehouse video: a worker in a hard hat walks into the storage zone and an alert appears",
  },
  walkway: {
    zone: DEMO_ZONES[1],
    entered: 0.75,
    left: 17.125,
    title: "Loitering in Walkway",
    label: "Warehouse video: a worker stands on the walkway for too long and an alert appears",
  },
};

const percent = (value) => `${value * 100}%`;
const quiet = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches || Boolean(navigator.connection?.saveData);

// The box between two saved frames, so that it moves smoothly. Null when nobody is in view.
function personAt(frames, time) {
  const at = Math.min(time * FPS, frames.length - 1);
  const now = frames[Math.floor(at)];
  const next = frames[Math.ceil(at)];
  if (!now) return null;
  const move = (i) => now[i] + ((next ?? now)[i] - now[i]) * (at % 1);
  const [id, , , , , score] = now;
  return { id, x1: move(1), y1: move(2), x2: move(3), y2: move(4), score };
}

// Plays a short clip with detections that the app's own code made earlier, so the home page does
// not have to download the model. `show` says which of { ids, zones, alert } to draw. A new
// `seek` object, { time }, moves the clip to that time.
export default function DetectionVideo({ clip, show, seek }) {
  const { zone, entered, left, title, label } = CLIPS[clip];
  const frames = saved[clip];
  const alertAt = entered + zone.thresholdSeconds;
  const boxRef = useRef(null);
  const videoRef = useRef(null);
  const [wanted, setWanted] = useState(() => !quiet());
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Until the clip plays, its poster shows the moment of the alert.
  const [time, setTime] = useState(alertAt);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.2,
    });
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!wanted || !visible) return video.pause();
    video.play().catch((error) => {
      // Any other error is harmless: the clip was paused before it could start.
      if (error.name === "NotAllowedError") setWanted(false);
    });
  }, [wanted, visible]);

  useEffect(() => {
    if (!playing) return;
    let handle;
    const tick = () => {
      setTime(videoRef.current.currentTime);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing]);

  useEffect(() => {
    const video = videoRef.current;
    if (seek && video.readyState >= HTMLMediaElement.HAVE_METADATA) video.currentTime = seek.time;
  }, [seek]);

  const person = personAt(frames, time);
  const stay = time - entered;
  const path = show.ids && person ? frames.slice(0, Math.floor(time * FPS) + 1).filter(Boolean) : [];

  return (
    <div
      ref={boxRef}
      className="relative aspect-video overflow-hidden rounded-lg border border-edge bg-surface-raised"
    >
      <video
        ref={videoRef}
        src={`/home-${clip}.mp4`}
        poster={`/home-${clip}.jpg`}
        preload="none"
        muted
        loop
        playsInline
        aria-label={label}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onSeeked={(event) => setTime(event.target.currentTime)}
        className="size-full object-cover"
      />
      <div aria-hidden="true">
        {show.zones && <ZoneOverlay zones={DEMO_ZONES} />}
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <polyline
            points={path.map(([, x1, , x2, y2]) => `${(x1 + x2) / 2},${y2}`).join(" ")}
            vectorEffect="non-scaling-stroke"
            strokeWidth="4"
            strokeDasharray="1 9"
            strokeLinecap="round"
            className="fill-none stroke-accent"
          />
        </svg>
        {person && (
          <div
            data-testid="person"
            style={{
              left: percent(person.x1),
              top: percent(person.y1),
              width: percent(person.x2 - person.x1),
              height: percent(person.y2 - person.y1),
            }}
            className="absolute border-2 border-accent text-xs font-semibold whitespace-nowrap sm:border-3 sm:text-sm"
          >
            <span className="absolute bottom-full -left-0.5 bg-accent px-1.5 py-0.5 text-on-accent">
              {show.ids ? `Person #${person.id}` : `Person ${Math.round(person.score * 100)}%`}
            </span>
            {show.zones && stay >= 0 && time < left && (
              <span
                className={`absolute top-full -left-0.5 px-1.5 py-0.5 tabular-nums ${time < alertAt ? "bg-surface text-content" : "bg-danger text-surface"}`}
              >
                {stay.toFixed(1)} s in {zone.name}
              </span>
            )}
          </div>
        )}
        {show.alert && (
          <div
            className={`absolute top-2 right-2 w-2/5 max-w-64 rounded-lg border border-danger bg-surface-raised p-2 text-xs transition duration-300 motion-reduce:transition-none sm:top-3 sm:right-3 sm:p-3 sm:text-sm ${time >= alertAt && time < alertAt + ALERT_SECONDS ? "" : "invisible translate-x-6 opacity-0"}`}
          >
            <p className="font-semibold">{title}</p>
            <p className="hidden text-content-muted sm:block">
              Person #{frames.find(Boolean)[0]}, {zone.severity} severity
            </p>
            <img src={`/home-${clip}.jpg`} alt="" className="mt-1.5 rounded" />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => setWanted(!wanted)}
        aria-label={wanted ? "Pause the video" : "Play the video"}
        className="absolute right-2 bottom-2 grid size-11 cursor-pointer place-items-center rounded-full border border-edge bg-surface text-content hover:bg-surface-raised"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
          <path d={wanted ? "M3 2h4v12H3zM9 2h4v12H9z" : "M4 2l10 6-10 6z"} />
        </svg>
      </button>
    </div>
  );
}
