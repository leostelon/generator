import 'server-only'

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA_ROOT } from '@/config/Env'
import type { ModelKind } from '@generator/shared/schema'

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

export function getDataPaths(): DataPaths {
  const root = DATA_ROOT
  const models = join(root, 'models')
  const meta = join(root, 'meta')
  return {
    root,
    checkpoints: join(models, 'checkpoints'),
    loras: join(models, 'loras'),
    cache: join(root, 'cache'),
    meta,
    datasets: join(root, 'datasets'),
    output: join(root, 'output'),
    modelsMetaFile: join(meta, 'models.json'),
    datasetsMetaFile: join(meta, 'datasets.json'),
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
