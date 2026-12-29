"""Downloads the two helmet datasets and turns them into one YOLO dataset.

    python prepare.py

The images are SHEL5K (5,000) and Ultralytics Construction-PPE (1,000), both CC BY 4.0.
The result has four parts: train, val, test (SHEL5K) and test_ppe (Construction-PPE).
Neither test part is used for training.
"""

import argparse
import random
import shutil
import time
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path

import cv2
import numpy as np
import requests

SHEL5K = "https://data.mendeley.com/public-api/zip/9rcv8mm682/download/4"
PPE = "https://github.com/ultralytics/assets/releases/download/v0.0.0/construction-ppe.zip"

NAMES = ["person", "helmet", "no_helmet"]
SHEL5K_CLASSES = {
    "person": 0,
    "person_with_helmet": 0,
    "person_no_helmet": 0,
    "helmet": 1,
    "head": 2,  # SHEL5K uses "head" only for bare heads
}
PPE_CLASSES = {5: 0, 0: 1, 6: 2}

MAX_SIZE = 960
VAL_SHARE = 0.1
TEST_SHARE = 0.1


def download(url, path, attempts=8):
    """Carries on from where it stopped if the connection drops."""
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    for attempt in range(attempts):
        done = part.stat().st_size if part.exists() else 0
        try:
            headers = {"Range": f"bytes={done}-"}
            with requests.get(url, headers=headers, stream=True, timeout=60) as response:
                if response.status_code != 416:  # 416 means there is nothing left to send
                    response.raise_for_status()
                    resumed = response.status_code == 206
                    with part.open("ab" if resumed else "wb") as file:
                        for chunk in response.iter_content(1 << 20):
                            file.write(chunk)
                elif not zipfile.is_zipfile(part):
                    part.unlink()  # damaged, so start again
                    raise OSError("the file was damaged")
            if not zipfile.is_zipfile(part):
                raise OSError("the file is not complete")
            part.replace(path)
            return
        except (requests.RequestException, OSError) as error:
            print(f"{path.name}: {error}. Trying again.")
            time.sleep(min(30, 2**attempt))
    raise SystemExit(f"Could not download {url}")


def mirrored_rows(grey):
    """How many rows at the top are a mirror image of the rows below them."""
    height = grey.shape[0]
    for size in range(height // 2, 5, -1):
        strip = grey[:size][::-1]
        if np.abs(strip - grey[size : 2 * size]).mean() < 5:
            return size
    return 0


def crop_mirrors(image, boxes):
    """SHEL5K pads its pictures with mirrored edges, where upside-down heads are labelled but
    people are not. This cuts them off, with the boxes that were in them."""
    grey = cv2.GaussianBlur(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32)
    top, bottom = mirrored_rows(grey), mirrored_rows(grey[::-1])
    left, right = mirrored_rows(grey.T), mirrored_rows(grey.T[::-1])
    height, width = grey.shape
    # Nearly all of a real picture is left. If not, it was plain, and there was nothing to cut.
    if top + bottom > height * 0.6 or left + right > width * 0.6:
        return image, boxes

    cropped = image[top : height - bottom, left : width - right]
    limits = (width - left - right, height - top - bottom)
    kept = []
    for name, x1, y1, x2, y2 in boxes:
        area = (x2 - x1) * (y2 - y1)
        x1, x2 = (min(max(x - left, 0), limits[0]) for x in (x1, x2))
        y1, y2 = (min(max(y - top, 0), limits[1]) for y in (y1, y2))
        if (x2 - x1) * (y2 - y1) > area / 2:
            kept.append((name, x1, y1, x2, y2))
    return cropped, kept


def read_shel5k(archive):
    for name in sorted(archive.namelist()):
        if not name.endswith(".xml"):
            continue
        boxes = []
        for item in ET.fromstring(archive.read(name)).iter("object"):
            label = SHEL5K_CLASSES.get(item.findtext("name"))
            if label is not None:
                corners = (item.findtext(f"bndbox/{key}") for key in ("xmin", "ymin", "xmax", "ymax"))
                boxes.append((label, *map(float, corners)))
        picture = name.replace("/Annotations/", "/Images/")[:-4] + ".png"
        image = cv2.imdecode(np.frombuffer(archive.read(picture), np.uint8), cv2.IMREAD_COLOR)
        yield f"shel5k_{Path(name).stem}", "shel5k", *crop_mirrors(image, boxes)


def read_ppe(archive):
    names = set(archive.namelist())
    for name in sorted(names):
        if "/images/" not in name or name.endswith("/"):
            continue
        labels = name.replace("/images/", "/labels/").rsplit(".", 1)[0] + ".txt"
        image = cv2.imdecode(np.frombuffer(archive.read(name), np.uint8), cv2.IMREAD_COLOR)
        height, width = image.shape[:2]
        boxes = []
        for line in archive.read(labels).decode().splitlines() if labels in names else []:
            label, x, y, w, h = map(float, line.split())
            if int(label) in PPE_CLASSES:
                corners = (x - w / 2) * width, (y - h / 2) * height, (x + w / 2) * width, (y + h / 2) * height
                boxes.append((PPE_CLASSES[int(label)], *corners))
        source = "ppe_test" if "/val/" in name else "ppe_train"
        yield f"{source}_{Path(name).stem}", source, image, boxes


def fingerprint(image):
    """64 bits that stay almost the same when a picture is resized or compressed again."""
    small = cv2.resize(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), (9, 8), interpolation=cv2.INTER_AREA)
    return np.packbits(small[:, 1:] > small[:, :-1])


