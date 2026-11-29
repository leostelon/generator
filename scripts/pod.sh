#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

KOHYA_DIR="${KOHYA_DIR:-$HOME/kohya_ss}"
LORA_DIR="${LORA_DIR:-$HOME/lora_oc}"
FORCE_PIP="${FORCE_PIP:-0}"
DOWNLOAD_SDXL="${DOWNLOAD_SDXL:-0}"
WEB_DIR="${WEB_DIR:-$HOME/generator}"
WEB_REPO="${WEB_REPO:-https://github.com/leostelon/generator.git}"
DATA_DIR="${DATA_DIR:-$HOME/data}"
DATA_ROOT="${DATA_ROOT:-$DATA_DIR}"
COMFYUI_DIR="${COMFYUI_DIR:-$HOME/ComfyUI}"
PORTS_FILE="${PORTS_FILE:-$HOME/.generator-ports}"

usage() {
  cat <<EOF
Usage:
  $0 <web_port> <comfy_port>     Bootstrap / start web + ComfyUI
  $0 refresh web [web_port]      git pull, rebuild, restart web UI
  $0 refresh comfy [comfy_port]  restart ComfyUI
  $0 -h | --help

Ports from the last start are saved in $PORTS_FILE and reused when
omitted on refresh.

Examples:
  $0 40000 40001
  $0 refresh web
  $0 refresh web 40000
  $0 refresh comfy 40001
EOF
  exit 1
}

need_cmd() { command -v "$1" >/dev/null 2>&1; }

require_port() {
  local value="$1"
  local label="$2"
  if ! [[ "$value" =~ ^[0-9]+$ ]]; then
    echo "ERROR: $label must be an integer (got: ${value:-empty})"
    usage
  fi
}

save_ports() {
  local web_port="$1"
  local comfy_port="$2"
  cat >"$PORTS_FILE" <<EOF
WEB_PORT=$web_port
COMFY_PORT=$comfy_port
EOF
}

