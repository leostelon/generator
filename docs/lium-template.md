# Lium private template

Use a prebuilt Hub image. Do not paste this Dockerfile into Lium: paste builds have no network, so they cannot clone kohya, install ComfyUI, or `npm ci`.

Build and push later, from a machine with Docker and network. Do not bake model weights. Checkpoints and LoRAs stay on the volume.

```bash
docker build --platform linux/amd64 -t docker.io/leostelon/generator:lium .
docker push docker.io/leostelon/generator:lium
```

The repo-root `Dockerfile` is this image. `images/Dockerfile` is the older kohya-only image (`leostelon/lora-train-ui:sdxl`) and is not the template.

## Template fields

| Field | Value |
| --- | --- |
| Image | `docker.io/leostelon/generator` |
| Tag | `lium` |
| Ports | `22` (SSH), `40000` (ComfyUI), `40001` (web UI) |
| Volume path | `/data` (`DATA_ROOT` and `DATA_DIR`) |
| Start command | `/usr/local/bin/start-pod.sh` |

The start command links `/data/models` into ComfyUI, launches ComfyUI on port 40000 and the generator web UI on port 40001, then `sleep infinity` so the container stays up. It does not download weights.
