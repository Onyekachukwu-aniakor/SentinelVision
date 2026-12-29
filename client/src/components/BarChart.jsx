import { useState } from "react";

// A round number that is at least `highest`, and the lines leading up to it.
function scale(highest) {
  const rough = Math.max(1, highest / 4);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough) * power;
  const top = Math.max(1, Math.ceil(highest / step)) * step;
  return { top, lines: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

const sum = (values) => values.reduce((total, value) => total + value, 0);

// Keeps the tooltip inside the chart.
function tooltipShift(position) {
  if (position < 1 / 3) return "";
  return position > 2 / 3 ? "-translate-x-full" : "-translate-x-1/2";
}

// Stacked columns.
//   series   [{ name, fill }], where fill is a background class
//   columns  [{ label, name, values }]: a short label for the axis, a full name, and one value
//            per series
//   every    how many columns there are to each label on the axis
export default function BarChart({ title, heading, series, columns, every }) {
  const [active, setActive] = useState(null);
  const { top, lines } = scale(Math.max(...columns.map(({ values }) => sum(values))));
  const shown = columns[active];
  const position = (active + 0.5) / columns.length;

  function onKeyDown(event) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const last = columns.length - 1;
    setActive((i) => Math.min(last, Math.max(0, (i ?? (move > 0 ? -1 : last + 1)) + move)));
  }

  return (
    <section className="min-w-0 rounded-lg border border-edge bg-surface-raised p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">{title}</h2>
        {series.length > 1 && (
          <ul className="flex flex-wrap gap-x-4 text-sm text-content-muted">
            {series.map(({ name, fill }) => (
              <li key={name} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2.5 rounded-sm ${fill}`} />
                {name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative mt-8 mb-9 ml-8 h-48">
        {lines.map((value) => (
          <div
            key={value}
            style={{ bottom: `${(value / top) * 100}%` }}
            className="absolute inset-x-0 border-t border-edge"
          >
            <span className="absolute -top-2 right-full pr-2 text-xs text-content-muted tabular-nums">
              {value}
            </span>
          </div>
        ))}

        <div
          tabIndex={0}
          role="img"
          aria-label={`${title}. The numbers are in the table below.`}
          onKeyDown={onKeyDown}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          className="absolute inset-0 flex"
        >
          {columns.map(({ label, name, values }, i) => {
            const highest = values.findLastIndex(Boolean);
            return (
              <div
                key={name}
                onPointerEnter={() => setActive(i)}
                className={`relative flex h-full min-w-0 flex-1 flex-col-reverse items-center ${shown && active !== i ? "opacity-60" : ""}`}
              >
                {values.map(
                  (value, s) =>
                    value > 0 && (
                      <span
                        key={series[s].name}
                        style={{ height: `${(value / top) * 100}%` }}
                        className={`min-h-1 w-3/4 max-w-6 bg-clip-padding ${series[s].fill} ${s === highest ? "rounded-t" : "border-t-2 border-transparent"}`}
                      />
                    ),
                )}
                {i % every === 0 && (
                  <span className="absolute top-full pt-1.5 text-xs whitespace-nowrap text-content-muted">
                    {label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {shown && (
          <div
            style={{ left: `${position * 100}%` }}
            className={`pointer-events-none absolute bottom-full z-10 mb-1 rounded-md border border-edge bg-surface px-3 py-2 text-sm whitespace-nowrap ${tooltipShift(position)}`}
          >
            <p className="text-content-muted">{shown.name}</p>
            {series.map(({ name, fill }, s) => (
              <p key={name} className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-0.5 w-3 ${fill}`} />
                <strong>{shown.values[s]}</strong>
                <span className="text-content-muted">{name}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-content-muted">Show as a table</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                {[heading, ...series.map(({ name }) => name)].map((name) => (
                  <th key={name} className="py-1 pr-4 font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {columns.map(({ name, values }) => (
                <tr key={name} className="border-t border-edge">
                  <th className="py-1 pr-4 font-normal">{name}</th>
                  {values.map((value, s) => (
                    <td key={series[s].name} className="py-1 pr-4">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
