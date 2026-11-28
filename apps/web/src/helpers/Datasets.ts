import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, extname, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import type {
  Dataset,
  DatasetMeta,
  List,
  UpdateDatasetBody,
} from '@generator/shared/schema'
import { z } from 'zod'
import { assertEnoughDiskSpace } from '@/helpers/DiskSpace'
import {
  ensureDataLayout,
  getDataPaths,
  joinUnder,
} from '@/helpers/DataRoot'

const execFileAsync = promisify(execFile)

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.bmp',
  '.gif',
])

const DatasetMetaStoreSchema = z.record(
  z.string(),
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    notes: z.string().nullish(),
    repeats: z.number().int().min(1).max(1000),
    folderName: z.string().min(1),
    relativePath: z.string().min(1),
  }),
)

type DatasetMetaStore = z.infer<typeof DatasetMetaStoreSchema>

type UploadDatasetInput = {
  name: string
  repeats: number
  notes: string | null
  zip: File | null
  files: File[]
}

export async function listDatasets(): Promise<List<Dataset>> {
  const paths = await ensureDataLayout()
  const store = await readStore()
  const entries = await readdir(paths.datasets, { withFileTypes: true })
  const data: Dataset[] = []

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }
    const absolutePath = joinUnder(paths.datasets, entry.name)
    const relativePath = relative(paths.root, absolutePath)
    const existing = Object.values(store).find(
      (meta): boolean => meta.relativePath === relativePath,
    )
    const parsed = parseKohyaFolder(entry.name)
    const id = existing?.id ?? datasetIdForPath(relativePath)
    if (!existing) {
      await upsertMeta({
        id,
        name: parsed.name,
        notes: null,
        repeats: parsed.repeats,
        folderName: entry.name,
        relativePath,
      })
    }
    const meta = existing ?? (await getDatasetMeta(id))
    data.push(await toDataset(entry.name, meta!, parsed))
  }

  data.sort((a, b): number => a.name.localeCompare(b.name))
  return {
    limit: data.length || 1,
    offset: 0,
    data,
  }
}

export async function getDataset(id: string): Promise<Dataset | null> {
  const listed = await listDatasets()
  return listed.data.find((dataset): boolean => dataset.id === id) ?? null
}

export async function uploadDataset(
  input: UploadDatasetInput,
): Promise<Dataset> {
  await ensureDataLayout()
  const paths = getDataPaths()
  const safeName = sanitizeName(input.name)
  const folderName = `${input.repeats}_${safeName}`
  const destPath = joinUnder(paths.datasets, folderName)
  await assertInsideDatasets(destPath)
  await assertEnoughDiskSpace(estimateUploadBytes(input))

  const existing = await readdir(paths.datasets)
  if (existing.includes(folderName)) {
    throw new Error(`Dataset folder already exists: ${folderName}`)
  }

  await mkdir(destPath, { recursive: true })

  try {
    if (input.zip) {
      await unpackZip(input.zip, folderName)
    }

    for (const file of input.files) {
      await writeUploadFile(folderName, file)
    }

    const summary = await summarizeFolder(folderName)
    if (summary.imageCount === 0) {
      throw new Error('Upload contained no images')
    }

    const id = randomUUID()
    const relativePath = relative(paths.root, destPath)
    const meta: DatasetMeta = {
      id,
      name: safeName,
      notes: input.notes,
      repeats: input.repeats,
      folderName,
      relativePath,
    }
    await upsertMeta(meta)
    return await toDataset(folderName, meta, {
      repeats: input.repeats,
      name: safeName,
    })
  } catch (error) {
    await rm(destPath, { recursive: true, force: true })
    throw error
  }
}

