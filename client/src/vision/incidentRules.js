// Incident rules: turn tracked people into intrusion, loitering and no-helmet incidents.
// OpenCV and the timestamps are passed in, so the same code runs in the browser and in Node.

const INCIDENT_TYPES = { restricted: "intrusion", monitored: "loitering" };

// A person's position is where they stand: the bottom centre of their box.
const position = ({ x1, x2, y2 }) => ({ x: (x1 + x2) / 2, y: y2 });

// The helmet rule covers the whole frame, so it has no zone.
const HELMET_RULE = { id: null, name: null, thresholdSeconds: 3, severity: "high" };
// The detector also returns weak boxes, for ByteTrack. They are not enough to accuse someone.
const HEAD_SCORE = 0.4;

// Gives each head to one person, the surest heads first. Returns "helmet" or "no_helmet" by
// track ID. Someone whose head cannot be seen is left out.
function matchHeads(tracks, detections) {
  const heads = detections
    .filter(({ className, score }) => /^(no_)?helmet$/.test(className) && score >= HEAD_SCORE)
    .sort((a, b) => b.score - a.score);

  const matches = new Map();
  for (const head of heads) {
    const x = (head.x1 + head.x2) / 2;
    const y = (head.y1 + head.y2) / 2;
    let nearest = null;
    let shortest = Infinity;
    for (const { trackId, x1, y1, x2, y2 } of tracks) {
      const inside = x >= x1 && x <= x2 && y >= y1 && y <= y2;
      // A head starts in the upper half of its own person.
      if (!inside || head.y1 > (y1 + y2) / 2 || matches.has(trackId)) continue;
      const distance = Math.hypot(x - (x1 + x2) / 2, head.y1 - y1);
      if (distance >= shortest) continue;
      nearest = trackId;
      shortest = distance;
    }
    if (nearest !== null) matches.set(nearest, head.className);
  }
  return matches;
}

/**
 * setZones(zones) takes { id, name, type, points, thresholdSeconds, severity } objects,
 * with points as 0-1 fractions of the frame.
 * setHelmetRule(on) turns the no-helmet rule on or off. It starts off.
 * update(tracks, { width, height }, timestamp, detections) returns the incidents that start in
 * this frame. Only the helmet rule needs the detections, for their helmets and bare heads.
 *
 * graceMs: how long someone can go undetected, or step out, before their visit ends. It is
 * longer than ByteTrack remembers a lost person, so a visit never ends before its track.
 * cooldownMs: how long a zone must be clear of people already reported before it reports again.
 */
export function createIncidentRules({ cv, graceMs = 3000, cooldownMs = 10_000 }) {
  let areas = [];
  let helmetArea = null;
  let highestId = 0;

  function setZones(zones) {
    const previous = areas;
    areas = zones.map((zone) => {
      const settings = JSON.stringify(zone);
      const unchanged = previous.find((area) => area.settings === settings);
      if (unchanged) return unchanged;

      const corners = zone.points.flatMap(({ x, y }) => [x, y]);
      return {
        zone,
        settings,
        polygon: cv.matFromArray(zone.points.length, 1, cv.CV_32FC2, corners),
        visits: new Map(),
        quietUntil: -Infinity,
      };
    });
    // OpenCV memory is not garbage collected.
    for (const area of previous) if (!areas.includes(area)) area.polygon.delete();
  }

  function setHelmetRule(on) {
    if (on === Boolean(helmetArea)) return;
    helmetArea = on ? { zone: HELMET_RULE, visits: new Map(), quietUntil: -Infinity } : null;
  }

  // ByteTrack can give someone a new ID. A brand-new ID that appears where another one just
  // vanished is treated as the same person, so it takes over that visit.
  function takeOver(visits, track, spot, visibleIds) {
    if (track.trackId <= highestId) return null;
    const reach = (track.y2 - track.y1) / 2;
    for (const [id, visit] of visits) {
      const distance = Math.hypot(visit.spot.x - spot.x, visit.spot.y - spot.y);
      if (visibleIds.has(id) || visit.outside || distance > reach) continue;
      visits.delete(id);
      return visit;
    }
    return null;
  }

  // True or false, or null when it cannot be seen. For the helmet rule, "inside" is bareheaded.
  function isInside({ polygon }, track, spot, { width, height }, heads) {
    if (!polygon) {
      const head = heads.get(track.trackId);
      return head ? head === "no_helmet" : null;
    }
    const point = new cv.Point(spot.x / width, spot.y / height);
    // Negative means outside. Zero is on the edge, which counts as inside.
    return cv.pointPolygonTest(polygon, point, false) >= 0;
  }

  function update(tracks, frame, timestamp, detections = []) {
    const visibleIds = new Set(tracks.map((track) => track.trackId));
    const heads = helmetArea ? matchHeads(tracks, detections) : null;
    const incidents = [];

    for (const area of helmetArea ? [...areas, helmetArea] : areas) {
      const { zone, visits } = area;
      for (const [id, visit] of visits) {
        if (timestamp - visit.lastInside > graceMs) visits.delete(id);
      }

      for (const track of tracks) {
        const spot = position(track);
        const inside = isInside(area, track, spot, frame, heads);
        let visit = visits.get(track.trackId);

        if (inside === false) {
          if (visit) visit.outside = true;
          continue;
        }

        visit ??= takeOver(visits, track, spot, visibleIds);
        if (inside === null) {
          // Keep the visit with this person, but let it run out if their head stays hidden.
          if (visit) {
            visit.spot = spot;
            visits.set(track.trackId, visit);
          }
          continue;
        }
        visit ??= {
          insideMs: 0,
          lastInside: timestamp,
          outside: false,
          reported: false,
        };
        visits.set(track.trackId, visit);

        // Time spent undetected counts as inside. Time seen outside does not.
        if (!visit.outside) visit.insideMs += timestamp - visit.lastInside;
        visit.outside = false;
        visit.lastInside = timestamp;
        visit.spot = spot;
        if (visit.insideMs < zone.thresholdSeconds * 1000) continue;

        if (!visit.reported && timestamp >= area.quietUntil) {
          incidents.push({
            type: area === helmetArea ? "no_helmet" : INCIDENT_TYPES[zone.type],
            zoneId: zone.id,
            zoneName: zone.name,
            severity: zone.severity,
            trackId: track.trackId,
            timestamp,
          });
        }
        // During a cooldown the visit counts as part of the incident already reported.
        visit.reported = true;
        area.quietUntil = timestamp + cooldownMs;
      }
    }

    highestId = Math.max(highestId, ...visibleIds);
    return incidents;
  }

  return { setZones, setHelmetRule, update };
}
