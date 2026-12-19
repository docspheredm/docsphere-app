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

**What this does not show yet:**
- **No test on unseen implants.** The model always picks one of its 12 classes, and the abstain threshold is untested because no wrong answers happened on validation. Next: leave-one-model-out runs to measure how often an unseen implant is flagged "not confident".
- **One hospital only.** All films come from Imperial College Healthcare. External validation on another hospital's films is required (Karnuta 2023).
- **No licence.** Weights stay out of the repo and the app until the authors give written permission.
