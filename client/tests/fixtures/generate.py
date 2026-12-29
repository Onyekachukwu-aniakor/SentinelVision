"""Exports YOLO11n to ONNX and saves the results the vision tests compare against.

Only needed when the model or the test images change. Run it with ultralytics, onnx,
onnxslim and onnxruntime installed in a virtual environment outside OneDrive:

    python tests/fixtures/generate.py
"""

import json
import os
import shutil
import tempfile
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np
import onnx
from ultralytics import YOLO
from ultralytics.engine.results import Boxes
from ultralytics.trackers.byte_tracker import BYTETracker
from ultralytics.utils import ASSETS

FIXTURES = Path(__file__).resolve().parent
PUBLIC = FIXTURES.parents[1] / "public"


def save_images():
    """A tall frame that gets shrunk and a wide one that gets enlarged, as lossless PNG."""
    bus = cv2.imread(str(ASSETS / "bus.jpg"))
    tall = cv2.resize(bus, (600, 800), interpolation=cv2.INTER_AREA)
    wide = cv2.resize(bus[380:920, 0:810], (480, 320), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(FIXTURES / "tall.png"), tall)
    cv2.imwrite(str(FIXTURES / "wide.png"), wide)


def halve_weights(path):
    """Stores the weights as 16-bit numbers, which halves the download.

    A Cast after each one turns it back into 32 bits when the model loads, so it runs at the same
    speed on every backend. The boxes barely change: detector.test.js still matches Python.
    """
    model = onnx.load(str(path))
    graph = model.graph
    casts = []
    for tensor in graph.initializer:
        values = onnx.numpy_helper.to_array(tensor)
        if values.dtype != np.float32 or values.size < 1000 or np.abs(values).max() > 65000:
            continue
        name = tensor.name
        tensor.CopyFrom(onnx.numpy_helper.from_array(values.astype(np.float16), f"{name}_half"))
        casts.append(onnx.helper.make_node("Cast", [tensor.name], [name], to=onnx.TensorProto.FLOAT))
    nodes = [*casts, *graph.node]
    del graph.node[:]
    graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, str(path))


def export_model():
    # Work in a temporary folder so the .pt weights are not left in the repository.
    os.chdir(tempfile.mkdtemp())
    model = YOLO("yolo11n.pt")
    exported = model.export(format="onnx", imgsz=640, opset=17, simplify=True, dynamic=False)
    shutil.copy(exported, PUBLIC / "yolo11n.onnx")
    halve_weights(PUBLIC / "yolo11n.onnx")
    names = [model.names[i] for i in range(len(model.names))]
    (PUBLIC / "yolo11n.labels.json").write_text(json.dumps(names) + "\n", encoding="utf-8")


def save_expected():
    model = YOLO(str(PUBLIC / "yolo11n.onnx"), task="detect")
    expected = {}
    for name in ("tall", "wide"):
        result = model.predict(str(FIXTURES / f"{name}.png"), imgsz=640, conf=0.25, iou=0.7)[0]
        expected[name] = [
            {
                "className": result.names[int(box.cls)],
                "score": round(float(box.conf), 4),
                "box": [round(value, 2) for value in box.xyxy[0].tolist()],
            }
            for box in result.boxes
        ]
        print(name, len(expected[name]), "boxes")
    (FIXTURES / "expected.json").write_text(json.dumps(expected, indent=2) + "\n", encoding="utf-8")



def save_tracks():
    """Runs Ultralytics' ByteTrack over made-up walkers and saves which box got which ID."""
    rng = np.random.default_rng(7)
    # x, y, width, height, speed x, speed y. The first two cross, and so do the next two.
    walkers = [
        (100, 300, 90, 240, 5, 0),
        (800, 310, 95, 250, -5, 0),
        (300, 150, 60, 170, 3, 0.4),
        (620, 200, 60, 170, -2, -0.2),
        (950, 500, 100, 260, -1, -1.5),
    ]
    frames = []
    for i in range(150):
        boxes = []
        for n, (x, y, w, h, vx, vy) in enumerate(walkers):
            if n == 4 and 60 <= i < 80:  # fully hidden for 20 frames
                continue
            cx, cy = x + vx * i, y + vy * i
            nearest = min(
                (abs(cx - ox - ovx * i) for k, (ox, _, _, _, ovx, _) in enumerate(walkers) if k // 2 == n // 2 and k != n),
                default=999,
            )
            hidden = n % 2 == 1 and nearest < w  # the one behind gets a weak score
            score = rng.uniform(0.12, 0.35) if hidden else rng.uniform(0.6, 0.9)
            if rng.random() < 0.04:
                continue
            jitter = rng.normal(0, 0.015, 4) * (w, h, w, h)
            corners = np.array([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]) + jitter
            boxes.append([*corners.round(1).tolist(), round(float(score), 3)])
        if i % 13 == 5:  # a false detection that lasts one frame
            x, y = rng.uniform(0, 900, 2)
            boxes.append([round(x, 1), round(y, 1), round(x + 80, 1), round(y + 200, 1), 0.5])
        frames.append(boxes)

    tracker = BYTETracker(
        SimpleNamespace(
            track_high_thresh=0.4,
            track_low_thresh=0.1,
            new_track_thresh=0.4,
            track_buffer=30,
            match_thresh=0.8,
            fuse_score=True,
        )
    )
    result = []
    for boxes in frames:
        rows = np.array([[*box, 0] for box in boxes], dtype=np.float32).reshape(-1, 6)
        tracks = tracker.update(Boxes(rows, (1080, 1920)))
        # Rows are x1, y1, x2, y2, track ID, score, class, box index.
        ids = {int(row[7]): int(row[4]) for row in tracks}
        result.append([[*box, ids.get(k)] for k, box in enumerate(boxes)])
    lines = ",\n".join(json.dumps(frame, separators=(",", ":")) for frame in result)
    (FIXTURES / "tracks.json").write_text(f"[\n{lines}\n]\n", encoding="utf-8")
    print("tracks", len({box[5] for frame in result for box in frame} - {None}), "IDs")


if __name__ == "__main__":
    save_images()
    export_model()
    save_expected()
    save_tracks()
