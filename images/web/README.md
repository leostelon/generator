# LoRA train UI — web image

Docker packaging for the existing Next.js app in `apps/web` (models + datasets UI). No kohya/training in this image.

Hub tag suggestion: **`leostelon/lora-train-ui:web`**

Binds `0.0.0.0:3000`. Persists under `/data` via `DATA_ROOT` (matches the app).

## Layout

```
/data/
  models/checkpoints/
  models/loras/
  datasets/
  cache/
  meta/
  output/
```

## Build (from repo root)

```bash
docker build -f images/web/Dockerfile -t leostelon/lora-train-ui:web .
```

## Run

```bash
mkdir -p "$PWD/data"
docker run --rm -p 3000:3000 \
  -v "$PWD/data:/data" \
  -e HF_TOKEN=... \
  -e CIVITAI_TOKEN=... \
  leostelon/lora-train-ui:web
```

Open http://localhost:3000

## Env

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATA_ROOT` | `/data` | Models, datasets, cache, meta |
| `HF_TOKEN` | (unset) | Gated Hugging Face downloads |
| `CIVITAI_TOKEN` | (unset) | Early-access Civitai downloads |
| `PORT` | `3000` | HTTP port |
| `HOSTNAME` | `0.0.0.0` | Bind address |

## Push (optional)

```bash
docker login
docker push leostelon/lora-train-ui:web
```

If Hub login is unavailable, keep the image local and use the build/run commands above.
