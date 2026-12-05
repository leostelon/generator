# Lium templates

## Private template

Use a prebuilt Hub image. Do not paste this Dockerfile into Lium: paste builds have no network, so they cannot clone ComfyUI or `npm ci`.

Build and push later, from a machine with Docker and network. Do not bake model weights. Checkpoints and LoRAs stay on the volume.

```bash
docker build --platform linux/amd64 -t docker.io/leostelon/generator:lium .
docker push docker.io/leostelon/generator:lium
```

The repo-root `Dockerfile` is this image (ComfyUI + generator web).

### Template fields

| Field | Value |
| --- | --- |
| Image | `docker.io/leostelon/generator` |
| Tag | `lium` |
| Ports | `22` (SSH), `40000` (ComfyUI), `40001` (web UI) |
| Volume path | `/data` (`DATA_ROOT` and `DATA_DIR`) |
| Start command | `/usr/local/bin/start-pod.sh` |

The start command links `/data/models` into ComfyUI, launches ComfyUI on port 40000 and the generator web UI on port 40001, then `sleep infinity` so the container stays up. It does not download weights.

## Public template

Ready-made Comfy image from [yanwk/comfyui-boot](https://hub.docker.com/r/yanwk/comfyui-boot) on Docker Hub. ComfyUI + Manager only — no generator web.

| Field | Value |
| --- | --- |
| Image | `yanwk/comfyui-boot` |
| Tag (CUDA 13.0 slim) | `cu130-slim-v2` |
| Tag (CUDA 12.6 slim) | `cu126-slim` (alternate) |

Full image ref: `yanwk/comfyui-boot:cu130-slim-v2`.

## Access Comfy when 8188 is not published

If Comfy listens on the pod at `127.0.0.1:8188` (or `0.0.0.0:8188`) but Lium does not map that port publicly, tunnel from your Mac:

```bash
ssh -L 18888:127.0.0.1:8188 -o HostKeyAlias=lium-pod-cc15df95-aa7d-418a-b282-4812becc8911 root@172.12.68.81 -p 41099
```

Then open http://127.0.0.1:18888/

`HostKeyAlias`, host, and `-p` change per pod.
