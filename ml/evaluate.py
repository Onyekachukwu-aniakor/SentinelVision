"""Scores the exported helmet model on pictures it never saw, next to the model the app uses now.

    python evaluate.py

The baseline is the ready-made YOLO11n. It has no helmet classes, so it is only scored on people.
Both are the exact files the website loads. The results go to results.json.
"""

import argparse
import json
from pathlib import Path

from ultralytics import YOLO

from train import write_config

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "client" / "public"
TESTS = {"SHEL5K": "test", "Construction-PPE": "test_ppe"}


def score(model_path, data, part, classes=None):
    config = write_config(data, test=f"images/{part}")
    metrics = YOLO(str(model_path), task="detect").val(
        data=config,
        split="test",
        imgsz=640,
        batch=1,
        rect=False,
        device="cpu",
        classes=classes,
        plots=False,
        verbose=False,
    )
    box = metrics.box
    return {
        metrics.names[int(label)]: {
            "precision": round(float(box.p[i]), 3),
            "recall": round(float(box.r[i]), 3),
            "mAP50": round(float(box.ap50[i]), 3),
            "mAP50-95": round(float(box.ap[i]), 3),
        }
        for i, label in enumerate(box.ap_class_index)
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--data", type=Path, default=Path("datasets"), help="folder with the images")
    parser.add_argument("--models", type=Path, default=PUBLIC, help="folder with helmet.onnx")
    parser.add_argument("--out", type=Path, default=HERE / "results.json")
    args = parser.parse_args()

    results = {}
    for title, part in TESTS.items():
        results[title] = {
            "pictures": len(list((args.data / "helmet" / "images" / part).iterdir())),
            "helmet model": score(args.models / "helmet.onnx", args.data, part),
            # Class 0 is "person" in both models.
            "baseline": score(PUBLIC / "yolo11n.onnx", args.data, part, classes=[0]),
        }
    args.out.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")

    for title, result in results.items():
        print(f"\n{title}, {result['pictures']} pictures")
        print(f"{'':28}precision  recall   mAP50  mAP50-95")
        for model in ("helmet model", "baseline"):
            for name, values in result[model].items():
                row = "".join(f"{value:9.3f}" for value in values.values())
                print(f"{model + ', ' + name:28}{row}")


if __name__ == "__main__":
    main()
