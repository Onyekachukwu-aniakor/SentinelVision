// YOLO detection for one frame. OpenCV, the ONNX runtime and the file loader are
// passed in, so the same code runs in the browser and in Node.

const INPUT_SIZE = 640;
const PAD_COLOUR = 114;
const MAX_DETECTIONS = 300;

// Same rounding as Ultralytics' LetterBox.
export function letterboxGeometry(width, height, size = INPUT_SIZE) {
  const scale = Math.min(size / width, size / height);
  const newWidth = Math.max(1, Math.round(width * scale));
  const newHeight = Math.max(1, Math.round(height * scale));
  const padX = (size - newWidth) / 2;
  const padY = (size - newHeight) / 2;

  return {
    scale,
    newWidth,
    newHeight,
    left: Math.max(0, Math.round(padX - 0.1)),
    right: Math.round(padX + 0.1),
    top: Math.max(0, Math.round(padY - 0.1)),
    bottom: Math.round(padY + 0.1),
  };
}

// RGBA frame -> letterboxed RGB, 0-1, NCHW.
export function preprocess(cv, frame, size = INPUT_SIZE) {
  const geometry = letterboxGeometry(frame.width, frame.height, size);
  const { newWidth, newHeight, top, bottom, left, right } = geometry;
  const source = cv.matFromImageData(frame);
  const image = new cv.Mat();

  try {
    cv.cvtColor(source, image, cv.COLOR_RGBA2RGB);
    if (newWidth !== frame.width || newHeight !== frame.height) {
      cv.resize(image, image, new cv.Size(newWidth, newHeight), 0, 0, cv.INTER_LINEAR);
    }
    const colour = new cv.Scalar(PAD_COLOUR, PAD_COLOUR, PAD_COLOUR, 255);
    cv.copyMakeBorder(image, image, top, bottom, left, right, cv.BORDER_CONSTANT, colour);

    const pixels = image.data;
    const plane = size * size;
    const input = new Float32Array(3 * plane);
    for (let i = 0, p = 0; i < plane; i++, p += 3) {
      input[i] = pixels[p] / 255;
      input[plane + i] = pixels[p + 1] / 255;
      input[2 * plane + i] = pixels[p + 2] / 255;
    }
    return { input, geometry };
  } finally {
    // OpenCV memory is not garbage collected.
    source.delete();
    image.delete();
  }
}

export function iou(a, b) {
  const width = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const height = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (width <= 0 || height <= 0) return 0;

  const overlap = width * height;
  const areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
  const areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
  return overlap / (areaA + areaB - overlap);
}

// Keeps the best box of each overlapping group, separately for each class.
export function nonMaxSuppression(boxes, iouThreshold) {
  const kept = [];
  for (const box of [...boxes].sort((a, b) => b.score - a.score)) {
    const duplicate = kept.some(
      (other) => other.classId === box.classId && iou(other, box) > iouThreshold,
    );
    if (!duplicate) kept.push(box);
    if (kept.length === MAX_DETECTIONS) break;
  }
  return kept;
}

const clamp = (value, max) => Math.min(Math.max(value, 0), max);

// Output is [1, 4 + classes, anchors]: centre x, centre y, width, height, class scores.
function decode(output, labels, frame, geometry, { scoreThreshold, iouThreshold, classes }) {
  const [, rows, anchors] = output.dims;
  const { data } = output;
  const boxes = [];

  for (let i = 0; i < anchors; i++) {
    let classId = 0;
    let score = 0;
    for (let row = 4; row < rows; row++) {
      const value = data[row * anchors + i];
      if (value > score) {
        score = value;
        classId = row - 4;
      }
    }
    if (score <= scoreThreshold) continue;
    if (classes && !classes.includes(labels[classId])) continue;

    const x = data[i] - geometry.left;
    const y = data[anchors + i] - geometry.top;
    const halfWidth = data[2 * anchors + i] / 2;
    const halfHeight = data[3 * anchors + i] / 2;
    boxes.push({
      classId,
      className: labels[classId],
      score,
      x1: (x - halfWidth) / geometry.scale,
      y1: (y - halfHeight) / geometry.scale,
      x2: (x + halfWidth) / geometry.scale,
      y2: (y + halfHeight) / geometry.scale,
    });
  }

  return nonMaxSuppression(boxes, iouThreshold).map((box) => ({
    ...box,
    x1: clamp(box.x1, frame.width),
    y1: clamp(box.y1, frame.height),
    x2: clamp(box.x2, frame.width),
    y2: clamp(box.y2, frame.height),
  }));
}

/**
 * loadFile(url) resolves to a Uint8Array.
 * detect(frame) takes { data, width, height } in RGBA and returns boxes in frame pixels.
 */
export async function createDetector({
  cv,
  ort,
  modelUrl,
  labelsUrl,
  loadFile,
  executionProviders,
  classes = null,
  scoreThreshold = 0.25,
  iouThreshold = 0.7,
}) {
  const [model, labelBytes] = await Promise.all([loadFile(modelUrl), loadFile(labelsUrl)]);
  const labels = JSON.parse(new TextDecoder().decode(labelBytes));
  const session = await ort.InferenceSession.create(model, { executionProviders });
  const options = { scoreThreshold, iouThreshold, classes };

  async function detect(frame) {
    const { input, geometry } = preprocess(cv, frame);
    const tensor = new ort.Tensor("float32", input, [1, 3, INPUT_SIZE, INPUT_SIZE]);
    const results = await session.run({ [session.inputNames[0]]: tensor });
    const output = results[session.outputNames[0]];

    try {
      if (output.dims[1] !== labels.length + 4) {
        throw new Error("The labels file does not match the model.");
      }
      return decode(output, labels, frame, geometry, options);
    } finally {
      output.dispose();
      tensor.dispose();
    }
  }

  return { detect, release: () => session.release() };
}
