// Incident rules: turn tracked people into intrusion, loitering and crowding incidents.
// OpenCV and the timestamps are passed in, so the same code runs in the browser and in Node.

const INCIDENT_TYPES = { restricted: "intrusion", monitored: "loitering" };

// A person's position is where they stand: the bottom centre of their box.
const position = ({ x1, x2, y2 }) => ({ x: (x1 + x2) / 2, y: y2 });

/**
 * setZones(zones) takes { id, name, type, points, thresholdSeconds, severity } objects,
 * with points as 0-1 fractions of the frame. Crowd zones also have maxPeople.
 * update(tracks, { width, height }, timestamp) returns the incidents that start in this frame.
 *
 * graceMs: how long someone can go undetected, or step out, before their visit ends. It is
 * longer than ByteTrack remembers a lost person, so a visit never ends before its track.
 * cooldownMs: how long a zone must be clear of people already reported before it reports again.
 * For a crowd zone, both are about the crowd: how long the count can drop to the limit or below
 * before the crowd ends, and how long it must stay there before another one is reported.
 */
export function createIncidentRules({ cv, graceMs = 3000, cooldownMs = 10_000 }) {
  let areas = [];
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
        crowdedSince: null,
        lastCrowded: -Infinity,
      };
    });
    // OpenCV memory is not garbage collected.
    for (const area of previous) if (!areas.includes(area)) area.polygon.delete();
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

  function isInside({ polygon }, spot, { width, height }) {
    const point = new cv.Point(spot.x / width, spot.y / height);
    // Negative means outside. Zero is on the edge, which counts as inside.
    return cv.pointPolygonTest(polygon, point, false) >= 0;
  }

  // Counts only the people in this frame. Adding the ones just lost would count someone twice
  // whenever their ID changes, which is common in a crowd.
  function findCrowd(area, tracks, frame, timestamp) {
    const { zone } = area;
    const inside = tracks.filter((track) => isInside(area, position(track), frame));
    if (inside.length <= zone.maxPeople) return null;

    if (timestamp - area.lastCrowded > graceMs) area.crowdedSince = timestamp;
    area.lastCrowded = timestamp;
    if (timestamp - area.crowdedSince < zone.thresholdSeconds * 1000) return null;

    const reported = timestamp < area.quietUntil;
    area.quietUntil = timestamp + cooldownMs;
    if (reported) return null;
    return {
      type: "crowding",
      zoneId: zone.id,
      zoneName: zone.name,
      severity: zone.severity,
      // Every incident needs a person. This is the last one to arrive.
      trackId: Math.max(...inside.map((track) => track.trackId)),
      timestamp,
    };
  }

  function update(tracks, frame, timestamp) {
    const visibleIds = new Set(tracks.map((track) => track.trackId));
    const incidents = [];

    for (const area of areas) {
      const { zone, visits } = area;
      if (zone.type === "crowd") {
        const crowd = findCrowd(area, tracks, frame, timestamp);
        if (crowd) incidents.push(crowd);
        continue;
      }
      for (const [id, visit] of visits) {
        if (timestamp - visit.lastInside > graceMs) visits.delete(id);
      }

      for (const track of tracks) {
        const spot = position(track);
        let visit = visits.get(track.trackId);

        if (!isInside(area, spot, frame)) {
          if (visit) visit.outside = true;
          continue;
        }

        visit ??= takeOver(visits, track, spot, visibleIds) ?? {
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
            type: INCIDENT_TYPES[zone.type],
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

  return { setZones, update };
}
