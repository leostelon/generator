# LoRA train GPU bootstrap image

Bakes the proven GPU bootstrap (from `bootstrap-gpu.sh` / Salad lessons): CUDA PyTorch runtime, apt deps, recursive `kohya_ss` clone, venv, tensorflow/tensorboard pins, `requirements_linux.txt`, and `/root/lora_oc/{models,dataset/10_ocrena,output}`.

**SDXL is not in the image by default** (~6.5GB). The entrypoint downloads it on first boot if missing or incomplete. Pass `--build-arg BAKE_SDXL=1` only if you want it embedded.

Hub tag: **`leostelon/lora-train-ui:sdxl`**

No ports exposed (shell/GPU box image; not a web UI).

## Build (Docker Hub — needs network)

Build on amd64 with network for git clone + pip (not for offline/Lium paste):

```bash
docker build --platform linux/amd64 \
  -t leostelon/lora-train-ui:sdxl \
  ./images
```

Optional: bake SDXL into the image:

```bash
docker build --platform linux/amd64 \
  --build-arg BAKE_SDXL=1 \
  -t leostelon/lora-train-ui:sdxl \
  ./images
```

## Push

```bash
docker push leostelon/lora-train-ui:sdxl
```

## Run

```bash
docker run --gpus all -it --name lora-train \
  -v "$PWD/dataset:/root/lora_oc/dataset" \
  leostelon/lora-train-ui:sdxl
```

First start downloads SDXL into `/root/lora_oc/models/` if absent, then `sleep infinity`.

## Inside the container

```bash
source /opt/kohya_ss/venv/bin/activate
```

| Path | Purpose |
|------|---------|
| `/opt/kohya_ss` | kohya_ss + venv |
| `/root/lora_oc/models` | SDXL base (+ other checkpoints) |
| `/root/lora_oc/dataset/10_ocrena` | training images |
| `/root/lora_oc/output` | LoRA outputs |
