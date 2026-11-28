import 'server-only'

import { spawn, type ChildProcess } from 'node:child_process'
import {
  access,
  copyFile,
  link,
  mkdir,
  readdir,
  rm,
  symlink,
} from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import {
  DEFAULT_LEARNING_RATE,
  DEFAULT_NETWORK_ALPHA,
  DEFAULT_NETWORK_DIM,
  DEFAULT_TRAIN_BATCH_SIZE,
  DEFAULT_TRAIN_EPOCHS,
  DEFAULT_TRAIN_RESOLUTION,
  SDXL_RESOLUTION_THRESHOLD,
  TRAIN_LOG_TAIL_MAX,
} from '@generator/shared/constants'
import {
  isCheckpointKind,
  type StartTrainBody,
  type TrainJob,
  type TrainLogEvent,
  type TrainStatus,
} from '@generator/shared/schema'
import {
  KOHYA_ACCELERATE,
  KOHYA_DIR,
  kohyaProcessEnv,
  resolveKohyaTrainScript,
} from '@/config/Env'
import { getDataset } from '@/helpers/Datasets'
import { syncComfyModelPaths } from '@/helpers/ComfyPaths'
import {
  ensureDataLayout,
  getDataPaths,
  joinUnder,
  kindDirectory,
} from '@/helpers/DataRoot'
import { getModel, registerInstalledFile } from '@/helpers/Models'

type TrainBase = 'sdxl' | 'sd15'

type JobListener = (event: TrainLogEvent) => void

type InternalJob = TrainJob & {
  child: ChildProcess | null
  stageDir: string
}

class TrainWorker {
  private current: InternalJob | null = null
  private readonly listeners = new Map<string, Set<JobListener>>()

  getJob(): TrainJob | null {
    return this.current ? this.publicJob(this.current) : null
  }

  getJobById(id: string): TrainJob | null {
    if (!this.current || this.current.id !== id) {
      return null
    }
    return this.publicJob(this.current)
  }

