# Experiment & Kaggle Submission Results

| File | Rows | Description | Score (`utils.score` / Kaggle) |
| --- | ---: | --- | --- |
| [`submission.csv`](submission.csv) | 200 | Competition-best `v3` Kaggle test predictions (`92 pay`, `108 not_pay`) from **`9`-checkpoint consensus** (`src/ensemble_v3.py`, Modal OCR/VLM + Stage-2 VAT + `ElsinoreDB` guards). See [`submission.meta.json`](submission.meta.json); **not regenerated identically by single-LoRA `src/pipeline.py`**, whose reproducible single-checkpoint HF H200 score is **`0.99730`** at `HEAD` (`+VLM`, `ref: 59365877`) / **`0.98403`** (`no-VLM`, `ref: 59365083`). | **`1.00000`** Kaggle Public LB (`ref: 59362036`, `ext * cls`) |
| [`train-finetunedgenerated.csv`](train-finetunedgenerated.csv) | 400 | Fine-tuned Path B `epoch_3` LoRA + base Apertus Stage 2 VAT predictions across all `400` train PDFs (`167 pay`, `233 not_pay`: `82` held-out OOS + `318` in-sample) | **`0.9953`** overall (`ext: 0.9982`, `cls: 0.9970`; OOS `82`: `0.9965`, in-sample `318`: `0.9949`) |
| [`train.csv`](train.csv) | 400 | Official Kaggle ground-truth training labels (`168 pay`, `232 not_pay`) | Ground truth |
| [`val_pathb_82.csv`](val_pathb_82.csv) | 82 | Path B held-out validation predictions (`42` unseen vendors + `40` seen vendors) | **`0.9965`** overall (`unseen: 0.9932`, `seen: 1.0000`) |
| [`train_e1_baseline.csv`](train_e1_baseline.csv) | 400 | Path A `e1-fin-r16-lr2e-4-s0` baseline predictions across all `400` train PDFs | `0.4080` (`ext: 0.7457`, `cls: 0.5471`) |
| [`pathb_eval_final.json`](pathb_eval_final.json) | — | Full breakdown for `ep2`/`ep3` raw, guarded, Stage 2, and `val_noisy` (`n=114`) | `val_noisy` pres acc `0.9424`, null-trap recall `0.9688` |
