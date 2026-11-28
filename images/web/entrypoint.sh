#!/usr/bin/env bash
set -euo pipefail

DATA_ROOT="${DATA_ROOT:-/data}"

mkdir -p \
  "${DATA_ROOT}/models/checkpoints" \
  "${DATA_ROOT}/models/loras" \
  "${DATA_ROOT}/datasets" \
  "${DATA_ROOT}/cache" \
  "${DATA_ROOT}/meta" \
  "${DATA_ROOT}/output"

exec "$@"
