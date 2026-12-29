"""Trains YOLO11n to find people, helmets and bare heads. Needs an NVIDIA graphics card.

    python train.py

If it was interrupted, running it again carries on from the last finished epoch.
"""

import argparse
from pathlib import Path

import torch
from ultralytics import YOLO
from ultralytics.utils import YAML

HERE = Path(__file__).resolve().parent


def write_config(data, **changes):
    """Saves data.yaml again with the full path to the images, which Ultralytics needs."""
    config = YAML.load(HERE / "data.yaml")
    config.update(path=str((data / "helmet").resolve()), **changes)
    path = data / f"{'-'.join(['helmet', *changes])}.yaml"
    YAML.save(path, config)
    return str(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--data", type=Path, default=Path("datasets"), help="folder with the images")
    parser.add_argument("--runs", type=Path, default=Path("runs"), help="folder for the results")
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--fraction", type=float, default=1.0, help="share of the images, for a quick try")
    parser.add_argument("--workers", type=int, default=8, help="processes that load images")
    args = parser.parse_args()

    folder = args.runs.resolve() / "helmet"
    if (folder / "finished").exists():
        print("Training has already finished. Delete", folder, "to start again.")
        return

    last = folder / "weights" / "last.pt"
    if last.exists():
        # Ultralytics takes the other settings from the file.
        YOLO(str(last)).train(resume=True, data=write_config(args.data))
    else:
        YOLO("yolo11n.pt").train(
            data=write_config(args.data),
            epochs=args.epochs,
            batch=args.batch,
            imgsz=args.imgsz,
            fraction=args.fraction,
            workers=args.workers,
            patience=15,  # stop early after 15 epochs without improvement
            seed=0,
            device=0 if torch.cuda.is_available() else "cpu",
            project=str(folder.parent),
            name=folder.name,
            exist_ok=True,
        )
    (folder / "finished").touch()


if __name__ == "__main__":
    main()
