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
 * kohya_ss install root (venv + train scripts).
 * Prefers KOHYA_DIR, then $HOME/kohya_ss, then /opt/kohya_ss if present.
 * Default when nothing is installed: $HOME/kohya_ss.
 */
export const KOHYA_DIR = resolveKohyaDir()

export const KOHYA_VENV_BIN = join(KOHYA_DIR, 'venv', 'bin')
export const KOHYA_ACCELERATE = join(KOHYA_VENV_BIN, 'accelerate')
export const KOHYA_PYTHON = join(KOHYA_VENV_BIN, 'python')

/** Env for spawned kohya / accelerate child processes. */
export function kohyaProcessEnv(): NodeJS.ProcessEnv {
  const pathValue = process.env.PATH ?? ''
  return {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PATH: `${KOHYA_VENV_BIN}:${pathValue}`,
  }
}

function homeDir(): string {
  return process.env.HOME ?? homedir()
}

function resolveKohyaDir(): string {
  if (process.env.KOHYA_DIR) {
    return resolve(process.env.KOHYA_DIR)
  }
  const homeCandidate = resolve(homeDir(), 'kohya_ss')
  const optCandidate = resolve('/opt/kohya_ss')
  if (isKohyaInstall(homeCandidate)) {
    return homeCandidate
  }
  if (isKohyaInstall(optCandidate)) {
    return optCandidate
  }
  return homeCandidate
}

function isKohyaInstall(root: string): boolean {
  return (
    existsSync(join(root, 'sdxl_train_network.py')) ||
    existsSync(join(root, 'train_network.py')) ||
    existsSync(join(root, 'venv', 'bin', 'accelerate'))
  )
}
