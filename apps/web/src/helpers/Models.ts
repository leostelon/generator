import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, relative, resolve } from 'node:path'
import { MODEL_FILE_EXTENSIONS } from '@generator/shared/constants'
import {
  COMFY_MODEL_FOLDERS,
  modelFolderForKind,
  type List,
  type Model,
  type ModelKind,
  type ModelMeta,
  type UpdateModelBody,
} from '@generator/shared/schema'
import {
  deleteModelMeta,
  findMetaByRelativePath,
  getModelMeta,
  upsertModelMeta,
} from '@/helpers/ModelMeta'
import {
  ensureDataLayout,
  getDataPaths,
  joinUnder,
  kindDirectory,
  type DataPaths,
} from '@/helpers/DataRoot'

export async function listModels(): Promise<List<Model>> {
  const paths = await ensureDataLayout()
  const scanned = await Promise.all(
    COMFY_MODEL_FOLDERS.map((folder): Promise<Model[]> =>
      scanKind(folder, paths),
    ),
  )
  const data = scanned.flat().sort((a, b): number => a.name.localeCompare(b.name))
  return {
    limit: data.length || 1,
    offset: 0,
    data,
  }
}

export async function getModel(id: string): Promise<Model | null> {
  const listed = await listModels()
  return listed.data.find((model): boolean => model.id === id) ?? null
}

export async function updateModel(
  id: string,
  body: UpdateModelBody,
): Promise<Model> {
  const model = await getModel(id)
  if (!model) {
    throw new Error('Model not found')
  }

  const paths = getDataPaths()
  const meta = (await getModelMeta(id)) ?? metaFromModel(model)
  let nextMeta: ModelMeta = {
    ...meta,
    displayName: body.displayName ?? meta.displayName ?? model.displayName,
    kind: body.kind ?? meta.kind ?? model.kind,
    notes: body.notes === undefined ? meta.notes : body.notes,
    trigger: body.trigger === undefined ? meta.trigger : body.trigger,
    tags: body.tags === undefined ? meta.tags : body.tags,
  }

  if (body.kind && modelFolderForKind(body.kind) !== modelFolderForKind(model.kind)) {
    const destDir = kindDirectory(body.kind, paths)
    const destPath = joinUnder(destDir, basename(model.path))
    await assertInsideModels(destPath, paths)
    await rename(model.path, destPath)
    nextMeta = {
      ...nextMeta,
      filename: basename(destPath),
      relativePath: relative(paths.root, destPath),
      kind: modelFolderForKind(body.kind),
    }
  }

  if (body.renameTo) {
    assertSafeFilename(body.renameTo)
    const currentPath = resolve(
      /* turbopackIgnore: true */ paths.root,
      nextMeta.relativePath,
    )
    const destPath = joinUnder(dirnameOf(currentPath), body.renameTo)
    await assertInsideModels(destPath, paths)
    if (destPath !== currentPath) {
      await rename(currentPath, destPath)
      nextMeta = {
        ...nextMeta,
        filename: body.renameTo,
        relativePath: relative(paths.root, destPath),
        displayName: body.displayName ?? stripExt(body.renameTo),
      }
    }
  }

  await upsertModelMeta(nextMeta)
  const updated = await getModel(id)
  if (!updated) {
    throw new Error('Model missing after update')
  }
  return updated
}

export async function deleteModel(id: string): Promise<void> {
  const model = await getModel(id)
  if (!model) {
    throw new Error('Model not found')
  }
  await rm(model.path, { force: true })
  await deleteModelMeta(id)
}

