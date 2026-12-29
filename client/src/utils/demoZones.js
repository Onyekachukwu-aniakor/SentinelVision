// The floor on each side of the striped tape in demo.mp4, and in the home page's clips from it.
export const DEMO_ZONES = [
  {
    id: "demo-restricted",
    name: "Storage",
    type: "restricted",
    points: [
      { x: 0, y: 0.25 },
      { x: 0.28, y: 0.3 },
      { x: 0.49, y: 0.47 },
      { x: 0.21, y: 1 },
      { x: 0, y: 1 },
    ],
    thresholdSeconds: 3,
    severity: "high",
  },
  {
    id: "demo-monitored",
    name: "Walkway",
    type: "monitored",
    points: [
      { x: 0.52, y: 0.47 },
      { x: 1, y: 0.35 },
      { x: 1, y: 1 },
      { x: 0.23, y: 1 },
    ],
    // Shorter than usual, because the video is only 76 seconds long.
    thresholdSeconds: 10,
    severity: "medium",
  },
];
