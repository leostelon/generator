# Lium private-template image (build later, with network). Not a Lium paste
# Dockerfile: paste builds have no network, so they cannot clone, pip, or npm.
#
# Later:
#   docker build --platform linux/amd64 -t docker.io/leostelon/generator:lium .
#
# Template fields: docs/lium-template.md
#   image  docker.io/leostelon/generator
#   tag    lium
#   ports  22, 40000 (ComfyUI), 40001 (web)
#   volume /data  (DATA_ROOT / DATA_DIR — no model weights in this image)
#   start  /usr/local/bin/start-pod.sh

FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

ENV DEBIAN_FRONTEND=noninteractive \
    TZ=UTC \
    PYTHONUNBUFFERED=1 \
    GIT_TERMINAL_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    KOHYA_DIR=/opt/kohya_ss \
    COMFYUI_DIR=/opt/ComfyUI \
    WEB_DIR=/opt/generator \
    LORA_DIR=/root/lora_oc \
    DATA_DIR=/data \
    DATA_ROOT=/data \
    COMFY_PORT=40000 \
    WEB_PORT=40001 \
    PORT=40001 \
    HOSTNAME=0.0.0.0

# Same apt set as script.sh / scripts/pod.sh (basics + libgl for opencv).
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    sudo \
    vim \
    git \
    python3 \
    python3-venv \
    python3-pip \
    wget \
    ca-certificates \
    python3-tk \
    libgl1 \
    libglib2.0-0 \
    curl \
  && rm -rf /var/lib/apt/lists/*

# Node 24 + npm (nodesource setup_24.x, same as the pod bootstrap).
RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/*

# kohya_ss + venv. Build-time clone only; do not run this on the host.
RUN git clone --recursive https://github.com/bmaltais/kohya_ss.git "${KOHYA_DIR}" \
  && python3 -m venv "${KOHYA_DIR}/venv" \
  && . "${KOHYA_DIR}/venv/bin/activate" \
  && pip install -U pip \
  && if [ -f "${KOHYA_DIR}/requirements_linux.txt" ]; then \
       sed -i \
         -e 's/^tensorboard==.*/tensorboard>=2.16,<2.17/' \
         -e 's/^tensorflow==.*/tensorflow==2.16.2/' \
         "${KOHYA_DIR}/requirements_linux.txt" \
       && pip install -r "${KOHYA_DIR}/requirements_linux.txt"; \
     else \
       pip install -r "${KOHYA_DIR}/requirements.txt"; \
     fi

# ComfyUI + venv. Build-time clone only. Weights are not downloaded.
RUN git clone https://github.com/comfyanonymous/ComfyUI.git "${COMFYUI_DIR}" \
  && python3 -m venv "${COMFYUI_DIR}/venv" \
  && . "${COMFYUI_DIR}/venv/bin/activate" \
  && pip install -U pip \
  && pip install -r "${COMFYUI_DIR}/requirements.txt"

# Empty dirs only. Checkpoints and LoRAs belong on the /data volume.
RUN mkdir -p \
    "${LORA_DIR}/models" \
    "${LORA_DIR}/dataset/10_ocrena" \
    "${LORA_DIR}/output" \
    /data/models \
    /data/datasets \
    /data/output \
    /data/cache \
    /data/meta

WORKDIR /opt/generator

COPY package.json package-lock.json tsconfig.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/package.json packages/package.json
RUN npm ci

COPY packages ./packages
COPY apps/web ./apps/web
RUN npm run build --workspace @generator/web \
  && mkdir -p apps/web/.next/standalone/apps/web/.next \
               apps/web/.next/standalone/apps/web/public \
  && cp -a apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static \
  && if [ -d apps/web/public ]; then \
       cp -a apps/web/public/. apps/web/.next/standalone/apps/web/public/; \
     fi

COPY start-pod.sh /usr/local/bin/start-pod.sh
RUN chmod +x /usr/local/bin/start-pod.sh

EXPOSE 22 40000 40001
VOLUME ["/data"]

CMD ["/usr/local/bin/start-pod.sh"]