export async function registerInstalledFile({
  kind,
  absolutePath,
  sourceUrl,
  displayName,
  replaceModelId,
}: {
  kind: ModelKind
  absolutePath: string
  sourceUrl: string | null
  displayName: string
  replaceModelId: string | null
}): Promise<Model> {
  const paths = getDataPaths()
  await assertInsideModels(absolutePath, paths)
  const fileStat = await stat(absolutePath)
  const relativePath = relative(paths.root, absolutePath)
  const id =
    replaceModelId ??
    (await findMetaByRelativePath(relativePath))?.id ??
    modelIdForPath(relativePath)

  const folder = modelFolderForKind(kind)
  const meta: ModelMeta = {
    id,
    displayName,
    kind: folder,
    notes: null,
    trigger: null,
    tags: null,
    sourceUrl,
    filename: basename(absolutePath),
    relativePath,
  }
  await upsertModelMeta(meta)

  return {
    id,
    kind: folder,
    name: meta.filename,
    displayName,
    path: absolutePath,
    size: fileStat.size,
    mtime: fileStat.mtime.toISOString(),
    sourceUrl,
    notes: null,
    trigger: null,
    tags: null,
  }
}

export function modelIdForPath(relativePath: string): string {
  const digest = createHash('sha256').update(relativePath).digest('hex')
  return digest.slice(0, 16)
}

export function newModelId(): string {
  return randomUUID()
}

async function scanKind(
  kind: ModelKind,
  paths: DataPaths,
): Promise<Model[]> {
  const folder = modelFolderForKind(kind)
  const dir = kindDirectory(kind, paths)
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch {
    return []
  }

  const models: Model[] = []
  for (const entry of entries) {
    const lower = entry.toLowerCase()
    const isWeight = MODEL_FILE_EXTENSIONS.some((ext): boolean =>
      lower.endsWith(ext),
    )
    if (!isWeight) {
      continue
    }
    const absolutePath = joinUnder(dir, entry)
    const fileStat = await stat(absolutePath)
    if (!fileStat.isFile()) {
      continue
    }
    const relativePath = relative(paths.root, absolutePath)
    const existing = await findMetaByRelativePath(relativePath)
    const id = existing?.id ?? modelIdForPath(relativePath)
    if (!existing) {
      await upsertModelMeta({
        id,
        displayName: stripExt(entry),
        kind: folder,
        notes: null,
        trigger: null,
        tags: null,
        sourceUrl: null,
        filename: entry,
        relativePath,
      })
    }
    const meta = existing ?? (await getModelMeta(id))
    const resolvedKind = meta?.kind
      ? modelFolderForKind(meta.kind)
      : folder
    models.push({
      id,
      kind: resolvedKind,
      name: entry,
      displayName: meta?.displayName ?? stripExt(entry),
      path: absolutePath,
      size: fileStat.size,
      mtime: fileStat.mtime.toISOString(),
      sourceUrl: meta?.sourceUrl ?? null,
      notes: meta?.notes ?? null,
      trigger: meta?.trigger ?? null,
      tags: meta?.tags ?? null,
    })
  }
  return models
}

function metaFromModel(model: Model): ModelMeta {
  const paths = getDataPaths()
  return {
    id: model.id,
    displayName: model.displayName,
    kind: model.kind,
    notes: model.notes ?? null,
    trigger: model.trigger ?? null,
    tags: model.tags ?? null,
    sourceUrl: model.sourceUrl ?? null,
    filename: model.name,
    relativePath: relative(paths.root, model.path),
  }
}

async function assertInsideModels(
  absolutePath: string,
  paths: DataPaths,
): Promise<void> {
  const resolved = resolve(absolutePath)
  const modelsRoot = resolve(paths.root, 'models')
  if (!resolved.startsWith(`${modelsRoot}/`) && resolved !== modelsRoot) {
    throw new Error('Path escapes models directory')
  }
}

function assertSafeFilename(filename: string): void {
  if (
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    throw new Error('Unsafe filename')
  }
  const lower = filename.toLowerCase()
  const ok = MODEL_FILE_EXTENSIONS.some((ext): boolean => lower.endsWith(ext))
  if (!ok) {
    throw new Error('Rename must keep a weight file extension')
  }
}

function stripExt(name: string): string {
  return name.replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '')
}

function dirnameOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index >= 0 ? path.slice(0, index) : path
}
