import 'server-only'

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_ROOT } from '@/config/Env'
import type { ModelKind } from '@generator/shared/schema'
import { syncComfyModelPaths } from '@/helpers/ComfyPaths'

export type DataPaths = {
  root: string
  checkpoints: string
  loras: string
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
    checkpoints: joinUnder(models, 'checkpoints'),
    loras: joinUnder(models, 'loras'),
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
    mkdir(paths.checkpoints, { recursive: true }),
    mkdir(paths.loras, { recursive: true }),
    mkdir(paths.cache, { recursive: true }),
    mkdir(paths.meta, { recursive: true }),
    mkdir(paths.datasets, { recursive: true }),
    mkdir(paths.output, { recursive: true }),
  ])
  await syncComfyModelPaths()
  return paths
}

export function kindDirectory(kind: ModelKind, paths: DataPaths): string {
  switch (kind) {
    case 'checkpoint':
      return paths.checkpoints
    case 'lora':
      return paths.loras
  }
}
