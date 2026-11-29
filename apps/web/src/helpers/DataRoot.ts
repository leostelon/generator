import 'server-only'

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_ROOT } from '@/config/Env'
import {
  COMFY_MODEL_FOLDERS,
  modelFolderForKind,
  type ModelKind,
} from '@generator/shared/schema'
import { syncComfyModelPaths } from '@/helpers/ComfyPaths'

export type DataPaths = {
  root: string
  models: string
  cache: string
  meta: string
  datasets: string
  output: string
  modelsMetaFile: string
  datasetsMetaFile: string
}

/**
 * Join under a runtime data directory. Marks the root for Turbopack so
 * dynamic filesystem access does not trace the whole project.
 */
export function joinUnder(root: string, ...parts: string[]): string {
  return join(/* turbopackIgnore: true */ root, ...parts)
}

export function getDataPaths(): DataPaths {
  const root = DATA_ROOT
  const models = joinUnder(root, 'models')
  const meta = joinUnder(root, 'meta')
  return {
    root,
    models,
    cache: joinUnder(root, 'cache'),
    meta,
    datasets: joinUnder(root, 'datasets'),
    output: joinUnder(root, 'output'),
    modelsMetaFile: joinUnder(meta, 'models.json'),
    datasetsMetaFile: joinUnder(meta, 'datasets.json'),
  }
}

export async function ensureDataLayout(): Promise<DataPaths> {
  const paths = getDataPaths()
  await Promise.all([
    ...COMFY_MODEL_FOLDERS.map((folder): Promise<string | undefined> =>
      mkdir(joinUnder(paths.models, folder), { recursive: true }),
    ),
    mkdir(paths.cache, { recursive: true }),
    mkdir(paths.meta, { recursive: true }),
    mkdir(paths.datasets, { recursive: true }),
    mkdir(paths.output, { recursive: true }),
  ])
  try {
    await syncComfyModelPaths()
  } catch (error) {
    console.error('Comfy model path sync failed', error)
  }
  return paths
}

export function kindDirectory(kind: ModelKind, paths: DataPaths): string {
  const folder = modelFolderForKind(kind)
  return joinUnder(paths.models, folder)
}
