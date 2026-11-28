'use client'

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react'
import {
  DEFAULT_LEARNING_RATE,
  DEFAULT_NETWORK_ALPHA,
  DEFAULT_NETWORK_DIM,
  DEFAULT_TRAIN_BATCH_SIZE,
  DEFAULT_TRAIN_EPOCHS,
  DEFAULT_TRAIN_RESOLUTION,
} from '@generator/shared/constants'
import {
  isCheckpointKind,
  type Dataset,
  type Model,
  type TrainJob,
  type TrainLogEvent,
  type TrainStatus,
} from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import styles from './TrainView.module.css'

function isActive(status: TrainStatus): boolean {
  switch (status) {
    case 'starting':
    case 'running':
    case 'stopping':
      return true
    case 'idle':
    case 'completed':
    case 'failed':
    case 'cancelled':
      return false
  }
}

function isTerminal(status: TrainStatus): boolean {
  switch (status) {
    case 'idle':
    case 'completed':
    case 'failed':
    case 'cancelled':
      return true
    case 'starting':
    case 'running':
    case 'stopping':
      return false
  }
}

export function TrainView(): ReactElement {
  const [checkpoints, setCheckpoints] = useState<Model[]>([])
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [job, setJob] = useState<TrainJob | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [checkpointId, setCheckpointId] = useState('')
  const [datasetId, setDatasetId] = useState('')
  const [outputName, setOutputName] = useState('lora')
  const [trainBatchSize, setTrainBatchSize] = useState(
    String(DEFAULT_TRAIN_BATCH_SIZE),
  )
  const [maxTrainEpochs, setMaxTrainEpochs] = useState(
    String(DEFAULT_TRAIN_EPOCHS),
  )
  const [networkDim, setNetworkDim] = useState(String(DEFAULT_NETWORK_DIM))
  const [networkAlpha, setNetworkAlpha] = useState(
    String(DEFAULT_NETWORK_ALPHA),
  )
  const [learningRate, setLearningRate] = useState(
    String(DEFAULT_LEARNING_RATE),
  )
  const [resolution, setResolution] = useState(String(DEFAULT_TRAIN_RESOLUTION))

  const sourceRef = useRef<EventSource | null>(null)
  const logEndRef = useRef<HTMLDivElement | null>(null)

  function closeSource(): void {
    sourceRef.current?.close()
    sourceRef.current = null
  }

  function applyJob(next: TrainJob): void {
    setJob(next)
    setLogs(next.logTail)
  }

  function watchJob(): void {
    if (sourceRef.current) {
      return
    }
    const source = new EventSource('/api/train/events')
    source.onmessage = (event): void => {
      const raw =
        typeof event.data === 'string' ? event.data : String(event.data)
      const payload = JSON.parse(raw) as TrainLogEvent
      applyJob(payload.job)
      if (isTerminal(payload.job.status)) {
        closeSource()
        setBusy(false)
      }
    }
    source.addEventListener('end', (): void => {
      closeSource()
      setBusy(false)
    })
    source.onerror = (): void => {
      if (job && isTerminal(job.status)) {
        closeSource()
      }
    }
    sourceRef.current = source
  }

  async function refresh(): Promise<void> {
    const [modelsRes, datasetsRes, trainRes] = await Promise.all([
      fetch('/api/models'),
      fetch('/api/datasets'),
      fetch('/api/train'),
    ])
    if (!modelsRes.ok || !datasetsRes.ok || !trainRes.ok) {
      setError('Failed to load train form data')
      return
    }
    const modelsPayload = (await modelsRes.json()) as { data: Model[] }
    const datasetsPayload = (await datasetsRes.json()) as { data: Dataset[] }
    const trainPayload = (await trainRes.json()) as { job: TrainJob | null }

    const nextCheckpoints = modelsPayload.data.filter((model): boolean =>
      isCheckpointKind(model.kind),
    )
    setCheckpoints(nextCheckpoints)
    setDatasets(datasetsPayload.data)
    setError(null)

    if (!checkpointId && nextCheckpoints[0]) {
      setCheckpointId(nextCheckpoints[0].id)
    }
    if (!datasetId && datasetsPayload.data[0]) {
      setDatasetId(datasetsPayload.data[0].id)
    }

    if (trainPayload.job) {
      applyJob(trainPayload.job)
      if (isActive(trainPayload.job.status)) {
        watchJob()
      }
    }
  }

  useEffect((): (() => void) => {
    void refresh()
    return (): void => {
      closeSource()
    }
  }, [])

  useEffect((): void => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [logs])

  async function onStart(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setLogs([])
    try {
      const body = {
        checkpointId,
        datasetId,
        outputName: outputName.trim(),
        trainBatchSize: Number(trainBatchSize),
        maxTrainEpochs: Number(maxTrainEpochs),
        networkDim: Number(networkDim),
        networkAlpha: Number(networkAlpha),
        learningRate: Number(learningRate),
        resolution: Number(resolution),
      }
      const response = await fetch('/api/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const payload: unknown = await response.json().catch((): null => null)
      if (!response.ok) {
        throw new Error(
          payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
            ? payload.error
            : 'Failed to start training',
        )
      }
      const started = payload as TrainJob
      applyJob(started)
      closeSource()
      watchJob()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start training')
      setBusy(false)
    }
  }

  async function onStop(): Promise<void> {
    setBusy(true)
    await fetch('/api/train', { method: 'DELETE' })
    await refresh()
    setBusy(false)
  }

  const training = job ? isActive(job.status) : false

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.kicker}>Kohya LoRA</p>
        <h1>Train</h1>
        <p className={styles.lede}>
          Pick a checkpoint and dataset, set the knobs, then stream logs until a{' '}
          <code className='mono'>.safetensors</code> lands in Outputs. SDXL vs
          SD1.5 script is chosen from the checkpoint name and resolution.
        </p>
        <div className={styles.headerActions}>
          <ButtonLink href='/outputs' variant='secondary' size='small'>
            Outputs →
          </ButtonLink>
          <ButtonLink href='/' variant='ghost' size='small'>
            Library
          </ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      <section className={styles.section}>
        <h2>Run</h2>
        <form className={styles.form} onSubmit={(e): void => void onStart(e)}>
          <label>
            Checkpoint
            <select
              value={checkpointId}
              onChange={(e): void => {
                setCheckpointId(e.target.value)
              }}
              disabled={training || busy}
              required
            >
              {checkpoints.length === 0 && (
                <option value=''>No checkpoints installed</option>
              )}
              {checkpoints.map((model): ReactElement => (
                <option key={model.id} value={model.id}>
                  {model.displayName}
                </option>
              ))}
            </select>
          </label>

          <label>
            Dataset
            <select
              value={datasetId}
              onChange={(e): void => {
                setDatasetId(e.target.value)
              }}
              disabled={training || busy}
              required
            >
              {datasets.length === 0 && (
                <option value=''>No datasets uploaded</option>
              )}
              {datasets.map((dataset): ReactElement => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.repeats}_{dataset.name} ({dataset.imageCount} imgs)
                </option>
              ))}
            </select>
          </label>

          <label>
            Output name
            <input
              value={outputName}
              onChange={(e): void => {
                setOutputName(e.target.value)
              }}
              disabled={training || busy}
              pattern='[a-zA-Z0-9._-]+'
              required
            />
          </label>

          <div className={styles.grid}>
            <label>
              Batch size
              <input
                type='number'
                min={1}
                max={8}
                value={trainBatchSize}
                onChange={(e): void => {
                  setTrainBatchSize(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
            <label>
              Epochs
              <input
                type='number'
                min={1}
                max={200}
                value={maxTrainEpochs}
                onChange={(e): void => {
                  setMaxTrainEpochs(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
            <label>
              Network dim
              <input
                type='number'
                min={1}
                max={128}
                value={networkDim}
                onChange={(e): void => {
                  setNetworkDim(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
            <label>
              Network alpha
              <input
                type='number'
                min={1}
                max={128}
                value={networkAlpha}
                onChange={(e): void => {
                  setNetworkAlpha(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
            <label>
              Learning rate
              <input
                type='number'
                min={0}
                max={1}
                step='any'
                value={learningRate}
                onChange={(e): void => {
                  setLearningRate(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
            <label>
              Resolution
              <input
                type='number'
                min={512}
                max={1536}
                step={64}
                value={resolution}
                onChange={(e): void => {
                  setResolution(e.target.value)
                }}
                disabled={training || busy}
              />
            </label>
          </div>

          <div className={styles.actions}>
            {!training ? (
              <Button
                type='submit'
                busy={busy}
                disabled={
                  checkpoints.length === 0 ||
                  datasets.length === 0 ||
                  !outputName.trim()
                }
              >
                Start training
              </Button>
            ) : (
              <Button
                type='button'
                variant='danger'
                busy={busy || job?.status === 'stopping'}
                onClick={(): void => {
                  void onStop()
                }}
              >
                Stop
              </Button>
            )}
          </div>
        </form>
      </section>

      <section className={styles.section}>
        <div className={styles.logHeader}>
          <h2>Log</h2>
          {job && (
            <p className={styles.status} data-status={job.status}>
              {job.status}
              {job.pid ? ` · pid ${job.pid}` : ''}
            </p>
          )}
        </div>
        {job?.error && <p className={styles.error}>{job.error}</p>}
        <pre className={styles.log} aria-live='polite'>
          {logs.length === 0 ? 'Waiting for training output…' : logs.join('\n')}
          <div ref={logEndRef} />
        </pre>
      </section>
    </div>
  )
}
