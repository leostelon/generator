# GPU bootstrap image: CUDA runtime + kohya_ss + dirs.
# SDXL downloads on first boot (smaller image). Set BAKE_SDXL=1 to embed at build.
#
# Hub tag: leostelon/lora-train-ui:sdxl
# Build needs network (clone + pip). Not for offline/Lium paste builds.

FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

ARG BAKE_SDXL=0

ENV DEBIAN_FRONTEND=noninteractive \
    TZ=UTC \
    KOHYA_DIR=/opt/kohya_ss \
    LORA_DIR=/root/lora_oc

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    sudo \
    vim \
    git \
    python3-venv \
    python3-pip \
    wget \
    ca-certificates \
    python3-tk \
    libgl1 \
    libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --recursive https://github.com/bmaltais/kohya_ss.git "${KOHYA_DIR}"

WORKDIR /opt/kohya_ss

RUN python3 -m venv "${KOHYA_DIR}/venv" \
  && . "${KOHYA_DIR}/venv/bin/activate" \
  && pip install -U pip \
  && sed -i \
    -e 's/^tensorboard==.*/tensorboard>=2.16,<2.17/' \
    -e 's/^tensorflow==.*/tensorflow==2.16.2/' \
    requirements_linux.txt \
  && pip install -r requirements_linux.txt

RUN mkdir -p \
  /root/lora_oc/models \
  /root/lora_oc/dataset/10_ocrena \
  /root/lora_oc/output

# Optional bake (off by default — prefer first-boot download).
RUN if [ "${BAKE_SDXL}" = "1" ]; then \
      wget -O /root/lora_oc/models/sd_xl_base_1.0.safetensors \
        "https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors"; \
    fi

COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["sleep", "infinity"]
