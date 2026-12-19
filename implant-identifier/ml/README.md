# Implant model classifier: internal prototype

Status: **internal R&D only.** Nothing trained here ships in the app until every training source has a licence
that allows commercial use. The plan is in `../docs/implant-recognition-plan.md`.

## Data
| Source | Where | Licence | Allowed use now |
|---|---|---|---|
| Orthonet data: Patel R et al., *Radiol Artif Intell* 2021;3:e200183 (doi:10.1148/ryai.2021200183). 12 implant models, AP hip and knee films, Imperial College Healthcare (HRA/IRAS 277725). | Kaggle `jamesphoward/orthonet-data`, v2, 5.16 GB | **Unknown** (none stated). The paper released the films "to facilitate multi-institutional collaboration". | Internal prototype and benchmarking. Permission requested from the corresponding author on 19 Dec 2026. |

Keep data and weights **outside this repository**. `.gitignore` blocks `*.onnx`, `*.pt` and data folders here as a safety net.

## Run
```bash
python3 -m venv .venv && .venv/bin/pip install torch torchvision onnx onnxruntime pandas pillow scikit-learn
.venv/bin/python ml/train.py --data <unzipped orthonet data> --out <folder outside the repo>
```
The script:
- splits by patient;
- removes films of test-set patients from training;
- weights the classes;
- fine-tunes MobileNetV3-Large, starting from ImageNet weights, on one-channel 320×320 letterboxed films;
- fits a temperature on validation, plus an abstain threshold at 97 % validation precision;
- reports top-1, top-3, per-class sensitivity, confusion and ECE on the paper's own 180-film test set;
- exports `model.onnx` (about 17 MB, fp32) and `labels.json`.

## Path to the app (after permission)
The app will run `model.onnx` on the device with onnxruntime-web (WASM), loaded from the app's own origin under
the existing CSP (`connect-src 'self'`; `wasm-unsafe-eval` will be needed).
- The model's answer is shown beside the catalogue shortlist as "Design consistent with …".
- Below the abstain threshold, the app says "not confident / implant may not be in the library".
- Every result keeps the instruction to confirm the model from the operation note or implant sticker.

## Results: prototype run, 19 Dec 2026 (Orthonet, internal only)
MobileNetV3-Large, 384 px, 30 epochs on an Apple M4 (about 12 min). Splits: 983 training and 186 validation films (by patient), and
the paper's own held-out test set (180 films, 15 per model, no patient overlap).

| | Top-1 | Top-3 | ECE |
|---|---|---|---|
| Validation | 99.5 % | 100 % | 0.003 |
| **Test** | **98.3 %** | **99.4 %** | 0.013 |
| Test, re-scored from `model.onnx` with onnxruntime | 98.3 % | 99.4 % | — |

Patel 2021 reported 98.9 % top-1 with an ensemble; this is a single 17 MB model.
- Test errors (3 of 180): 2 Polarstem films (called Corail-collar and Exeter) and 1 Furlong collared film (called Furlong collarless).
- Every other model scored 15 of 15.

## Unknown implants: leave-one-model-out test, all 12 models, 19 Dec 2026
Each run drops one implant model from training entirely (20 epochs, 384 px). It then measures how many films of that
unseen model are flagged "not confident" while 90 % of known-model test films are still answered. Accuracy on the known
models stayed at 97.6–99.4 % top-1 in every run.

| Held-out model | Confidence (softmax) | **kNN feature distance** | AUROC, kNN vs confidence | Unseen films otherwise called |
|---|---|---|---|---|
| Corail, collar | 97 % | **98 %** | 0.98 vs 0.98 | Furlong collar, Corail no-collar |
| Corail, no collar | 78 % | **92 %** | 0.96 vs 0.89 | Accolade II, Anthology, Polarstem, Corail collar |
| Furlong, collar | 30 % | **53 %** | 0.81 vs 0.60 | Furlong no-collar |
| Furlong, no collar | 52 % | **93 %** | 0.93 vs 0.74 | Furlong collar |
| Anthology | 74 % | **91 %** | 0.96 vs 0.88 | Accolade II, Corail, Polarstem |
| Polarstem | 45 % | **54 %** | 0.88 vs 0.69 | Corail no-collar |
| Accolade II | 67 % | **83 %** | 0.92 vs 0.82 | Corail no-collar, Anthology |
| Exeter | 91 % | **94 %** | 0.97 vs 0.95 | Anthology, Polarstem, Corail |
| P.F.C. Sigma (knee) | **33 %** | 14 % | 0.72 vs 0.62 | Genesis II (128 of 129) |
| Genesis II (knee) | 16 % | **29 %** | 0.84 vs 0.63 | Sigma (170 of 172) |
| Legion (revision knee) | 64 % | **100 %** | 0.97 vs 0.84 | Genesis II |
| Oxford UKA (knee) | 100 % | **100 %** | 0.99 vs 0.99 | Sigma, Genesis II |
| **Mean** | 62 % | **75 %** | **0.91 vs 0.80** | |

Mean at other operating points (answering 95 / 90 / 80 % of known films):
- kNN flags 59 / 75 / 86 % of unseen films.
- Confidence flags 56 / 62 / 66 %.
- Mahalanobis flags 56 / 72 / 84 %; combining confidence with kNN gives 62 / 73 / 82 %.
kNN stays the best single gate.

**Primary total knees are the gate's blind spot.** The library holds only two primary TKA designs (Sigma, Genesis II). With one left out, nearly every unseen film was called the other one, and the gate caught only 14–29 %. The network has learnt "primary TKA" rather than the model. So an unseen primary TKA (ATTUNE, Freedom, Buechel-Pappas, LCS, Persona, Triathlon and so on) will often be named Sigma or Genesis II with confidence.

Until the library holds many primary TKA designs and an "other TKA" class, **knee model names from this classifier must not be shown**. Knee read-outs stay at the catalogue shortlist ("design consistent with", top 3, confirm from the op note).

**Decision:** the unknown-implant gate is kNN feature distance (k = 5, Sun et al. 2022), with the threshold set to answer
90 % of validation films. `train.py` now exports the following for the app:
- `model.onnx`, with outputs `logits` and `embedding`;
- `bank.f16`, the training-film features (about 2.5 MB);
- the gate rule, in `labels.json`.

**What this still does not show:**
- **Close lookalikes slip through.** About half of unseen Polarstem films still passed the gate as Corail. Two defences remain: the report always shows the top 3 and asks for op-note confirmation, and training with an "other implant" class (outlier exposure) once partner hospitals supply films of models outside the library.
- **Primary TKA:** see above. Knee model names are not safe to show from this prototype.
- **One hospital only.** All films come from Imperial College Healthcare. External validation on another hospital's films is required (Karnuta 2023).
- **No licence.** Weights stay out of the repo and the app until the authors give written permission.
