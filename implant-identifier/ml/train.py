"""
Implant model classifier — INTERNAL PROTOTYPE.

Trains a small CNN on labelled AP radiographs (first source: the Orthonet data of Patel et al.,
Radiol Artif Intell 2021, doi:10.1148/ryai.2021200183 — licence "Unknown" on Kaggle, so anything
trained on it is internal R&D only until the authors give written permission; see ml/README.md).

Outputs, in --out (never inside the repo):
  model.onnx        input "image" float32 [1,1,S,S] in 0..1, output "logits" [1,C]
  labels.json       class order, image size, temperature, abstain threshold, data provenance
  report.json       validation and test metrics (top-1, top-3, per class, confusion, calibration)

Usage:
  python ml/train.py --data <dir with train.csv, test.csv and the images> --out <dir> [--epochs 25]
"""
import argparse, json, math, os, random, time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageOps
from sklearn.model_selection import GroupShuffleSplit
from torch.utils.data import DataLoader, Dataset
from torchvision import models
from torchvision.transforms import v2 as T

SEED = 7


def find_col(df, *names):
    low = {c.lower().strip(): c for c in df.columns}
    for n in names:
        if n in low:
            return low[n]
    raise KeyError(f"none of {names} in {list(df.columns)}")


def index_images(root: Path):
    """filename -> path, for every image under root (the archive nests folders)."""
    out = {}
    for p in root.rglob("*"):
        if p.suffix.lower() in {".png", ".jpg", ".jpeg"}:
            out.setdefault(p.name, p)
    return out


def load_split(csv: Path, images: dict):
    df = pd.read_csv(csv)
    fcol, lcol = find_col(df, "filenames", "filename", "file"), find_col(df, "labels", "label")
    try:
        pcol = find_col(df, "patient_id", "patient", "patientid")
    except KeyError:
        pcol = None
    rows = []
    for _, r in df.iterrows():
        p = images.get(Path(str(r[fcol])).name)
        if p is None:
            continue
        pid = str(r[pcol]) if pcol else Path(str(r[fcol])).name.split("_")[0]
        rows.append((p, str(r[lcol]), pid))
    missing = len(df) - len(rows)
    return rows, missing


