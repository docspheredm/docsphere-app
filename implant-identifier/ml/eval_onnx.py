"""
Re-scores the exported model.onnx with onnxruntime (the same runtime family the app will use on-device)
on the held-out test films, using only labels.json for preprocessing — proves the export matches training.

Usage: python ml/eval_onnx.py --data <dataset dir> --model <out dir>
"""
import argparse, json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pandas as pd
from PIL import Image

from train import index_images, letterbox


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--model", required=True)
    a = ap.parse_args()
    out = Path(a.model)
    meta = json.loads((out / "labels.json").read_text())
    classes, size, T, thr = meta["classes"], meta["size"], meta["temperature"], meta["abstain_threshold"]
    sess = ort.InferenceSession(str(out / "model.onnx"), providers=["CPUExecutionProvider"])
    images = index_images(Path(a.data))
    df = pd.read_csv(next(Path(a.data).rglob("test.csv")))
    n = top1 = top3 = answered = right_answered = 0
    for _, r in df.iterrows():
        if r["labels"] not in classes:
            continue
        x = np.asarray(letterbox(Image.open(images[r["filenames"]]), size), dtype=np.float32)[None, None] / 255.0
        z = sess.run(["logits"], {"image": x})[0][0] / T
        p = np.exp(z - z.max()); p /= p.sum()
        order = np.argsort(-p)
        y = classes.index(r["labels"])
        n += 1; top1 += order[0] == y; top3 += y in order[:3]
        if p[order[0]] >= thr:
            answered += 1; right_answered += order[0] == y
    print(json.dumps({"n": n, "top1": top1 / n, "top3": top3 / n, "answered_share": answered / n,
                      "top1_when_answered": right_answered / answered if answered else None}, indent=2))


if __name__ == "__main__":
    main()
