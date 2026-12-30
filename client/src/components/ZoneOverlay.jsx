const SNAP = 0.03;
const COLOURS = {
  restricted: "fill-danger stroke-danger",
  monitored: "fill-success stroke-success",
  crowd: "fill-accent stroke-accent",
};

// Corners near the edge snap to it. Someone close to the camera has a box that ends at the
// bottom of the picture, so a zone that stops just short of it would miss them.
function snap(value) {
  if (value < SNAP) return 0;
  if (value > 1 - SNAP) return 1;
  return value;
}

function Shape({ points, type, open }) {
  const Tag = open ? "polyline" : "polygon";
  return (
    <Tag
      points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
      vectorEffect="non-scaling-stroke"
      strokeWidth="2"
      fillOpacity="0.15"
      className={COLOURS[type]}
    />
  );
}

// Draws the zones over the video. While a zone is being drawn, each click adds a corner.
export default function ZoneOverlay({ zones, draft, onAddPoint }) {
  function addPoint(event) {
    const box = event.currentTarget.getBoundingClientRect();
    onAddPoint({
      x: snap((event.clientX - box.left) / box.width),
      y: snap((event.clientY - box.top) / box.height),
    });
  }

  const shown = zones.filter((zone) => zone.id !== draft?.id);

  return (
    <div
      data-testid="zone-overlay"
      onClick={draft ? addPoint : undefined}
      className={`absolute inset-0 ${draft ? "cursor-crosshair" : "pointer-events-none"}`}
    >
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" className="size-full">
        {shown.map((zone) => (
          <Shape key={zone.id} {...zone} />
        ))}
        {draft && <Shape {...draft} open={draft.points.length < 3} />}
      </svg>
      {shown.map(({ id, name, points }) => (
        <span
          key={id}
          style={{
            left: `${Math.min(...points.map((p) => p.x)) * 100}%`,
            bottom: `${(1 - Math.max(...points.map((p) => p.y))) * 100}%`,
          }}
          className="absolute m-1 rounded bg-surface-raised px-2 py-0.5 text-sm"
        >
          {name}
        </span>
      ))}
      {draft?.points.map(({ x, y }, i) => (
        <span
          key={i}
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          className="absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-content"
        />
      ))}
    </div>
  );
}
