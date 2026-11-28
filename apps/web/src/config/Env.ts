import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const configDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(configDir, '../../../..')

export const DATA_ROOT = process.env.DATA_ROOT
  ? resolve(process.env.DATA_ROOT)
  : resolve(repoRoot, 'data')

export const HF_TOKEN = process.env.HF_TOKEN ?? null
export const CIVITAI_TOKEN = process.env.CIVITAI_TOKEN ?? null

/**
 * Absolute path to a ComfyUI install. When set (or when ~/ComfyUI exists),
 * the app symlinks DATA_ROOT models into Comfy and writes extra_model_paths.yaml.
 */
export const COMFYUI_DIR = process.env.COMFYUI_DIR
  ? resolve(process.env.COMFYUI_DIR)
  : null

/** kohya_ss install root (venv + sdxl_train_network.py). Default /opt/kohya_ss. */
export const KOHYA_DIR = process.env.KOHYA_DIR
  ? resolve(process.env.KOHYA_DIR)
  : resolve('/opt/kohya_ss')

export const KOHYA_VENV_BIN = join(KOHYA_DIR, 'venv', 'bin')

/** Env for spawned kohya / accelerate child processes. */
export function kohyaProcessEnv(): NodeJS.ProcessEnv {
  const pathValue = process.env.PATH ?? ''
  return {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PATH: `${KOHYA_VENV_BIN}:${pathValue}`,
  }
}
