import 'server-only'

import { readFile, writeFile } from 'node:fs/promises'
import { ModelMetaSchema, type ModelMeta } from '@generator/shared/schema'
import { z } from 'zod'
import { ensureDataLayout, getDataPaths } from '@/helpers/DataRoot'

const ModelMetaStoreSchema = z.record(z.string(), ModelMetaSchema)

type ModelMetaStore = z.infer<typeof ModelMetaStoreSchema>

async function readStore(): Promise<ModelMetaStore> {
  await ensureDataLayout()
  const paths = getDataPaths()
  try {
    const raw = await readFile(paths.modelsMetaFile, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    return ModelMetaStoreSchema.parse(parsed)
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return {}
    }
    throw error
  }
}

async function writeStore(store: ModelMetaStore): Promise<void> {
  const paths = getDataPaths()
  const payload = `${JSON.stringify(store, null, 2)}\n`
  await writeFile(paths.modelsMetaFile, payload, 'utf8')
}

export async function listModelMeta(): Promise<ModelMeta[]> {
  const store = await readStore()
  return Object.values(store)
}

export async function getModelMeta(id: string): Promise<ModelMeta | null> {
  const store = await readStore()
  return store[id] ?? null
}

export async function upsertModelMeta(meta: ModelMeta): Promise<ModelMeta> {
  const store = await readStore()
  store[meta.id] = meta
  await writeStore(store)
  return meta
}

export async function deleteModelMeta(id: string): Promise<void> {
  const store = await readStore()
  delete store[id]
  await writeStore(store)
}

export async function findMetaByRelativePath(
  relativePath: string,
): Promise<ModelMeta | null> {
  const store = await readStore()
  for (const meta of Object.values(store)) {
    if (meta.relativePath === relativePath) {
      return meta
    }
  }
  return null
}