def group_copies(fingerprints, distance=5):
    """Gives near-identical pictures the same group number, so they stay in the same part."""
    prints = np.array(fingerprints)
    parent = list(range(len(prints)))

    def find(i):
        while parent[i] != i:
            parent[i] = i = parent[parent[i]]
        return i

    for i in range(len(prints)):
        differences = np.unpackbits(prints[i + 1 :] ^ prints[i], axis=1).sum(axis=1)
        for j in np.flatnonzero(differences <= distance):
            parent[find(i + 1 + int(j))] = find(i)
    return [find(i) for i in range(len(prints))]


def choose_parts(items, groups):
    """Returns the part for each picture, or None to leave it out."""
    members = {}
    for i, group in enumerate(groups):
        members.setdefault(group, []).append(i)

    parts = [None] * len(items)
    order = sorted(members)
    random.Random(0).shuffle(order)
    for position, group in enumerate(order):
        share = position / len(order)
        in_ppe_test = any(items[i][1] == "ppe_test" for i in members[group])
        for i in members[group]:
            source = items[i][1]
            if source == "ppe_test":
                parts[i] = "test_ppe"
            elif in_ppe_test:
                continue  # a copy of a test picture
            elif share < VAL_SHARE:
                parts[i] = "val"
            elif share < VAL_SHARE + TEST_SHARE:
                parts[i] = "test" if source == "shel5k" else None
            else:
                parts[i] = "train"
    return parts


def save(folder, name, image, boxes):
    height, width = image.shape[:2]
    lines = []
    for label, x1, y1, x2, y2 in boxes:
        x1, x2 = (min(max(x / width, 0), 1) for x in (x1, x2))
        y1, y2 = (min(max(y / height, 0), 1) for y in (y1, y2))
        if x2 > x1 and y2 > y1:
            lines.append(f"{label} {(x1 + x2) / 2:.6f} {(y1 + y2) / 2:.6f} {x2 - x1:.6f} {y2 - y1:.6f}")

    scale = MAX_SIZE / max(height, width)
    if scale < 1:
        size = (round(width * scale), round(height * scale))
        image = cv2.resize(image, size, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(folder / f"{name}.jpg"), image, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return lines


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--data", type=Path, default=Path("datasets"), help="folder for the images")
    data = parser.parse_args().data

    archives = {"shel5k": data / "shel5k.zip", "ppe": data / "construction-ppe.zip"}
    download(SHEL5K, archives["shel5k"])
    download(PPE, archives["ppe"])

    output = data / "helmet"
    shutil.rmtree(output, ignore_errors=True)
    unsorted = output / "unsorted"
    unsorted.mkdir(parents=True)

    items, fingerprints = [], []
    for key, reader in (("shel5k", read_shel5k), ("ppe", read_ppe)):
        with zipfile.ZipFile(archives[key]) as archive:
            for name, source, image, boxes in reader(archive):
                fingerprints.append(fingerprint(image))
                items.append((name, source, save(unsorted, name, image, boxes)))

    groups = group_copies(fingerprints)
    pictures, labels = Counter(), Counter()
    for (name, _, lines), part in zip(items, choose_parts(items, groups)):
        picture = unsorted / f"{name}.jpg"
        pictures[part or "left out"] += 1
        if part is None:
            picture.unlink()
            continue
        for kind in ("images", "labels"):
            (output / kind / part).mkdir(parents=True, exist_ok=True)
        picture.rename(output / "images" / part / picture.name)
        (output / "labels" / part / f"{name}.txt").write_text("\n".join(lines) + "\n")
        labels.update((part, int(line[0])) for line in lines)
    unsorted.rmdir()

    print(f"{len(items) - len(set(groups))} pictures are near-copies of another one")
    for part, count in pictures.items():
        counts = ", ".join(f"{labels[part, i]} {name}" for i, name in enumerate(NAMES))
        print(f"{part}: {count} pictures" + (f", {counts}" if part != "left out" else ""))


if __name__ == "__main__":
    main()
