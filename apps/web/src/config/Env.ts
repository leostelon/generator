import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const configDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(configDir, '../../../..')

/**
 * Models / datasets / output root.
 * Prefers DATA_ROOT, then DATA_DIR (bootstrap script), else <repo>/data.
 */
export const DATA_ROOT = resolve(
  process.env.DATA_ROOT ?? process.env.DATA_DIR ?? resolve(repoRoot, 'data'),
)

export const HF_TOKEN = process.env.HF_TOKEN ?? null
export const CIVITAI_TOKEN = process.env.CIVITAI_TOKEN ?? null

/**
 * Absolute path to a ComfyUI install. When set (or when ~/ComfyUI exists),
 * the app symlinks DATA_ROOT models into Comfy and writes extra_model_paths.yaml.
 */
export const COMFYUI_DIR = process.env.COMFYUI_DIR
  ? resolve(process.env.COMFYUI_DIR)
  : null

/**
 * kohya_ss install root (venv + sd-scripts).
 * Prefers KOHYA_DIR env, else $HOME/kohya_ss (script.sh / Lium pods).
 * Docker images should set KOHYA_DIR explicitly (e.g. /opt/kohya_ss).
 */
export const KOHYA_DIR = resolveKohyaDir()

export const KOHYA_VENV_BIN = join(KOHYA_DIR, 'venv', 'bin')
export const KOHYA_ACCELERATE = join(KOHYA_VENV_BIN, 'accelerate')
export const KOHYA_PYTHON = join(KOHYA_VENV_BIN, 'python')
/** Train scripts live under sd-scripts/ in current kohya_ss layouts. */
export const KOHYA_SD_SCRIPTS = join(KOHYA_DIR, 'sd-scripts')

/** Env for spawned kohya / accelerate child processes. */
export function kohyaProcessEnv(): NodeJS.ProcessEnv {
  const pathValue = process.env.PATH ?? ''
  return {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PATH: `${KOHYA_VENV_BIN}:${pathValue}`,
  }
}

/**
 * Resolve a kohya train script. Prefers sd-scripts/, falls back to KOHYA_DIR root.
 */
export function resolveKohyaTrainScript(scriptName: string): string {
  const nested = join(KOHYA_SD_SCRIPTS, scriptName)
  if (existsSync(nested)) {
    return nested
  }
  return join(KOHYA_DIR, scriptName)
}

function homeDir(): string {
  return process.env.HOME ?? homedir()
}

function resolveKohyaDir(): string {
  if (process.env.KOHYA_DIR) {
    return resolve(process.env.KOHYA_DIR)
  }
  return resolve(homeDir(), 'kohya_ss')
}