load_ports() {
  if [[ -f "$PORTS_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$PORTS_FILE"
  fi
}

stop_web() {
  pkill -f 'node apps/web/server.js' 2>/dev/null || true
  pkill -f 'next-server' 2>/dev/null || true
  pkill -f 'next dev' 2>/dev/null || true
  sleep 1
}

stop_comfy() {
  pkill -f '/ComfyUI/venv/bin/python main.py' 2>/dev/null || true
  pkill -f 'ComfyUI/venv/bin/python main.py' 2>/dev/null || true
  sleep 1
}

start_comfy() {
  local comfy_port="$1"
  if curl -sf "http://127.0.0.1:$comfy_port/" >/dev/null 2>&1; then
    echo "==> ComfyUI already responding on :$comfy_port"
    return 0
  fi
  echo "==> start ComfyUI on :$comfy_port"
  cd "$COMFYUI_DIR"
  nohup "$COMFYUI_DIR/venv/bin/python" main.py --listen 0.0.0.0 --port "$comfy_port" \
    >/tmp/comfyui.log 2>&1 &
  sleep 3
  if curl -sf "http://127.0.0.1:$comfy_port/" >/dev/null 2>&1; then
    echo "ComfyUI: http://0.0.0.0:$comfy_port (log /tmp/comfyui.log)"
  else
    echo "WARN: ComfyUI not responding on :$comfy_port — see /tmp/comfyui.log"
    tail -n 40 /tmp/comfyui.log || true
  fi
}

start_web() {
  local web_port="$1"
  if [[ ! -f "$WEB_DIR/package.json" ]]; then
    echo "WARN: no package.json under $WEB_DIR — skip web UI"
    return 0
  fi
  echo "==> npm install + build + start web on :$web_port"
  cd "$WEB_DIR"
  npm install
  export DATA_DIR DATA_ROOT COMFYUI_DIR KOHYA_DIR PORT="$web_port" HOSTNAME=0.0.0.0
  stop_web
  if npm run build --workspace @generator/web; then
    local standalone="$WEB_DIR/apps/web/.next/standalone"
    mkdir -p "$standalone/apps/web/.next" "$standalone/apps/web/public"
    cp -a "$WEB_DIR/apps/web/.next/static" "$standalone/apps/web/.next/static"
    if [[ -d "$WEB_DIR/apps/web/public" ]]; then
      cp -a "$WEB_DIR/apps/web/public/." "$standalone/apps/web/public/"
    fi
    cd "$standalone"
    nohup env PORT="$web_port" HOSTNAME=0.0.0.0 DATA_DIR="$DATA_DIR" DATA_ROOT="$DATA_ROOT" COMFYUI_DIR="$COMFYUI_DIR" KOHYA_DIR="$KOHYA_DIR" \
      node apps/web/server.js >/tmp/generator-web.log 2>&1 &
  else
    echo "WARN: build failed; starting next dev instead"
    cd "$WEB_DIR/apps/web"
    nohup env DATA_DIR="$DATA_DIR" DATA_ROOT="$DATA_ROOT" COMFYUI_DIR="$COMFYUI_DIR" KOHYA_DIR="$KOHYA_DIR" \
      npx next dev --hostname 0.0.0.0 --port "$web_port" >/tmp/generator-web.log 2>&1 &
  fi
  sleep 2
  if ! curl -sf "http://127.0.0.1:$web_port/" >/dev/null; then
    echo "WARN: web not responding on :$web_port — see /tmp/generator-web.log"
    tail -n 40 /tmp/generator-web.log || true
  else
    echo "web UI: http://0.0.0.0:$web_port (log /tmp/generator-web.log)"
  fi
}

link_comfy_models() {
  local comfy="$1"
  [[ -d "$comfy" ]] || return 0
  mkdir -p "$DATA_ROOT/models/checkpoints" "$DATA_ROOT/models/loras" \
    "$comfy/models"
  link_or_replace() {
    local target="$1" link="$2"
    if [[ -L "$link" ]]; then
      ln -sfn "$target" "$link"
      return 0
    fi
    if [[ -d "$link" ]]; then
      shopt -s nullglob dotglob
      for item in "$link"/*; do
        mv -n "$item" "$target/" 2>/dev/null || true
      done
      shopt -u nullglob dotglob
      rm -rf "$link"
    fi
    ln -sfn "$target" "$link"
  }
  link_or_replace "$DATA_ROOT/models/checkpoints" "$comfy/models/checkpoints"
  link_or_replace "$DATA_ROOT/models/loras" "$comfy/models/loras"
  {
    printf '%s\n' \
      '# BEGIN generator-managed' \
      'generator:' \
      '  is_default: true' \
      "  base_path: ${DATA_ROOT}" \
      '  checkpoints: models/checkpoints/' \
      '  loras: |' \
      '    models/loras/' \
      '    output/' \
      '# END generator-managed' \
      > "$comfy/extra_model_paths.yaml"
  }
  echo "==> linked Comfy models -> $DATA_ROOT/models/{checkpoints,loras} + output/"
}

cmd_start() {
  local web_port="$1"
  local comfy_port="$2"
  require_port "$web_port" 'web_port'
  require_port "$comfy_port" 'comfy_port'
  save_ports "$web_port" "$comfy_port"

  echo "==> GPU check"
  if need_cmd nvidia-smi; then nvidia-smi; else echo "WARN: nvidia-smi not found"; fi

  if [[ "$(id -u)" -eq 0 ]]; then APT=(apt-get); else APT=(sudo apt-get); fi

  echo "==> apt packages"
  MISSING=()
  for p in sudo vim git python3 python3-venv python3-pip wget ca-certificates python3-tk libgl1 libglib2.0-0 curl; do
    if ! dpkg -s "$p" >/dev/null 2>&1; then MISSING+=("$p"); fi
  done
  if ((${#MISSING[@]})); then
    "${APT[@]}" update
    "${APT[@]}" install -y "${MISSING[@]}"
  fi

  if ! need_cmd node || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' 2>/dev/null; then
    echo "==> install Node.js 24 + npm"
    curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
    "${APT[@]}" install -y nodejs
  fi

  if [[ ! -d "$KOHYA_DIR/.git" ]]; then
    echo "==> clone kohya_ss -> $KOHYA_DIR"
    git clone --recursive https://github.com/bmaltais/kohya_ss.git "$KOHYA_DIR"
  fi
  git -C "$KOHYA_DIR" submodule update --init --recursive

  if [[ ! -x "$KOHYA_DIR/venv/bin/python" ]] || [[ "$FORCE_PIP" == "1" ]]; then
    echo "==> kohya venv + pip deps"
    python3 -m venv "$KOHYA_DIR/venv"
    source "$KOHYA_DIR/venv/bin/activate"
    cd "$KOHYA_DIR"
    pip install -U pip
    if [[ -f requirements_linux.txt ]]; then
      sed -i \
        -e 's/^tensorboard==.*/tensorboard>=2.16,<2.17/' \
        -e 's/^tensorflow==.*/tensorflow==2.16.2/' \
        requirements_linux.txt
      pip install -r requirements_linux.txt
    else
      pip install -r requirements.txt
    fi
    deactivate || true
  else
    echo "==> kohya venv already present (set FORCE_PIP=1 to reinstall)"
  fi

  mkdir -p \
    "$LORA_DIR/models" \
    "$LORA_DIR/dataset/10_ocrena" \
    "$LORA_DIR/output"

  local sdxl="$LORA_DIR/models/sd_xl_base_1.0.safetensors"
  local sdxl_url="https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors"
  if [[ "$DOWNLOAD_SDXL" == "1" ]]; then
    if [[ -f "$sdxl" ]]; then
      local size
      size="$(stat -c%s "$sdxl" 2>/dev/null || stat -f%z "$sdxl")"
      if [[ "$size" -gt 6000000000 ]]; then
        echo "==> SDXL already present ($size bytes)"
      else
        echo "==> SDXL incomplete; re-downloading"
        wget -O "$sdxl" "$sdxl_url"
      fi
    else
      echo "==> downloading SDXL (~6.5GB)"
      wget -O "$sdxl" "$sdxl_url"
    fi
  else
    echo "==> skip SDXL (set DOWNLOAD_SDXL=1 to fetch into $sdxl)"
  fi

  mkdir -p "$DATA_DIR"/{models/checkpoints,models/loras,datasets,output,cache,meta}

  if [[ ! -d "$COMFYUI_DIR/.git" ]]; then
    echo "==> clone ComfyUI -> $COMFYUI_DIR"
    git clone https://github.com/comfyanonymous/ComfyUI.git "$COMFYUI_DIR"
  fi

  if [[ ! -x "$COMFYUI_DIR/venv/bin/python" ]] || [[ "$FORCE_PIP" == "1" ]]; then
    echo "==> ComfyUI venv + pip deps"
    python3 -m venv "$COMFYUI_DIR/venv"
    source "$COMFYUI_DIR/venv/bin/activate"
    cd "$COMFYUI_DIR"
    pip install -U pip
    pip install -r requirements.txt
    deactivate || true
  else
    echo "==> ComfyUI venv already present (set FORCE_PIP=1 to reinstall)"
  fi

  link_comfy_models "$COMFYUI_DIR"
  start_comfy "$comfy_port"

  if [[ ! -d "$WEB_DIR/.git" ]]; then
    echo "==> clone generator -> $WEB_DIR"
    if ! git clone "$WEB_REPO" "$WEB_DIR"; then
      echo "WARN: clone failed. Set WEB_REPO to a reachable URL, or scp/rsync the repo to $WEB_DIR"
    fi
  fi

  start_web "$web_port"

  echo "==> done"
  echo "    kohya:  source $KOHYA_DIR/venv/bin/activate"
  echo "    data:   $DATA_DIR"
  echo "    lora:   $LORA_DIR"
  echo "    comfy:  :$comfy_port ($COMFYUI_DIR, log /tmp/comfyui.log)"
  echo "    web:    :$web_port"
  echo "    ports:  $PORTS_FILE"
}

cmd_refresh_web() {
  load_ports
  local web_port="${1:-${WEB_PORT:-}}"
  require_port "$web_port" 'web_port'
  if [[ -n "${COMFY_PORT:-}" ]]; then
    save_ports "$web_port" "$COMFY_PORT"
  else
    echo "WEB_PORT=$web_port" >"$PORTS_FILE"
  fi

  if [[ ! -d "$WEB_DIR/.git" ]]; then
    echo "ERROR: $WEB_DIR is not a git checkout"
    exit 1
  fi

  echo "==> git pull -> $WEB_DIR"
  git -C "$WEB_DIR" pull --ff-only
  start_web "$web_port"
  echo "==> refreshed web on :$web_port"
}

cmd_refresh_comfy() {
  load_ports
  local comfy_port="${1:-${COMFY_PORT:-}}"
  require_port "$comfy_port" 'comfy_port'
  if [[ -n "${WEB_PORT:-}" ]]; then
    save_ports "$WEB_PORT" "$comfy_port"
  else
    echo "COMFY_PORT=$comfy_port" >"$PORTS_FILE"
  fi

  if [[ ! -x "$COMFYUI_DIR/venv/bin/python" ]]; then
    echo "ERROR: ComfyUI venv missing at $COMFYUI_DIR"
    exit 1
  fi

  stop_comfy
  start_comfy "$comfy_port"
  echo "==> refreshed ComfyUI on :$comfy_port"
}

main() {
  if [[ $# -eq 0 || "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    usage
  fi

  case "$1" in
    refresh)
      if [[ $# -lt 2 ]]; then
        usage
      fi
      case "$2" in
        web)
          cmd_refresh_web "${3:-}"
          ;;
        comfy)
          cmd_refresh_comfy "${3:-}"
          ;;
        *)
          echo "ERROR: unknown refresh target: $2"
          usage
          ;;
      esac
      ;;
    *)
      if [[ $# -lt 2 ]]; then
        usage
      fi
      cmd_start "$1" "$2"
      ;;
  esac
}

main "$@"
