import 'server-only'

import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import {
  MAX_DOWNLOAD_CONCURRENCY,
} from '@generator/shared/constants'
import type {
  DownloadJob,
  DownloadRequest,
  ModelKind,
} from '@generator/shared/schema'
import { CIVITAI_TOKEN, HF_TOKEN } from '@/config/Env'
import { assertEnoughDiskSpace } from '@/helpers/DiskSpace'
import {
  ensureDataLayout,
  getDataPaths,
  joinUnder,
  kindDirectory,
} from '@/helpers/DataRoot'
import { registerInstalledFile } from '@/helpers/Models'
import {
  resolveDownloadSource,
  type ResolvedSource,
} from '@/helpers/Sources'

type JobListener = (job: DownloadJob) => void

type InternalJob = DownloadJob & {
  abort: AbortController
  kind: ModelKind
  resolved: ResolvedSource | null
  replaceModelId: string | null
  lastProgressEmitAt: number
}

const PROGRESS_EMIT_INTERVAL_MS = 250

class DownloadWorker {
  private readonly jobs = new Map<string, InternalJob>()
  private readonly listeners = new Map<string, Set<JobListener>>()
  private readonly queue: string[] = []
  private active = 0

  listJobs(): DownloadJob[] {
    return [...this.jobs.values()].map((job): DownloadJob => this.publicJob(job))
  }

  getJob(id: string): DownloadJob | null {
    const job = this.jobs.get(id)
    return job ? this.publicJob(job) : null
  }

  subscribe(id: string, listener: JobListener): () => void {
    const existing = this.listeners.get(id) ?? new Set<JobListener>()
    existing.add(listener)
    this.listeners.set(id, existing)
    const job = this.jobs.get(id)
    if (job) {
      listener(this.publicJob(job))
    }
    return (): void => {
      const set = this.listeners.get(id)
      if (!set) {
        return
      }
      set.delete(listener)
      if (set.size === 0) {
        this.listeners.delete(id)
      }
    }
  }

  async enqueue(request: DownloadRequest): Promise<DownloadJob> {
    await ensureDataLayout()
    const resolved = await resolveDownloadSource({
      source: request.source ?? null,
      url: request.url ?? null,
      repoId: request.repoId ?? null,
      filename: request.filename ?? null,
      destName: request.destName ?? null,
    })

    await assertEnoughDiskSpace(resolved.approximateBytes)

    const now = new Date().toISOString()
    const id = randomUUID()
    const job: InternalJob = {
      id,
      status: 'queued',
      kind: request.kind,
      destName: resolved.filename,
      sourceUrl: resolved.downloadUrl,
      bytesReceived: 0,
      bytesTotal: resolved.approximateBytes,
      speedBytesPerSec: null,
      error: null,
      modelId: null,
      createdAt: now,
      updatedAt: now,
      abort: new AbortController(),
      resolved,
      replaceModelId: request.replaceModelId ?? null,
      lastProgressEmitAt: 0,
    }

    this.jobs.set(id, job)
    this.queue.push(id)
    this.emit(job)
    this.pump()
    return this.publicJob(job)
  }

  async enqueueUpload({
    kind,
    destName,
    file,
    replaceModelId,
  }: {
    kind: ModelKind
    destName: string
    file: File
    replaceModelId: string | null
  }): Promise<DownloadJob> {
    await ensureDataLayout()
    await assertEnoughDiskSpace(file.size)

    const now = new Date().toISOString()
    const id = randomUUID()
    const job: InternalJob = {
      id,
      status: 'queued',
      kind,
      destName,
      sourceUrl: `upload://${destName}`,
      bytesReceived: 0,
      bytesTotal: file.size,
      speedBytesPerSec: null,
      error: null,
      modelId: null,
      createdAt: now,
      updatedAt: now,
      abort: new AbortController(),
      resolved: {
        kind: 'local_upload',
        downloadUrl: `upload://${destName}`,
        filename: destName,
        displayName: destName.replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, ''),
        repoId: null,
        approximateBytes: file.size,
      },
      replaceModelId,
      lastProgressEmitAt: 0,
    }