export async function updateDataset(
  id: string,
  body: UpdateDatasetBody,
): Promise<Dataset> {
  const dataset = await getDataset(id)
  if (!dataset) {
    throw new Error('Dataset not found')
  }

  const paths = getDataPaths()
  const meta =
    (await getDatasetMeta(id)) ??
    ({
      id,
      name: dataset.name,
      notes: dataset.notes ?? null,
      repeats: dataset.repeats,
      folderName: basename(dataset.path),
      relativePath: relative(paths.root, dataset.path),
    } satisfies DatasetMeta)

  let nextMeta: DatasetMeta = {
    ...meta,
    name: body.name ? sanitizeName(body.name) : meta.name,
    notes: body.notes === undefined ? meta.notes : body.notes,
    repeats: body.repeats ?? meta.repeats,
  }

  const nextFolderName = `${nextMeta.repeats}_${nextMeta.name}`
  if (nextFolderName !== meta.folderName) {
    const destPath = joinUnder(paths.datasets, nextFolderName)
    await assertInsideDatasets(destPath)
    const current = resolve(
      /* turbopackIgnore: true */ paths.root,
      meta.relativePath,
    )
    await rename(current, destPath)
    nextMeta = {
      ...nextMeta,
      folderName: nextFolderName,
      relativePath: relative(paths.root, destPath),
    }
  }

  await upsertMeta(nextMeta)
  const updated = await getDataset(id)
  if (!updated) {
    throw new Error('Dataset missing after update')
  }
  return updated
}

export async function deleteDataset(id: string): Promise<void> {
  const dataset = await getDataset(id)
  if (!dataset) {
    throw new Error('Dataset not found')
  }
  await rm(dataset.path, { recursive: true, force: true })
  await deleteMeta(id)
}

async function unpackZip(zip: File, folderName: string): Promise<void> {
  const paths = getDataPaths()
  const stagingName = `dataset-zip-${randomUUID()}`
  const zipName = `dataset-zip-${randomUUID()}.zip`
  const staging = joinUnder(paths.cache, stagingName)
  const zipPath = joinUnder(paths.cache, zipName)
  await mkdir(staging, { recursive: true })
  try {
    const buffer = Buffer.from(await zip.arrayBuffer())
    await writeFile(zipPath, buffer)
    await execFileAsync('unzip', ['-q', '-o', zipPath, '-d', staging])
    await flattenImagesInto(stagingName, folderName)
  } finally {
    await rm(staging, { recursive: true, force: true })
    await rm(zipPath, { force: true })
  }
}

async function flattenImagesInto(
  stagingName: string,
  folderName: string,
): Promise<void> {
  const paths = getDataPaths()
  const sourceRoot = joinUnder(paths.cache, stagingName)
  const stack = [sourceRoot]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) {
      continue
    }
    const entries = await readdir(current, { withFileTypes: true })
    for (const entry of entries) {
      const absolute = joinUnder(current, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === '__MACOSX') {
          continue
        }
        stack.push(absolute)
        continue
      }
      const ext = extname(entry.name).toLowerCase()
      if (!IMAGE_EXTENSIONS.has(ext) && ext !== '.txt') {
        continue
      }
      const targetName = await uniqueName(folderName, basename(entry.name))
      await rename(absolute, joinUnder(paths.datasets, folderName, targetName))
    }
  }
}

async function writeUploadFile(
  folderName: string,
  file: File,
): Promise<void> {
  const paths = getDataPaths()
  const safe = basename(file.name)
  if (safe.includes('..') || safe.includes('/') || safe.includes('\\')) {
    throw new Error(`Unsafe filename: ${file.name}`)
  }
  const ext = extname(safe).toLowerCase()
  if (!IMAGE_EXTENSIONS.has(ext) && ext !== '.txt') {
    throw new Error(`Unsupported file type: ${safe}`)
  }
  const targetName = await uniqueName(folderName, safe)
  const buffer = Buffer.from(await file.arrayBuffer())
  await writeFile(joinUnder(paths.datasets, folderName, targetName), buffer)
}

