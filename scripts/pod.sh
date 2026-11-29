#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

# Lium "Base" volume mounts at /mnt (s3fs). Persist script downloads there so a
# new GPU pod can reattach Base and skip re-cloning / re-pip.
BASE_VOLUME="${BASE_VOLUME:-/mnt/Base}"

FORCE_PIP="${FORCE_PIP:-0}"
WEB_REPO="${WEB_REPO:-https://github.com/leostelon/generator.git}"

usage() {
  cat <<EOF
Usage:
  \$0 <web_port> <comfy_port>     Bootstrap / start web + ComfyUI
  \$0 refresh web [web_port]      git pull, rebuild, restart web UI
  \$0 refresh comfy [comfy_port]  restart ComfyUI
  \$0 migrate                     Move existing \$HOME installs onto Base volume
  \$0 -h | --help

Persisted on Base volume (${BASE_VOLUME}) when available:
  ComfyUI, kohya_ss, generator, lora_oc, .generator-ports
  (data/models stay on local disk — not copied to Base)

Examples:
  \$0 40000 40001
  \$0 refresh web
  \$0 migrate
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

base_volume_ready() {
  mkdir -p "$BASE_VOLUME" 2>/dev/null || return 1
  touch "$BASE_VOLUME/.generator-write-test" 2>/dev/null || return 1
  rm -f "$BASE_VOLUME/.generator-write-test"
  return 0
}

# Resolve paths: prefer Base volume, keep $HOME/<name> as a symlink for habit.
init_paths() {
  if base_volume_ready; then
    ROOT="$BASE_VOLUME"
    echo "==> using Base volume: $BASE_VOLUME"
  else
    ROOT="$HOME"
    echo "==> Base volume not ready ($BASE_VOLUME); using $HOME"
  fi

  KOHYA_DIR="${KOHYA_DIR:-$ROOT/kohya_ss}"
  LORA_DIR="${LORA_DIR:-$ROOT/lora_oc}"
  WEB_DIR="${WEB_DIR:-$ROOT/generator}"
  # Models/datasets stay on the fast local disk, not s3fs Base.
  DATA_DIR="${DATA_DIR:-$HOME/data}"
  DATA_ROOT="${DATA_ROOT:-$DATA_DIR}"
  COMFYUI_DIR="${COMFYUI_DIR:-$ROOT/ComfyUI}"
  PORTS_FILE="${PORTS_FILE:-$ROOT/.generator-ports}"

  if [[ "$ROOT" == "$BASE_VOLUME" ]]; then
    link_home_alias "$KOHYA_DIR" "$HOME/kohya_ss"
    link_home_alias "$LORA_DIR" "$HOME/lora_oc"
    link_home_alias "$WEB_DIR" "$HOME/generator"
    link_home_alias "$COMFYUI_DIR" "$HOME/ComfyUI"
    if [[ -f "$PORTS_FILE" ]]; then
      ln -sfn "$PORTS_FILE" "$HOME/.generator-ports"
    fi
  fi
}

link_home_alias() {
  local target="$1"
  local link="$2"
  mkdir -p "$target"
  if [[ -L "$link" ]]; then
    ln -sfn "$target" "$link"
    return 0
  fi
  if [[ -e "$link" && "$link" != "$target" ]]; then
    # Real directory still on $HOME — leave it; migrate command moves it.
    return 0
  fi
  ln -sfn "$target" "$link"
}

save_ports() {
  local web_port="$1"
  local comfy_port="$2"
  mkdir -p "$(dirname "$PORTS_FILE")"
  cat >"$PORTS_FILE" <<EOF
WEB_PORT=$web_port
COMFY_PORT=$comfy_port
EOF
  if [[ "$ROOT" == "$BASE_VOLUME" ]]; then
    ln -sfn "$PORTS_FILE" "$HOME/.generator-ports"
  fi
}

load_ports() {
  if [[ -f "$PORTS_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$PORTS_FILE"
  elif [[ -f "$HOME/.generator-ports" ]]; then
    # shellcheck disable=SC1090
    source "$HOME/.generator-ports"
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
  stop_comfy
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

migrate_one() {
  local name="$1"
  local src="$HOME/$name"
  local dest="$BASE_VOLUME/$name"

  if [[ -L "$src" ]]; then
    local current
    current="$(readlink -f "$src" || true)"
    if [[ "$current" == "$(readlink -f "$dest" 2>/dev/null || true)" ]]; then
      echo "==> $name already on Base"
      return 0
    fi
  fi

  mkdir -p "$BASE_VOLUME"

  if [[ -d "$dest" && ! -e "$src" ]]; then
    echo "==> $name present on Base only — linking into \$HOME"
    ln -sfn "$dest" "$src"
    return 0
  fi

  if [[ ! -e "$src" ]]; then
    echo "==> $name missing on \$HOME — creating on Base"
    mkdir -p "$dest"
    ln -sfn "$dest" "$src"
    return 0
  fi

  if [[ -L "$src" ]]; then
    echo "==> $name is already a symlink ($(readlink "$src"))"
    return 0
  fi

  echo "==> migrating $name -> $dest (s3fs; may take a while)"
  mkdir -p "$dest"
  if need_cmd rsync; then
    rsync -a --info=progress2 "$src"/ "$dest"/
  else
    cp -a "$src"/. "$dest"/
  fi
  local bak="$src.bak.$(date +%s)"
  mv "$src" "$bak"
  ln -sfn "$dest" "$src"
  echo "==> migrated $name (backup at $bak)"
}

cmd_migrate() {
  if ! base_volume_ready; then
    echo "ERROR: Base volume not writable at $BASE_VOLUME"
    exit 1
  fi
  echo "==> migrating script downloads onto $BASE_VOLUME (skipping data/)"
  stop_web
  stop_comfy
  for name in ComfyUI kohya_ss generator lora_oc; do
    migrate_one "$name"
  done
  if [[ -f "$HOME/.generator-ports" && ! -L "$HOME/.generator-ports" ]]; then
    cp -a "$HOME/.generator-ports" "$BASE_VOLUME/.generator-ports"
    ln -sfn "$BASE_VOLUME/.generator-ports" "$HOME/.generator-ports"
  elif [[ ! -f "$BASE_VOLUME/.generator-ports" ]]; then
    : >"$BASE_VOLUME/.generator-ports" || true
  fi
  if [[ -f "$HOME/script.sh" && ! -e "$BASE_VOLUME/script.sh" ]]; then
    cp -a "$HOME/script.sh" "$BASE_VOLUME/script.sh"
  fi
  echo "==> migrate done"
  du -sh "$BASE_VOLUME"/* 2>/dev/null || true
}

cmd_start() {
  local web_port="$1"
  local comfy_port="$2"
  require_port "$web_port" 'web_port'
  require_port "$comfy_port" 'comfy_port'
  init_paths
  save_ports "$web_port" "$comfy_port"

  echo "==> GPU check"
  if need_cmd nvidia-smi; then nvidia-smi; else echo "WARN: nvidia-smi not found"; fi

  if [[ "$(id -u)" -eq 0 ]]; then APT=(apt-get); else APT=(sudo apt-get); fi

  echo "==> apt packages"
  MISSING=()
  for p in sudo vim git python3 python3-venv python3-pip wget ca-certificates python3-tk libgl1 libglib2.0-0 curl rsync; do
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
  echo "    volume: $ROOT"
  echo "    kohya:  source $KOHYA_DIR/venv/bin/activate"
  echo "    data:   $DATA_DIR"
  echo "    lora:   $LORA_DIR"
  echo "    comfy:  :$comfy_port ($COMFYUI_DIR, log /tmp/comfyui.log)"
  echo "    web:    :$web_port"
  echo "    ports:  $PORTS_FILE"
}

cmd_refresh_web() {
  init_paths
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
  init_paths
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

  start_comfy "$comfy_port"
  echo "==> refreshed ComfyUI on :$comfy_port"
}

main() {
  if [[ $# -eq 0 || "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    usage
  fi

  case "$1" in
    migrate)
      cmd_migrate
      ;;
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
