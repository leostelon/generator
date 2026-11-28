import 'server-only'

import { MODEL_FILE_EXTENSIONS } from '@generator/shared/constants'
import type { ModelSourceKind } from '@generator/shared/schema'
import { CIVITAI_TOKEN } from '@/config/Env'

export type ResolvedSource = {
  kind: ModelSourceKind
  downloadUrl: string
  filename: string
  displayName: string
  repoId: string | null
  approximateBytes: number | null
}

type ResolveSourceInput = {
  source: string | null
  url: string | null
  repoId: string | null
  filename: string | null
  destName: string | null
}

const WEIGHT_EXT_PATTERN = /\.(safetensors|ckpt|pt|pth|bin)(?:\?|#|$)/i

export async function resolveDownloadSource(
  input: ResolveSourceInput,
): Promise<ResolvedSource> {
  const raw = (input.url ?? input.source ?? '').trim()
  if (!raw) {
    throw new Error('Provide a source URL or paste string')
  }

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('Source must be a valid https URL')
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only https URLs are allowed')
  }

  const host = parsed.hostname.toLowerCase()

  if (host === 'huggingface.co' || host.endsWith('.huggingface.co')) {
    return resolveHuggingFace(parsed, input)
  }

  if (host === 'civitai.com' || host.endsWith('.civitai.com')) {
    return resolveCivitai(parsed, input)
  }

  return resolveDirectUrl(parsed, input)
}

function resolveHuggingFace(
  parsed: URL,
  input: ResolveSourceInput,
): ResolvedSource {
  const parts = parsed.pathname.split('/').filter(Boolean)
  const owner = parts[0]
  const repo = parts[1]
  if (!owner || !repo) {
    throw new Error('Could not parse Hugging Face owner/repo from URL')
  }

  const repoId = input.repoId ?? `${owner}/${repo}`
  const resolveIndex = parts.indexOf('resolve')
  let revision = 'main'
  let fileFromPath: string | null = null

  if (resolveIndex >= 0 && parts[resolveIndex + 1]) {
    revision = parts[resolveIndex + 1] ?? 'main'
    fileFromPath = parts.slice(resolveIndex + 2).join('/') || null
  } else if (parts[2] === 'blob' && parts[3]) {
    revision = parts[3]
    fileFromPath = parts.slice(4).join('/') || null
  }

  const filename =
    input.destName ??
    input.filename ??
    (fileFromPath ? pathBasename(fileFromPath) : null)

  if (!filename) {
    throw new Error(
      'Paste a Hugging Face resolve/blob file URL, or pass filename',
    )
  }

  assertWeightFilename(filename)

  const encodedPath = fileFromPath
    ? fileFromPath
        .split('/')
        .map((segment): string => encodeURIComponent(segment))
        .join('/')
    : encodeURIComponent(filename)

  const downloadUrl = `https://huggingface.co/${repoId}/resolve/${revision}/${encodedPath}`

  return {
    kind: 'huggingface',
    downloadUrl,
    filename,
    displayName: filename.replace(WEIGHT_EXT_PATTERN, ''),
    repoId,
    approximateBytes: null,
  }
}

async function resolveCivitai(
  parsed: URL,
  input: ResolveSourceInput,
): Promise<ResolvedSource> {
  const downloadMatch = parsed.pathname.match(
    /^\/api\/download\/models\/(\d+)/i,
  )
  if (downloadMatch) {
    const versionId = downloadMatch[1]
    const filename =
      input.destName ??
      input.filename ??
      `civitai-${versionId}.safetensors`
    assertWeightFilename(filename)
    return {
      kind: 'civitai',
      downloadUrl: parsed.toString(),
      filename,
      displayName: filename.replace(WEIGHT_EXT_PATTERN, ''),
      repoId: null,
      approximateBytes: null,
    }
  }

  const modelMatch = parsed.pathname.match(/^\/models\/(\d+)/i)
  if (!modelMatch?.[1]) {
    throw new Error('Unrecognized Civitai URL')
  }

  const modelId = modelMatch[1]
  const apiUrl = `https://civitai.com/api/v1/models/${modelId}`
  const response = await fetch(apiUrl, {
    headers: civitaiHeaders(),
  })
  if (!response.ok) {
    throw new Error(`Civitai API failed (${response.status})`)
  }

  const payload: unknown = await response.json()
  const version = pickLatestVersion(payload)
  if (!version) {
    throw new Error('Civitai model has no downloadable versions')
  }

  const file = pickPrimaryFile(version.files)
  if (!file) {
    throw new Error('Civitai version has no weight files')
  }

  const filename = input.destName ?? input.filename ?? file.name
  assertWeightFilename(filename)

  const displayName =
    typeof payload === 'object' &&
    payload &&
    'name' in payload &&
    typeof payload.name === 'string'
      ? payload.name
      : filename.replace(WEIGHT_EXT_PATTERN, '')

  return {
    kind: 'civitai',
    downloadUrl: `https://civitai.com/api/download/models/${version.id}`,
    filename,
    displayName,
    repoId: null,
    approximateBytes: file.sizeBytes,
  }
}

function resolveDirectUrl(
  parsed: URL,
  input: ResolveSourceInput,
): ResolvedSource {
  const pathName = decodeURIComponent(pathBasename(parsed.pathname))
  const filename = input.destName ?? input.filename ?? pathName
  assertWeightFilename(filename)
  return {
    kind: 'url',
    downloadUrl: parsed.toString(),
    filename,
    displayName: filename.replace(WEIGHT_EXT_PATTERN, ''),
    repoId: null,
    approximateBytes: null,
  }
}

function pickLatestVersion(payload: unknown): {
  id: number
  files: unknown
} | null {
  if (
    typeof payload !== 'object' ||
    !payload ||
    !('modelVersions' in payload) ||
    !Array.isArray(payload.modelVersions) ||
    payload.modelVersions.length === 0
  ) {
    return null
  }
  const first = payload.modelVersions[0]
  if (
    typeof first !== 'object' ||
    !first ||
    !('id' in first) ||
    typeof first.id !== 'number'
  ) {
    return null
  }
  return {
    id: first.id,
    files: 'files' in first ? first.files : [],
  }
}

function pickPrimaryFile(
  files: unknown,
): { name: string; sizeBytes: number | null } | null {
  if (!Array.isArray(files)) {
    return null
  }
  for (const file of files) {
    if (typeof file !== 'object' || !file || !('name' in file)) {
      continue
    }
    if (typeof file.name !== 'string') {
      continue
    }
    const lower = file.name.toLowerCase()
    const isWeight = MODEL_FILE_EXTENSIONS.some((ext): boolean =>
      lower.endsWith(ext),
    )
    if (!isWeight) {
      continue
    }
    const sizeBytes =
      'sizeKB' in file && typeof file.sizeKB === 'number'
        ? Math.round(file.sizeKB * 1024)
        : null
    return { name: file.name, sizeBytes }
  }
  return null
}

function civitaiHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (CIVITAI_TOKEN) {
    headers.Authorization = `Bearer ${CIVITAI_TOKEN}`
  }
  return headers
}

function pathBasename(path: string): string {
  const segments = path.split('/').filter(Boolean)
  return segments[segments.length - 1] ?? path
}

function assertWeightFilename(filename: string): void {
  const lower = filename.toLowerCase()
  const ok = MODEL_FILE_EXTENSIONS.some((ext): boolean => lower.endsWith(ext))
  if (!ok) {
    throw new Error(
      `Filename must end with ${MODEL_FILE_EXTENSIONS.join(', ')}`,
    )
  }
  if (
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    throw new Error('Filename must not contain path separators')
  }
}
