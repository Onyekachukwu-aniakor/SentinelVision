"""Exports YOLO11n to ONNX and saves the results detector.test.js compares against.

Only needed when the model or the test images change. Run it with ultralytics, onnx,
onnxslim and onnxruntime installed in a virtual environment outside OneDrive:

    python tests/fixtures/generate.py
"""

import json
import os
import shutil
import tempfile
from pathlib import Path

import cv2
from ultralytics import YOLO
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


def export_model():
    # Work in a temporary folder so the .pt weights are not left in the repository.
    os.chdir(tempfile.mkdtemp())
    model = YOLO("yolo11n.pt")
    exported = model.export(format="onnx", imgsz=640, opset=17, simplify=True, dynamic=False)
    shutil.copy(exported, PUBLIC / "yolo11n.onnx")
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


if __name__ == "__main__":
    save_images()
    export_model()
    save_expected()
