// Compares the alerts raised by the app with what the clips show. Times are in seconds.

// Same as the cooldown in client/src/vision/incidentRules.js.
const COOLDOWN = 10;
// Labelled times are only this exact. A visit this close to the zone's limit could go either way,
// so it is left out of the score.
const TOLERANCE = 1;

/**
 * The incidents that should be reported in a zone. Each visit is one person's stay:
 * { enter, leave }, or with `unsure: true` when the video does not settle whether it counts.
 * People who overlap, or follow within the cooldown, belong to the same incident.
 */
export function expectedIncidents({ thresholdSeconds, visits }) {
  const long = visits
    .filter(({ enter, leave }) => leave - enter >= thresholdSeconds - TOLERANCE)
    .map(({ enter, leave, unsure = false }) => ({
      at: enter + thresholdSeconds,
      until: leave,
      unsure: unsure || leave - enter <= thresholdSeconds + TOLERANCE,
    }))
    .sort((a, b) => a.at - b.at);

  const incidents = [];
  for (const visit of long) {
    const last = incidents.at(-1);
    if (last && visit.at < last.until + COOLDOWN) {
      // Certain as soon as one person in it is. The alert is due when that person reaches the limit.
      if (last.unsure && !visit.unsure) Object.assign(last, { unsure: false, at: visit.at });
      last.until = Math.max(last.until, visit.until);
    } else {
      incidents.push({ start: visit.at, ...visit });
    }
  }
  return incidents;
}

// Matches the times of the alerts in one zone to its expected incidents. The first alert during an
// incident is correct. Every other one, repeats included, is a false alarm.
export function scoreZone(zone, alerts) {
  const incidents = expectedIncidents(zone);
  const found = new Map();
  const falseAlarms = [];

  for (const alert of [...alerts].sort((a, b) => a - b)) {
    const incident = incidents.find(
      ({ start, until }) => alert >= start - 2 * TOLERANCE && alert <= until + 2 * TOLERANCE,
    );
    if (incident && !found.has(incident)) found.set(incident, alert);
    else falseAlarms.push(alert);
  }

  const certain = incidents.filter(({ unsure }) => !unsure);
  return {
    correct: certain.filter((incident) => found.has(incident)).length,
    missed: certain.filter((incident) => !found.has(incident)).map(({ at }) => at),
    falseAlarms,
    unsure: incidents.length - certain.length,
    // How long after the limit was reached each correct alert came.
    delays: certain.filter((i) => found.has(i)).map((i) => found.get(i) - i.at),
  };
}

const ratio = (part, whole) => (whole ? part / whole : null);

export function summarise(scores, hours) {
  const sum = (count) => scores.reduce((total, score) => total + count(score), 0);
  const correct = sum((score) => score.correct);
  const missed = sum((score) => score.missed.length);
  const falseAlarms = sum((score) => score.falseAlarms.length);
  const delays = scores.flatMap((score) => score.delays).sort((a, b) => a - b);
  return {
    incidents: correct + missed,
    correct,
    missed,
    falseAlarms,
    unsure: sum((score) => score.unsure),
    precision: ratio(correct, correct + falseAlarms),
    recall: ratio(correct, correct + missed),
    falseAlarmsPerHour: ratio(falseAlarms, hours),
    medianDelay: delays[Math.floor(delays.length / 2)] ?? null,
  };
}