  subscribe(id: string, listener: JobListener): () => void {
    const existing = this.listeners.get(id) ?? new Set<JobListener>()
    existing.add(listener)
    this.listeners.set(id, existing)
    if (this.current && this.current.id === id) {
      listener({
        type: 'status',
        line: null,
        job: this.publicJob(this.current),
      })
      for (const line of this.current.logTail) {
        listener({
          type: 'log',
          line,
          job: this.publicJob(this.current),
        })
      }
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

  async start(body: StartTrainBody): Promise<TrainJob> {
    if (this.current && isActive(this.current.status)) {
      throw new Error('A training job is already running')
    }

    const paths = await ensureDataLayout()
    const model = await getModel(body.checkpointId)
    if (!model) {
      throw new Error('Checkpoint not found')
    }
    if (!isCheckpointKind(model.kind)) {
      throw new Error('Selected model must be a checkpoint')
    }

    const dataset = await getDataset(body.datasetId)
    if (!dataset) {
      throw new Error('Dataset not found')
    }
    if (dataset.imageCount <= 0) {
      throw new Error('Dataset has no images')
    }

    const trainBatchSize = body.trainBatchSize ?? DEFAULT_TRAIN_BATCH_SIZE
    const maxTrainEpochs = body.maxTrainEpochs ?? DEFAULT_TRAIN_EPOCHS
    const networkDim = body.networkDim ?? DEFAULT_NETWORK_DIM
    const networkAlpha = body.networkAlpha ?? DEFAULT_NETWORK_ALPHA
    const learningRate = body.learningRate ?? DEFAULT_LEARNING_RATE
    const resolution = body.resolution ?? DEFAULT_TRAIN_RESOLUTION
    const base = inferTrainBase({
      checkpointPath: model.path,
      displayName: model.displayName,
      resolution,
    })
    const scriptName =
      base === 'sdxl' ? 'sdxl_train_network.py' : 'train_network.py'
    const scriptPath = resolveKohyaTrainScript(scriptName)
    const accelerateBin = KOHYA_ACCELERATE
    // networks.lora resolves relative to the script dir (sd-scripts/ or root)
    const trainCwd = dirname(scriptPath)

    await assertReadable(accelerateBin, 'accelerate binary')
    await assertReadable(scriptPath, scriptName)

    const id = randomUUID()
    const now = new Date().toISOString()
    const stageDir = joinUnder(paths.cache, 'train', id)
    await mkdir(stageDir, { recursive: true })
    const folderName = basename(dataset.path)
    const stageLink = joinUnder(stageDir, folderName)
    await symlink(dataset.path, stageLink)

    const job: InternalJob = {
      id,
      status: 'starting',
      checkpointId: model.id,
      checkpointPath: model.path,
      datasetId: dataset.id,
      datasetPath: dataset.path,
      outputName: body.outputName,
      outputDir: paths.output,
      trainBatchSize,
      maxTrainEpochs,
      networkDim,
      networkAlpha,
      learningRate,
      resolution,
      pid: null,
      exitCode: null,
      error: null,
      logTail: [],
      createdAt: now,
      updatedAt: now,
      child: null,
      stageDir,
    }
    this.current = job
    this.appendLog(job, `KOHYA_DIR=${KOHYA_DIR}`)
    this.appendLog(job, `accelerate=${accelerateBin}`)
    this.appendLog(job, `Base ${base} → ${scriptPath}`)
    this.appendLog(job, `cwd=${trainCwd}`)
    this.appendLog(job, `Staging dataset → ${stageLink}`)
    this.emitStatus(job)

    const maxBucket = base === 'sdxl' ? 2048 : 1024
    const args = [
      'launch',
      '--num_cpu_threads_per_process=2',
      scriptPath,
      `--pretrained_model_name_or_path=${model.path}`,
      `--train_data_dir=${stageDir}`,
      `--output_dir=${paths.output}`,
      `--output_name=${body.outputName}`,
      `--resolution=${resolution}`,
      `--train_batch_size=${trainBatchSize}`,
      `--max_train_epochs=${maxTrainEpochs}`,
      '--network_module=networks.lora',
      `--network_dim=${networkDim}`,
      `--network_alpha=${networkAlpha}`,
      `--learning_rate=${learningRate}`,
      '--lr_scheduler=constant',
      '--optimizer_type=AdamW8bit',
      '--mixed_precision=fp16',
      '--save_precision=fp16',
      '--save_model_as=safetensors',
      '--cache_latents',
      '--gradient_checkpointing',
      '--caption_extension=.txt',
      '--shuffle_caption',
      '--enable_bucket',
      '--min_bucket_reso=256',
      `--max_bucket_reso=${maxBucket}`,
      '--xformers',
      '--no_half_vae',
    ]

    this.appendLog(job, `$ ${accelerateBin} ${args.join(' ')}`)

    try {
      const childEnv = kohyaProcessEnv()
      const child = spawn(accelerateBin, args, {
        cwd: trainCwd,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      job.child = child
      job.pid = child.pid ?? null
      job.status = 'running'
      job.updatedAt = new Date().toISOString()
      this.emitStatus(job)

      const onLine = (line: string): void => {
        const trimmed = line.replace(/\r$/, '')
        if (trimmed.length === 0) {
          return
        }
        this.appendLog(job, trimmed)
      }

      if (child.stdout) {
        createInterface({ input: child.stdout }).on('line', onLine)
      }
      if (child.stderr) {
        createInterface({ input: child.stderr }).on('line', onLine)
      }

      child.on('error', (error): void => {
        if (job.status === 'stopping' || job.status === 'cancelled') {
          return
        }
        job.status = 'failed'
        job.error = error.message
        job.updatedAt = new Date().toISOString()
        this.emitStatus(job)
        void this.cleanupStage(job)
      })

      child.on('close', (code, signal): void => {
        job.child = null
        job.pid = null
        job.exitCode = code
        job.updatedAt = new Date().toISOString()

        if (job.status === 'stopping' || job.status === 'cancelled') {
          job.status = 'cancelled'
          job.error = signal ? `Stopped (${signal})` : 'Stopped'
          this.emitStatus(job)
          void this.cleanupStage(job)
          return
        }

        if (code === 0) {
          job.status = 'completed'
          job.error = null
          this.appendLog(job, 'Training completed')
          void this.publishOutputToLoras(job)
        } else {
          job.status = 'failed'
          job.error = `Training exited with code ${code ?? 'unknown'}`
          this.appendLog(job, job.error)
        }
        this.emitStatus(job)
        void this.cleanupStage(job)
      })
    } catch (error) {
      job.status = 'failed'
      job.error =
        error instanceof Error ? error.message : 'Failed to start training'
      job.updatedAt = new Date().toISOString()
      this.emitStatus(job)
      void this.cleanupStage(job)
      throw error
    }

    return this.publicJob(job)
  }

  stop(): TrainJob | null {
    const job = this.current
    if (!job) {
      return null
    }
    switch (job.status) {
      case 'idle':
      case 'completed':
      case 'failed':
      case 'cancelled':
        return this.publicJob(job)
      case 'starting':
      case 'running':
      case 'stopping':
        job.status = 'stopping'
        job.updatedAt = new Date().toISOString()
        this.appendLog(job, 'Stopping training…')
        this.emitStatus(job)
        this.killChild(job)
        return this.publicJob(job)
    }
  }

  private killChild(job: InternalJob): void {
    const child = job.child
    if (!child || child.killed) {
      job.status = 'cancelled'
      job.updatedAt = new Date().toISOString()
      this.emitStatus(job)
      void this.cleanupStage(job)
      return
    }
    try {
      child.kill('SIGTERM')
    } catch {
      // ignore
    }
    const killTimer = setTimeout((): void => {
      try {
        if (!child.killed) {
          child.kill('SIGKILL')
        }
      } catch {
        // ignore
      }
    }, 8_000)
    killTimer.unref()
  }

  private appendLog(job: InternalJob, line: string): void {
    job.logTail.push(line)
    if (job.logTail.length > TRAIN_LOG_TAIL_MAX) {
      job.logTail.splice(0, job.logTail.length - TRAIN_LOG_TAIL_MAX)
    }
    job.updatedAt = new Date().toISOString()
    this.emit({
      type: 'log',
      line,
      job: this.publicJob(job),
    })
  }

  private emitStatus(job: InternalJob): void {
    this.emit({
      type: 'status',
      line: null,
      job: this.publicJob(job),
    })
  }

  private emit(event: TrainLogEvent): void {
    const listeners = this.listeners.get(event.job.id)
    if (!listeners) {
      return
    }
    for (const listener of listeners) {
      listener(event)
    }
  }

  private async cleanupStage(job: InternalJob): Promise<void> {
    try {
      await rm(job.stageDir, { recursive: true, force: true })
    } catch {
      // ignore
    }
  }

  private async publishOutputToLoras(job: InternalJob): Promise<void> {
    try {
      const paths = getDataPaths()
      const lorasDir = kindDirectory('loras', paths)
      await mkdir(lorasDir, { recursive: true })
      const entries = await readdir(job.outputDir)
      const matches = entries
        .filter(
          (entry): boolean =>
            entry.startsWith(job.outputName) &&
            entry.toLowerCase().endsWith('.safetensors'),
        )
        .sort()
      const preferred =
        matches.find(
          (entry): boolean => entry === `${job.outputName}.safetensors`,
        ) ?? matches[matches.length - 1]
      if (!preferred) {
        this.appendLog(
          job,
          'No .safetensors output found to publish into models/loras',
        )
        return
      }

      const sourcePath = joinUnder(job.outputDir, preferred)
      const destPath = joinUnder(lorasDir, preferred)
      try {
        await rm(destPath, { force: true })
      } catch {
        // ignore
      }
      try {
        await link(sourcePath, destPath)
      } catch {
        await copyFile(sourcePath, destPath)
      }

      await registerInstalledFile({
        kind: 'loras',
        absolutePath: destPath,
        sourceUrl: null,
        displayName: job.outputName,
        replaceModelId: null,
      })
      await syncComfyModelPaths()
      this.appendLog(job, `Published LoRA → ${destPath}`)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to publish LoRA'
      this.appendLog(job, `WARN: ${message}`)
    }
  }

  private publicJob(job: InternalJob): TrainJob {
    return {
      id: job.id,
      status: job.status,
      checkpointId: job.checkpointId,
      checkpointPath: job.checkpointPath,
      datasetId: job.datasetId,
      datasetPath: job.datasetPath,
      outputName: job.outputName,
      outputDir: job.outputDir,
      trainBatchSize: job.trainBatchSize,
      maxTrainEpochs: job.maxTrainEpochs,
      networkDim: job.networkDim,
      networkAlpha: job.networkAlpha,
      learningRate: job.learningRate,
      resolution: job.resolution,
      pid: job.pid,
      exitCode: job.exitCode,
      error: job.error,
      logTail: [...job.logTail],
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    }
  }
}

function isActive(status: TrainStatus): boolean {
  switch (status) {
    case 'idle':
    case 'completed':
    case 'failed':
    case 'cancelled':
      return false
    case 'starting':
    case 'running':
    case 'stopping':
      return true
  }
}

async function assertReadable(path: string, label: string): Promise<void> {
  try {
    await access(path)
  } catch {
    throw new Error(
      `${label} not found at ${path}. Set KOHYA_DIR to your kohya_ss install (current KOHYA_DIR=${KOHYA_DIR}).`,
    )
  }
}

/**
 * Pick kohya script from checkpoint name/path, then resolution.
 * SDXL → sdxl_train_network.py; SD1.5 → train_network.py.
 */
function inferTrainBase(input: {
  checkpointPath: string
  displayName: string
  resolution: number
}): TrainBase {
  const haystack =
    `${basename(input.checkpointPath)} ${input.displayName}`.toLowerCase()
  if (
    /sd[\s_-]?xl|sd_xl|xl[\s_-]?base|pony|illustrious|juggernaut[\s_-]?xl/.test(
      haystack,
    )
  ) {
    return 'sdxl'
  }
  if (
    /sd[\s_-]?1\.?5|v1[\s_-]?5|stable[\s_-]?diffusion[\s_-]?v1|dreamshaper(?!.*xl)/.test(
      haystack,
    )
  ) {
    return 'sd15'
  }
  if (input.resolution < SDXL_RESOLUTION_THRESHOLD) {
    return 'sd15'
  }
  return 'sdxl'
}

const globalForWorker = globalThis as typeof globalThis & {
  __generatorTrainWorker?: TrainWorker
}

export function getTrainWorker(): TrainWorker {
  if (!globalForWorker.__generatorTrainWorker) {
    globalForWorker.__generatorTrainWorker = new TrainWorker()
  }
  return globalForWorker.__generatorTrainWorker
}
