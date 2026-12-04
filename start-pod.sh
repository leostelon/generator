#!/usr/bin/env bash
# Lium start: ComfyUI on 40000, generator web on 40001, then stay up.
# DATA_ROOT is the volume at /data. This script does not download weights.
set -euo pipefail

KOHYA_DIR="${KOHYA_DIR:-/opt/kohya_ss}"
COMFYUI_DIR="${COMFYUI_DIR:-/opt/ComfyUI}"
WEB_DIR="${WEB_DIR:-/opt/generator}"
LORA_DIR="${LORA_DIR:-/root/lora_oc}"
DATA_DIR="${DATA_DIR:-/data}"
DATA_ROOT="${DATA_ROOT:-$DATA_DIR}"
COMFY_PORT="${COMFY_PORT:-40000}"
WEB_PORT="${WEB_PORT:-40001}"

# Keep in sync with COMFY_MODEL_FOLDERS in packages/schema/Model.ts.
COMFY_FOLDERS=(
  checkpoints
  loras
  vae
  text_encoders
  diffusion_models
  clip_vision
  style_models
  embeddings
  diffusers
  vae_approx
  controlnet
  gligen
  upscale_models
  latent_upscale_models
  datasets
  hypernetworks
  photomaker
  classifiers
  model_patches
  audio_encoders
  background_removal
  frame_interpolation
  geometry_estimation
  optical_flow
)

export DATA_DIR DATA_ROOT COMFYUI_DIR KOHYA_DIR
export PORT="${WEB_PORT}"
export HOSTNAME=0.0.0.0

mkdir -p \
  "${LORA_DIR}/models" \
  "${LORA_DIR}/dataset/10_ocrena" \
  "${LORA_DIR}/output" \
  "${DATA_ROOT}/datasets" \
  "${DATA_ROOT}/output" \
  "${DATA_ROOT}/cache" \
  "${DATA_ROOT}/meta"

link_or_replace() {
  local target="$1"
  local link="$2"
  mkdir -p "${target}"
  if [[ -L "${link}" ]]; then
    ln -sfn "${target}" "${link}"
    return 0
  fi
  if [[ -d "${link}" ]]; then
    shopt -s nullglob dotglob
    local item
    for item in "${link}"/*; do
      mv -n "${item}" "${target}/" 2>/dev/null || true
    done
    shopt -u nullglob dotglob
    rm -rf "${link}"
  fi
  ln -sfn "${target}" "${link}"
}

link_comfy_models() {
  local comfy="$1"
  [[ -d "${comfy}" ]] || return 0
  mkdir -p "${comfy}/models"
  local folder
  for folder in "${COMFY_FOLDERS[@]}"; do
    mkdir -p "${DATA_ROOT}/models/${folder}"
    link_or_replace "${DATA_ROOT}/models/${folder}" "${comfy}/models/${folder}"
  done
  {
    echo '# BEGIN generator-managed'
    echo 'generator:'
    echo '  is_default: true'
    echo "  base_path: ${DATA_ROOT}"
    for folder in "${COMFY_FOLDERS[@]}"; do
      if [[ "${folder}" == "loras" ]]; then
        echo '  loras: |'
        echo '    models/loras/'
        echo '    output/'
      else
        echo "  ${folder}: models/${folder}/"
      fi
    done
    echo '# END generator-managed'
  } > "${comfy}/extra_model_paths.yaml"
  echo "==> linked Comfy models -> ${DATA_ROOT}/models + output/"
}

link_comfy_models "${COMFYUI_DIR}"

if [[ -x "${COMFYUI_DIR}/venv/bin/python" ]]; then
  echo "==> start ComfyUI on :${COMFY_PORT}"
  cd "${COMFYUI_DIR}"
  nohup "${COMFYUI_DIR}/venv/bin/python" main.py --listen 0.0.0.0 --port "${COMFY_PORT}" \
    >/tmp/comfyui.log 2>&1 &
else
  echo "WARN: ComfyUI venv missing at ${COMFYUI_DIR}"
fi

standalone="${WEB_DIR}/apps/web/.next/standalone"
if [[ -f "${standalone}/apps/web/server.js" ]]; then
  echo "==> start web on :${WEB_PORT}"
  cd "${standalone}"
  nohup env \
    PORT="${WEB_PORT}" \
    HOSTNAME=0.0.0.0 \
    DATA_DIR="${DATA_DIR}" \
    DATA_ROOT="${DATA_ROOT}" \
    COMFYUI_DIR="${COMFYUI_DIR}" \
    KOHYA_DIR="${KOHYA_DIR}" \
    node apps/web/server.js >/tmp/generator-web.log 2>&1 &
else
  echo "WARN: web standalone missing at ${standalone}/apps/web/server.js"
fi

sleep 2
if curl -sf "http://127.0.0.1:${COMFY_PORT}/" >/dev/null 2>&1; then
  echo "ComfyUI: http://0.0.0.0:${COMFY_PORT} (log /tmp/comfyui.log)"
else
  echo "WARN: ComfyUI not responding on :${COMFY_PORT} — see /tmp/comfyui.log"
fi
if curl -sf "http://127.0.0.1:${WEB_PORT}/" >/dev/null 2>&1; then
  echo "web UI: http://0.0.0.0:${WEB_PORT} (log /tmp/generator-web.log)"
else
  echo "WARN: web not responding on :${WEB_PORT} — see /tmp/generator-web.log"
fi
echo "    data: ${DATA_ROOT}"
echo "    kohya: source ${KOHYA_DIR}/venv/bin/activate"

exec sleep infinity
