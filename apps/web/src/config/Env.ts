import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const configDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(configDir, '../../../..')

export const DATA_ROOT = process.env.DATA_ROOT
  ? resolve(process.env.DATA_ROOT)
  : resolve(repoRoot, 'data')

export const HF_TOKEN = process.env.HF_TOKEN ?? null
export const CIVITAI_TOKEN = process.env.CIVITAI_TOKEN ?? null