def letterbox(img: Image.Image, size: int) -> Image.Image:
    """Grayscale, keep aspect ratio, pad to a square with black."""
    img = ImageOps.exif_transpose(img).convert("L")
    img.thumbnail((size, size), Image.BILINEAR)
    canvas = Image.new("L", (size, size), 0)
    canvas.paste(img, ((size - img.width) // 2, (size - img.height) // 2))
    return canvas


class Films(Dataset):
    def __init__(self, rows, classes, size, train):
        self.rows, self.idx, self.size = rows, {c: i for i, c in enumerate(classes)}, size
        aug = [
            T.RandomAffine(degrees=10, translate=(0.06, 0.06), scale=(0.85, 1.15)),
            T.RandomHorizontalFlip(),  # films of both sides exist; mirroring keeps the model's identity
            T.ColorJitter(brightness=0.25, contrast=0.3),
        ] if train else []
        self.tf = T.Compose([T.ToImage(), *aug, T.ToDtype(torch.float32, scale=True)])
        self.cache = {}

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        p, label, _ = self.rows[i]
        if p not in self.cache:
            self.cache[p] = letterbox(Image.open(p), self.size)
        return self.tf(self.cache[p]), self.idx[label]


def build_model(n_classes: int, pretrained: bool):
    w = models.MobileNet_V3_Large_Weights.IMAGENET1K_V2 if pretrained else None
    m = models.mobilenet_v3_large(weights=w)
    # 1-channel input: sum the RGB filters so ImageNet weights still apply
    conv = m.features[0][0]
    new = nn.Conv2d(1, conv.out_channels, conv.kernel_size, conv.stride, conv.padding, bias=False)
    new.weight.data = conv.weight.data.sum(1, keepdim=True)
    m.features[0][0] = new
    m.classifier[3] = nn.Linear(m.classifier[3].in_features, n_classes)
    return m


@torch.no_grad()
def predict(model, loader, device):
    model.eval()
    logits, ys = [], []
    for x, y in loader:
        logits.append(model(x.to(device)).float().cpu())
        ys.append(y)
    return torch.cat(logits), torch.cat(ys)


def fit_temperature(logits, y):
    """Single temperature minimising validation NLL (Guo et al. 2017)."""
    best, best_t = 1e9, 1.0
    for t in np.linspace(0.2, 5, 97):
        nll = F.cross_entropy(logits / t, y).item()
        if nll < best:
            best, best_t = nll, float(t)
    return best_t


def metrics(logits, y, classes, temperature, abstain):
    p = F.softmax(logits / temperature, 1)
    conf, top1 = p.max(1)
    top3 = p.topk(min(3, len(classes)), 1).indices
    n = len(y)
    per = {}
    for i, c in enumerate(classes):
        m = y == i
        if m.any():
            per[c] = {"n": int(m.sum()), "sensitivity": float((top1[m] == i).float().mean())}
    cm = torch.zeros(len(classes), len(classes), dtype=torch.int64)
    for t, q in zip(y, top1):
        cm[t, q] += 1
    # expected calibration error, 10 bins
    ece, bins = 0.0, torch.linspace(0, 1, 11)
    for lo, hi in zip(bins[:-1], bins[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            ece += m.float().mean().item() * abs((top1[m] == y[m]).float().mean().item() - conf[m].mean().item())
    answered = conf >= abstain
    return {
        "n": n,
        "top1": float((top1 == y).float().mean()),
        "top3": float((top3 == y[:, None]).any(1).float().mean()),
        "ece": ece,
        "abstain_threshold": abstain,
        "answered_share": float(answered.float().mean()),
        "top1_when_answered": float((top1[answered] == y[answered]).float().mean()) if answered.any() else None,
        "per_class": per,
        "confusion": cm.tolist(),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", type=int, default=320)
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--batch", type=int, default=24)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--no-pretrained", action="store_true")
    ap.add_argument("--target-precision", type=float, default=0.97, help="validation top-1 among answered films")
    a = ap.parse_args()
    random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)
    data, out = Path(a.data), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    images = index_images(data)
    train_csv = next(data.rglob("train.csv")); test_csv = next(data.rglob("test.csv"))
    train_rows, miss_tr = load_split(train_csv, images)
    test_rows, miss_te = load_split(test_csv, images)
    classes = sorted({r[1] for r in train_rows})
    test_rows = [r for r in test_rows if r[1] in classes]
    # the test set's patients must never appear in training
    test_pids = {r[2] for r in test_rows}
    leak = [r for r in train_rows if r[2] in test_pids and r[2] != "8888"]
    train_rows = [r for r in train_rows if r[2] not in test_pids or r[2] == "8888"]
    # validation split by patient
    gss = GroupShuffleSplit(n_splits=1, test_size=0.15, random_state=SEED)
    tr_i, va_i = next(gss.split(train_rows, groups=[r[2] for r in train_rows]))
    tr, va = [train_rows[i] for i in tr_i], [train_rows[i] for i in va_i]
    print(f"images {len(images)} | train {len(tr)} val {len(va)} test {len(test_rows)} | classes {len(classes)} "
          f"| missing train {miss_tr} test {miss_te} | test-patient films removed from train {len(leak)}", flush=True)

    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    counts = np.bincount([classes.index(r[1]) for r in tr], minlength=len(classes))
    weights = torch.tensor(counts.sum() / (len(classes) * np.maximum(counts, 1)), dtype=torch.float32)
    dl = lambda rows, train: DataLoader(Films(rows, classes, a.size, train), batch_size=a.batch, shuffle=train, num_workers=0)
    tr_dl, va_dl, te_dl = dl(tr, True), dl(va, False), dl(test_rows, False)

    model = build_model(len(classes), not a.no_pretrained).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    steps = a.epochs * math.ceil(len(tr) / a.batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=a.lr, total_steps=steps, pct_start=0.15)
    lossf = nn.CrossEntropyLoss(weight=weights.to(device), label_smoothing=0.05)
    best, best_state = -1.0, None
    for ep in range(a.epochs):
        model.train(); t0 = time.time(); tot = 0.0
        for x, y in tr_dl:
            opt.zero_grad()
            loss = lossf(model(x.to(device)), y.to(device))
            loss.backward(); opt.step(); sched.step(); tot += loss.item() * len(y)
        lv, yv = predict(model, va_dl, device)
        acc = float((lv.argmax(1) == yv).float().mean())
        print(f"epoch {ep + 1}/{a.epochs} loss {tot / len(tr):.3f} val top-1 {acc:.3f} ({time.time() - t0:.0f}s)", flush=True)
        if acc >= best:
            best, best_state = acc, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    model.load_state_dict(best_state)

    lv, yv = predict(model, va_dl, device)
    temp = fit_temperature(lv, yv)
    # abstain threshold: lowest confidence whose answered validation films reach the target precision
    pv = F.softmax(lv / temp, 1); cv, qv = pv.max(1)
    abstain = 1.0
    for t in np.linspace(0.3, 0.99, 70):
        m = cv >= t
        if m.sum() >= 5 and (qv[m] == yv[m]).float().mean() >= a.target_precision:
            abstain = float(t); break
    lt, yt = predict(model, te_dl, device)
    report = {
        "warning": "INTERNAL PROTOTYPE. Trained on data with licence 'Unknown'. Not for clinical use or distribution.",
        "classes": classes,
        "temperature": temp,
        "validation": metrics(lv, yv, classes, temp, abstain),
        "test": metrics(lt, yt, classes, temp, abstain),
        "sizes": {"train": len(tr), "val": len(va), "test": len(test_rows)},
    }
    (out / "report.json").write_text(json.dumps(report, indent=2))

    model.eval().cpu()
    dummy = torch.zeros(1, 1, a.size, a.size)
    torch.onnx.export(model, dummy, out / "model.onnx", input_names=["image"], output_names=["logits"], opset_version=17, dynamo=False)
    (out / "labels.json").write_text(json.dumps({
        "classes": classes, "size": a.size, "temperature": temp, "abstain_threshold": abstain,
        "preprocess": "grayscale, keep aspect, letterbox to size×size on black, values 0..1",
        "provenance": "Orthonet data (Patel et al. 2021, doi:10.1148/ryai.2021200183), Kaggle jamesphoward/orthonet-data v2; licence Unknown — internal prototype only",
    }, indent=2))
    print(json.dumps({k: report["test"][k] for k in ("n", "top1", "top3", "ece", "answered_share", "top1_when_answered")}, indent=2))


if __name__ == "__main__":
    main()
