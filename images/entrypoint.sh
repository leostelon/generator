#!/usr/bin/env bash
# First-boot SDXL fetch (keeps the image smaller than baking ~6.5GB).
set -euo pipefail

LORA_DIR="${LORA_DIR:-/root/lora_oc}"
SDXL="${LORA_DIR}/models/sd_xl_base_1.0.safetensors"
SDXL_URL="https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors"

mkdir -p "${LORA_DIR}/models" "${LORA_DIR}/dataset/10_ocrena" "${LORA_DIR}/output"

download_sdxl() {
  echo "==> downloading SDXL base (~6.5GB) -> ${SDXL}"
  wget -O "${SDXL}" "${SDXL_URL}"
}

if [[ -f "${SDXL}" ]]; then
  SIZE="$(stat -c%s "${SDXL}" 2>/dev/null || stat -f%z "${SDXL}")"
  # SDXL base is ~6.9GB; treat <6GB as incomplete
  if [[ "${SIZE}" -gt 6000000000 ]]; then
    echo "==> SDXL already present (${SIZE} bytes): ${SDXL}"
  else
    echo "==> SDXL incomplete (${SIZE} bytes); re-downloading"
    download_sdxl
  fi
else
  download_sdxl
fi

exec "$@"