    this.jobs.set(id, job)
    // Run upload immediately without HTTP fetch
    void this.runUpload(job, file)
    return this.publicJob(job)
  }

  cancel(id: string): DownloadJob | null {
    const job = this.jobs.get(id)
    if (!job) {
      return null
    }
    switch (job.status) {
      case 'completed':
      case 'failed':
      case 'cancelled':
        return this.publicJob(job)
      case 'queued':
      case 'running':
        job.abort.abort()
        job.status = 'cancelled'
        job.updatedAt = new Date().toISOString()
        this.emit(job)
        void this.cleanupPartial(job.id)
        const queuedIndex = this.queue.indexOf(id)
        if (queuedIndex >= 0) {
          this.queue.splice(queuedIndex, 1)
        }
        return this.publicJob(job)
    }
  }

  private pump(): void {
    while (this.active < MAX_DOWNLOAD_CONCURRENCY && this.queue.length > 0) {
      const id = this.queue.shift()
      if (!id) {
        return
      }
      const job = this.jobs.get(id)
      if (!job || job.status !== 'queued') {
        continue
      }
      this.active += 1
      void this.run(job).finally((): void => {
        this.active -= 1
        this.pump()
      })
    }
  }

  private async run(job: InternalJob): Promise<void> {
    const resolved = job.resolved
    if (!resolved) {
      job.status = 'failed'
      job.error = 'Missing resolved source'
      job.updatedAt = new Date().toISOString()
      this.emit(job)
      return
    }

    job.status = 'running'
    job.updatedAt = new Date().toISOString()
    this.emit(job)

    const paths = getDataPaths()
    const partialPath = joinUnder(paths.cache, `${job.id}.partial`)
    await mkdir(paths.cache, { recursive: true })

    try {
      const headers = downloadHeaders(resolved)
      const response = await fetch(resolved.downloadUrl, {
        headers,
        signal: job.abort.signal,
        redirect: 'follow',
      })
      if (!response.ok || !response.body) {
        throw new Error(`Download failed (${response.status})`)
      }

      const contentLength = response.headers.get('content-length')
      if (contentLength) {
        job.bytesTotal = Number(contentLength)
        await assertEnoughDiskSpace(job.bytesTotal)
      }

      const nodeStream = Readable.fromWeb(
        response.body as import('node:stream/web').ReadableStream,
      )
      const startedAt = Date.now()
      let received = 0

      nodeStream.on('data', (chunk: Buffer | string): void => {
        const size =
          typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length
        received += size
        job.bytesReceived = received
        const elapsedSec = Math.max((Date.now() - startedAt) / 1000, 0.001)
        job.speedBytesPerSec = received / elapsedSec
        job.updatedAt = new Date().toISOString()
        this.emitProgress(job)
      })

      await pipeline(nodeStream, createWriteStream(partialPath))

      // Stream finished — trust received bytes. Exact Content-Length matches are
      // unreliable across HF/CDN redirects and would fail a completed download.
      if (received <= 0) {
        throw new Error('Download finished with 0 bytes')
      }
      if (
        job.bytesTotal &&
        job.bytesTotal > 0 &&
        received < job.bytesTotal * 0.5
      ) {
        throw new Error(
          `Download incomplete: got ${received} bytes, expected ~${job.bytesTotal}`,
        )
      }
      job.bytesReceived = received
      job.bytesTotal = received
      job.speedBytesPerSec = null
      this.emit(job)

      const destDir = kindDirectory(job.kind, paths)
      const destPath = joinUnder(destDir, resolved.filename)
      await rename(partialPath, destPath)

      const model = await registerInstalledFile({
        kind: job.kind,
        absolutePath: destPath,
        sourceUrl: resolved.downloadUrl,
        displayName: resolved.displayName,
        replaceModelId: job.replaceModelId,
      })

      job.status = 'completed'
      job.modelId = model.id
      job.updatedAt = new Date().toISOString()
      this.emit(job)
    } catch (error) {
      if (job.abort.signal.aborted) {
        job.status = 'cancelled'
        job.error = 'Cancelled'
      } else {
        job.status = 'failed'
        job.error = error instanceof Error ? error.message : 'Download failed'
      }
      job.updatedAt = new Date().toISOString()
      this.emit(job)
      await this.cleanupPartial(job.id)
    }
  }

  private async runUpload(job: InternalJob, file: File): Promise<void> {
    this.active += 1
    job.status = 'running'
    job.updatedAt = new Date().toISOString()
    this.emit(job)

    const paths = getDataPaths()
    const partialPath = joinUnder(paths.cache, `${job.id}.partial`)

    try {
      const buffer = Buffer.from(await file.arrayBuffer())
      await writeFile(partialPath, buffer)
      job.bytesReceived = buffer.length
      job.speedBytesPerSec = null

      const destDir = kindDirectory(job.kind, paths)
      const destPath = joinUnder(destDir, job.destName)
      await rename(partialPath, destPath)

      const model = await registerInstalledFile({
        kind: job.kind,
        absolutePath: destPath,
        sourceUrl: null,
        displayName: job.resolved?.displayName ?? job.destName,
        replaceModelId: job.replaceModelId,
      })

      job.status = 'completed'
      job.modelId = model.id
      job.updatedAt = new Date().toISOString()
      this.emit(job)
    } catch (error) {
      job.status = 'failed'
      job.error = error instanceof Error ? error.message : 'Upload failed'
      job.updatedAt = new Date().toISOString()
      this.emit(job)
      await this.cleanupPartial(job.id)
    } finally {
      this.active -= 1
      this.pump()
    }
  }

  private async cleanupPartial(jobId: string): Promise<void> {
    const paths = getDataPaths()
    const partialPath = joinUnder(paths.cache, `${jobId}.partial`)
    try {
      await rm(partialPath, { force: true })
    } catch {
      // ignore
    }
  }

  private emitProgress(job: InternalJob): void {
    const now = Date.now()
    if (now - job.lastProgressEmitAt < PROGRESS_EMIT_INTERVAL_MS) {
      return
    }
    job.lastProgressEmitAt = now
    this.emit(job)
  }

  private emit(job: InternalJob): void {
    const listeners = this.listeners.get(job.id)
    if (!listeners) {
      return
    }
    const publicJob = this.publicJob(job)
    for (const listener of listeners) {
      listener(publicJob)
    }
  }

  private publicJob(job: InternalJob): DownloadJob {
    return {
      id: job.id,
      status: job.status,
      kind: job.kind,
      destName: job.destName,
      sourceUrl: job.sourceUrl,
      bytesReceived: job.bytesReceived,
      bytesTotal: job.bytesTotal,
      speedBytesPerSec: job.speedBytesPerSec,
      error: job.error,
      modelId: job.modelId,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    }
  }
}

function downloadHeaders(resolved: ResolvedSource): HeadersInit {
  const headers: Record<string, string> = {
    'User-Agent': 'generator-web/0.1',
  }
  switch (resolved.kind) {
    case 'huggingface':
      if (HF_TOKEN) {
        headers.Authorization = `Bearer ${HF_TOKEN}`
      }
      break
    case 'civitai':
      if (CIVITAI_TOKEN) {
        headers.Authorization = `Bearer ${CIVITAI_TOKEN}`
      }
      break
    case 'url':
    case 'local_upload':
      break
  }
  return headers
}

const globalForWorker = globalThis as typeof globalThis & {
  __generatorDownloadWorker?: DownloadWorker
}

export function getDownloadWorker(): DownloadWorker {
  if (!globalForWorker.__generatorDownloadWorker) {
    globalForWorker.__generatorDownloadWorker = new DownloadWorker()
  }
  return globalForWorker.__generatorDownloadWorker
}
