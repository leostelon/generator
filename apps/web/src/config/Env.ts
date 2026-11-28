import { dirname, resolve } from 'node:path'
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
