# Model & LoRA download UI — architecture

Fits beside the train UI plan (`docs/lora-train-ui-plan.md` if present). v1: **Next.js app** (App Router) in the same Docker image as kohya; no multi-user auth.

## Goal

From the web UI, pull **base checkpoints** (e.g. SDXL) and **LoRAs** (Hugging Face / Civitai / URL) into known folders on the GPU box, with progress and cancel — so training and ComfyUI never need `scp`/`wget` by hand.

## Layout on disk (single volume)

```
/data/
  models/
    checkpoints/     # SDXL base, etc.
    loras/           # trained + downloaded LoRAs
  datasets/          # existing train upload path
  output/            # kohya outputs (already downloadable)
  cache/             # HF / Civitai temp partials
```

Mount `/data` as a volume so pods can die without losing weights. Entrypoint creates dirs if missing.

## Process model

```
Browser  --HTTP/SSE-->  Next.js (App Router)
                           |
                           +-- Route Handlers / Server Actions  (/api/models/*)
                           +-- DownloadWorker (in-process or small Node sidecar;
                           |      1–2 concurrent jobs; /data/cache → models/)
                           +-- Catalog (JSON of known models)
                           +-- Train trigger (later): spawn kohya CLI against /data
```

One Node process serves UI + APIs. Long downloads run as background jobs (not blocked on the request). Cap concurrency (default 1). Prefer Route Handlers for SSE progress; Server Actions for list/view/update/delete mutations.

## API surface (v1)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/models` | **List** installed models (kind, name, size, mtime, path, source_url, notes) |
| GET | `/api/models/{id}` | **View** one model: metadata + optional preview notes / trigger words |
| PATCH | `/api/models/{id}` | **Update** metadata: display name, kind, notes, trigger, tags (file stays; rename optional) |
| DELETE | `/api/models/{id}` | **Delete** file + metadata |
| GET | `/api/models/{id}/file` | Download file to browser |
| GET | `/api/models/catalog` | Curated presets (SDXL base, common helpers) |
| POST | `/api/models/download` | Body: `{ source, url?, repo_id?, filename?, kind, dest_name? }` |
| GET | `/api/models/jobs/{id}` | Status, bytes, speed, error |
| GET | `/api/models/jobs/{id}/events` | SSE progress stream |
| DELETE | `/api/models/jobs/{id}` | Cancel + delete partial |

**Update** means metadata (and optional safe rename under `/data/models`); replacing weights is a new download job that can target the same logical id or a new one — no silent overwrite without confirm in the UI.

## Sources (paste a page or file URL)

The download form accepts a single string. The worker **detects the host** and routes:

1. **Hugging Face page or resolve URL**  
   Examples: `https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0` or `.../resolve/main/sd_xl_base_1.0.safetensors`  
   Parse `owner/repo` (+ optional filename / revision). Use `huggingface_hub` to fetch the file (or the catalog’s known safetensors if only the repo page is pasted). Optional `HF_TOKEN` from env for gated repos.

2. **Civitai model or download URL**  
   Examples: `https://civitai.com/models/12345` or `.../api/download/models/{versionId}`  
   If a model page: call Civitai API for the latest (or user-picked) version → download URL. If already an `/api/download/...` link: stream it. Optional `CIVITAI_TOKEN` from env when the model is early-access / requires auth.

3. **Direct URL** — any other `https://` with a `.safetensors` / `.ckpt` / `.pt` Content-Disposition or path; streamed GET with progress.

4. **Upload** — browser → server for files you already have locally.

Reject non-https and unknown schemes. Always: write to `cache/<job_id>.partial`, verify size (and sha256 when known), then atomic rename into `checkpoints/` or `loras/`.

## UI pages (same Next.js app)

1. **Library** — list installed checkpoints + LoRAs; row actions: **view**, **edit** (name/notes/trigger/kind), **download**, **delete** (confirm), copy path.
2. **Model detail** — view page: size, path, source URL, dates, notes/trigger; edit form posts PATCH; replace-weights CTA queues a new download.
3. **Get models** — catalog cards + paste HF/Civitai/URL form.
4. **Jobs** — live progress (SSE); cancel.
5. Reuse **Train** + **Outputs** from the train plan.

Keep one composition: Library is home; detail/edit is one purpose; Get models is install-only.

## Security / ops (v1 enough)

- Bind `0.0.0.0:3000` behind SSH tunnel or provider port; optional shared secret header later.
- Reject path traversal; allowlist dest under `/data/models`.
- Disk free-space check before start (refuse if < file size + 2GB headroom).
- Tokens only via env / secret mount, never logged.

## How this plugs into training

Train form “base model” dropdown = ready files in `checkpoints/`.  
LoRA strength tests / future Comfy path = `loras/`.  
If SDXL missing at first boot, catalog job can auto-queue the same HF URL we already use in entrypoint — UI replaces silent boot download with visible progress.

## Build order (no implementation in this task)

1. Shared Next.js app skeleton + `/data` layout + catalog JSON
2. Download worker + HF URL for SDXL base
3. Library + progress UI
4. Civitai + generic URL + upload
5. Wire train dropdown to installed checkpoints

## Out of scope for this slice

- ComfyUI embedding, multi-tenant auth, billing  
- Searching Civitai/HF full catalogs in-app (paste id/url is enough)  
- Training itself (covered in train UI plan)
