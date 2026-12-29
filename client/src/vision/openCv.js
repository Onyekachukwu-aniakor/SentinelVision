import cvReady from "@techstark/opencv-js";

// The package exports a Promise. Importing it with import() fails, because the module
// itself then looks like a Promise, so the worker imports this file instead.
export const loadOpenCv = () => cvReady;
