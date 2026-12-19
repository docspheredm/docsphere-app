"""
Summarises leave-one-model-out runs (train.py --exclude): how well each score flags films of an implant
model the network never saw, and a combined score.

Usage: python ml/ood_summary.py <dir containing one sub-folder per run, each with report.json>
"""
import json, sys
from pathlib import Path

import numpy as np


def auroc(pos, neg):
    pos, neg = np.asarray(pos), np.asarray(neg)
    return float((pos[:, None] > neg[None, :]).mean() + 0.5 * (pos[:, None] == neg[None, :]).mean())


def pct_rank(ref, x):
    """Percentile of each x within the in-library reference scores (0..1, higher = more familiar)."""
    ref = np.sort(np.asarray(ref))
    return np.searchsorted(ref, np.asarray(x), side="right") / len(ref)


def flagged(si, so, keep):
    thr = np.quantile(si, 1 - keep)
    return float((np.asarray(so) < thr).mean())


def main(root):
    rows, pooled = [], {}
    for rep in sorted(Path(root).glob("*/report.json")):
        r = json.loads(rep.read_text())["out_of_library"]
        sc = {k: (np.array(v["in"]), np.array(v["out"])) for k, v in r["scores"].items()}
        # combined: a film must look familiar to BOTH the classifier (confidence) and the feature bank (kNN)
        mi, mo = sc["max_softmax"]; ki, ko = sc["knn"]
        sc["confidence+knn"] = (np.minimum(pct_rank(mi, mi), pct_rank(ki, ki)), np.minimum(pct_rank(mi, mo), pct_rank(ki, ko)))
        for name, (si, so) in sc.items():
            row = {"held_out": r["excluded"][0], "score": name, "auroc": auroc(si, so),
                   "flag@95": flagged(si, so, 0.95), "flag@90": flagged(si, so, 0.90), "flag@80": flagged(si, so, 0.80)}
            rows.append(row)
            pooled.setdefault(name, []).append(row)
        rows.append({"held_out": r["excluded"][0], "score": "called_as", "called_as": r["called_as"]})
    for row in rows:
        if row["score"] == "called_as":
            print(f"  {row['held_out']}: unseen films were called {row['called_as']}")
        else:
            print(f"{row['held_out']:40s} {row['score']:16s} AUROC {row['auroc']:.3f}  flagged at 95/90/80 % answered: "
                  f"{row['flag@95']:.0%} / {row['flag@90']:.0%} / {row['flag@80']:.0%}")
    print("\nMEAN over held-out models")
    for name, rs in pooled.items():
        print(f"{name:16s} AUROC {np.mean([x['auroc'] for x in rs]):.3f}  flagged at 95/90/80 %: "
              f"{np.mean([x['flag@95'] for x in rs]):.0%} / {np.mean([x['flag@90'] for x in rs]):.0%} / {np.mean([x['flag@80'] for x in rs]):.0%}")


if __name__ == "__main__":
    main(sys.argv[1])