async function summarizeFolder(folderName: string): Promise<{
  imageCount: number
  captionedImageCount: number
  size: number
  hasCaptions: boolean
  mtime: Date
}> {
  const paths = getDataPaths()
  const absolutePath = joinUnder(paths.datasets, folderName)
  const entries = await readdir(absolutePath)
  const captions = new Set(
    entries
      .filter((entry): boolean => extname(entry).toLowerCase() === '.txt')
      .map((entry): string => entry.slice(0, entry.length - 4)),
  )
  let imageCount = 0
  let captionedImageCount = 0
  let size = 0
  let mtime = new Date(0)

  for (const entry of entries) {
    const absolute = joinUnder(absolutePath, entry)
    const fileStat = await stat(absolute)
    if (!fileStat.isFile()) {
      continue
    }
    size += fileStat.size
    if (fileStat.mtime > mtime) {
      mtime = fileStat.mtime
    }
    const ext = extname(entry).toLowerCase()
    if (IMAGE_EXTENSIONS.has(ext)) {
      imageCount += 1
      const stem = entry.slice(0, entry.length - ext.length)
      if (captions.has(stem)) {
        captionedImageCount += 1
      }
    }
  }

  return {
    imageCount,
    captionedImageCount,
    size,
    hasCaptions: captionedImageCount > 0,
    mtime,
  }
}

async function toDataset(
  folderNameOrAbsolute: string,
  meta: DatasetMeta,
  parsed: { repeats: number; name: string },
): Promise<Dataset> {
  const paths = getDataPaths()
  const absolutePath = folderNameOrAbsolute.startsWith(paths.datasets)
    ? folderNameOrAbsolute
    : joinUnder(paths.datasets, folderNameOrAbsolute)
  const folderName = basename(absolutePath)
  const summary = await summarizeFolder(folderName)
  return {
    id: meta.id,
    name: meta.name || parsed.name,
    path: absolutePath,
    imageCount: summary.imageCount,
    captionedImageCount: summary.captionedImageCount,
    size: summary.size,
    mtime: summary.mtime.toISOString(),
    notes: meta.notes ?? null,
    repeats: meta.repeats || parsed.repeats,
    hasCaptions: summary.hasCaptions,
  }
}

async function readStore(): Promise<DatasetMetaStore> {
  await ensureDataLayout()
  const paths = getDataPaths()
  try {
    const raw = await readFile(paths.datasetsMetaFile, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    return DatasetMetaStoreSchema.parse(parsed)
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

async function writeStore(store: DatasetMetaStore): Promise<void> {
  const paths = getDataPaths()
  await writeFile(paths.datasetsMetaFile, `${JSON.stringify(store, null, 2)}\n`)
}

async function upsertMeta(meta: DatasetMeta): Promise<void> {
  const store = await readStore()
  store[meta.id] = meta
  await writeStore(store)
}

async function getDatasetMeta(id: string): Promise<DatasetMeta | null> {
  const store = await readStore()
  return store[id] ?? null
}

async function deleteMeta(id: string): Promise<void> {
  const store = await readStore()
  delete store[id]
  await writeStore(store)
}

async function assertInsideDatasets(absolutePath: string): Promise<void> {
  const paths = getDataPaths()
  const resolved = resolve(absolutePath)
  const root = resolve(paths.datasets)
  if (!resolved.startsWith(`${root}/`) && resolved !== root) {
    throw new Error('Path escapes datasets directory')
  }
}

function parseKohyaFolder(folderName: string): {
  repeats: number
  name: string
} {
  const match = folderName.match(/^(\d+)_(.+)$/)
  if (!match?.[1] || !match[2]) {
    return { repeats: 1, name: folderName }
  }
  return {
    repeats: Number(match[1]),
    name: match[2],
  }
}

function sanitizeName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!cleaned) {
    throw new Error('Dataset name is empty after sanitizing')
  }
  return cleaned
}

function datasetIdForPath(relativePath: string): string {
  return createHash('sha256').update(relativePath).digest('hex').slice(0, 16)
}

async function uniqueName(
  folderName: string,
  filename: string,
): Promise<string> {
  const paths = getDataPaths()
  const ext = extname(filename)
  const stem = filename.slice(0, filename.length - ext.length)
  let candidate = filename
  let index = 1
  while (true) {
    try {
      await stat(joinUnder(paths.datasets, folderName, candidate))
      candidate = `${stem}_${index}${ext}`
      index += 1
    } catch {
      return candidate
    }
  }
}

function estimateUploadBytes(input: UploadDatasetInput): number {
  let total = input.zip?.size ?? 0
  for (const file of input.files) {
    total += file.size
  }
  return total
}
