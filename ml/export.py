"""Turns the trained model into the two files the website loads.

    python export.py

Writes helmet.onnx and helmet.labels.json to client/public/.
"""

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import onnx
from ultralytics import YOLO

PUBLIC = Path(__file__).resolve().parents[1] / "client" / "public"


def halve_weights(path):
    """Stores the weights as 16-bit numbers, which halves the download. The same step as in
    client/tests/fixtures/generate.py, where it is explained."""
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


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--runs", type=Path, default=Path("runs"), help="folder train.py wrote to")
    parser.add_argument("--out", type=Path, default=PUBLIC, help="folder for the two files")
    args = parser.parse_args()

    model = YOLO(str(args.runs / "helmet" / "weights" / "best.pt"))
    # The same settings as yolo11n.onnx, so detector.js can read both.
    exported = model.export(format="onnx", imgsz=640, opset=17, simplify=True, dynamic=False)
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out / "helmet.onnx"
    shutil.move(exported, target)
    halve_weights(target)

    names = [model.names[i] for i in range(len(model.names))]
    (args.out / "helmet.labels.json").write_text(json.dumps(names) + "\n", encoding="utf-8")
    print(f"{target}: {target.stat().st_size:,} bytes, classes {', '.join(names)}")


if __name__ == "__main__":
    main()
