'use client'

import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import Link from 'next/link'
import type { Dataset, List, Model } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import styles from './LibraryView.module.css'

export function LibraryView(): ReactElement {
  const [models, setModels] = useState<Model[]>([])
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function load(): Promise<void> {
    const [modelsResponse, datasetsResponse] = await Promise.all([
      fetch('/api/models'),
      fetch('/api/datasets'),
    ])

    if (!modelsResponse.ok || !datasetsResponse.ok) {
      setError('Failed to load library')
      return
    }

    const modelsPayload = (await modelsResponse.json()) as List<Model>
    const datasetsPayload = (await datasetsResponse.json()) as List<Dataset>
    setModels(modelsPayload.data)
    setDatasets(datasetsPayload.data)
    setError(null)
  }

  useEffect((): void => {
    void load()
  }, [])

  async function onDeleteModel(model: Model): Promise<void> {
    const confirmed = window.confirm(`Delete ${model.displayName}?`)
    if (!confirmed) {
      return
    }
    setBusyId(model.id)
    try {
      const response = await fetch(`/api/models/${model.id}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        throw new Error('Delete failed')
      }
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setBusyId(null)
    }
  }

  async function onDeleteDataset(dataset: Dataset): Promise<void> {
    const confirmed = window.confirm(`Delete dataset ${dataset.name}?`)
    if (!confirmed) {
      return
    }
    setBusyId(dataset.id)
    try {
      const response = await fetch(`/api/datasets/${dataset.id}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        throw new Error('Delete failed')
      }
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setBusyId(null)
    }
  }

  async function copyPath(path: string): Promise<void> {
    await navigator.clipboard.writeText(path)
  }

  const checkpoints = models.filter(
    (model): boolean => model.kind === 'checkpoint',
  )
  const loras = models.filter((model): boolean => model.kind === 'lora')
  const empty =
    checkpoints.length === 0 && loras.length === 0 && datasets.length === 0

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.kicker}>Installed on this box</p>
        <h1>Library</h1>
        <p className={styles.lede}>
          Checkpoints, LoRAs, and datasets. Pull weights from Get models or
          upload a dataset — no scp required.
        </p>
        <div className={styles.actions}>
          <ButtonLink href='/get'>Get models</ButtonLink>
          <ButtonLink href='/datasets' variant='secondary'>
            Upload dataset
          </ButtonLink>
          <ButtonLink href='/jobs' variant='ghost'>
            Jobs
          </ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {empty && !error ? (
        <p className={styles.empty}>
          Nothing installed yet.{' '}
          <Link href='/get'>Get a model</Link> or{' '}
          <Link href='/datasets'>upload a dataset</Link>.
        </p>
      ) : (
        <>
          <CollapsibleSection
            title='Checkpoints'
            count={checkpoints.length}
            defaultOpen
          >
            {checkpoints.length === 0 ? (
              <p className={styles.sectionEmpty}>No checkpoints yet.</p>
            ) : (
              <ModelRows
                models={checkpoints}
                busyId={busyId}
                onDelete={onDeleteModel}
                onCopyPath={copyPath}
              />
            )}
          </CollapsibleSection>

          <CollapsibleSection title='LoRAs' count={loras.length} defaultOpen>
            {loras.length === 0 ? (
              <p className={styles.sectionEmpty}>No LoRAs yet.</p>
            ) : (
              <ModelRows
                models={loras}
                busyId={busyId}
                onDelete={onDeleteModel}
                onCopyPath={copyPath}
              />
            )}
          </CollapsibleSection>

          <CollapsibleSection
            title='Datasets'
            count={datasets.length}
            defaultOpen
          >
            {datasets.length === 0 ? (
              <p className={styles.sectionEmpty}>
                No datasets yet. <Link href='/datasets'>Upload one</Link>.
              </p>
            ) : (
              <ul className={styles.list}>
                {datasets.map(
                  (dataset): ReactElement => (
                    <li key={dataset.id} className={styles.row}>
                      <div className={styles.meta}>
                        <Link
                          href={`/datasets/${dataset.id}`}
                          className={styles.name}
                        >
                          {dataset.name}
                        </Link>
                        <p className={styles.path}>{dataset.path}</p>
                        <p className={styles.stats}>
                          <span>{dataset.imageCount} images</span>
                          <span>
                            {dataset.captionedImageCount}/
                            {dataset.imageCount} captioned
                          </span>
                          <span>{formatBytes(dataset.size)}</span>
                          <span>{dataset.repeats}×</span>
                        </p>
                      </div>
                      <div className={styles.rowActions}>
                        <ButtonLink
                          href={`/datasets/${dataset.id}`}
                          variant='secondary'
                          size='small'
                        >
                          View
                        </ButtonLink>
                        <Button
                          variant='ghost'
                          size='small'
                          onClick={(): void => {
                            void copyPath(dataset.path)
                          }}
                        >
                          Copy path
                        </Button>
                        <Button
                          variant='danger'
                          size='small'
                          busy={busyId === dataset.id}
                          onClick={(): void => {
                            void onDeleteDataset(dataset)
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            )}
          </CollapsibleSection>
        </>
      )}
    </div>
  )
}

function CollapsibleSection({
  title,
  count,
  defaultOpen,
  children,
}: {
  title: string
  count: number
  defaultOpen: boolean
  children: ReactNode
}): ReactElement {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <section className={styles.section}>
      <button
        type='button'
        className={styles.sectionToggle}
        aria-expanded={open}
        onClick={(): void => {
          setOpen(!open)
        }}
      >
        <span className={styles.chevron} data-open={open || undefined}>
          ▸
        </span>
        <h2>{title}</h2>
        <span className={styles.count}>{count}</span>
      </button>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </section>
  )
}

function ModelRows({
  models,
  busyId,
  onDelete,
  onCopyPath,
}: {
  models: Model[]
  busyId: string | null
  onDelete: (model: Model) => Promise<void>
  onCopyPath: (path: string) => Promise<void>
}): ReactElement {
  return (
    <ul className={styles.list}>
      {models.map(
        (model): ReactElement => (
          <li key={model.id} className={styles.row}>
            <div className={styles.meta}>
              <Link href={`/models/${model.id}`} className={styles.name}>
                {model.displayName}
              </Link>
              <p className={styles.path}>{model.path}</p>
              <p className={styles.stats}>
                <span>{formatBytes(model.size)}</span>
                <span>{new Date(model.mtime).toLocaleString()}</span>
              </p>
            </div>
            <div className={styles.rowActions}>
              <ButtonLink
                href={`/models/${model.id}`}
                variant='secondary'
                size='small'
              >
                View
              </ButtonLink>
              <ButtonLink
                href={`/api/models/${model.id}/file`}
                variant='ghost'
                size='small'
              >
                Download
              </ButtonLink>
              <Button
                variant='ghost'
                size='small'
                onClick={(): void => {
                  void onCopyPath(model.path)
                }}
              >
                Copy path
              </Button>
              <Button
                variant='danger'
                size='small'
                busy={busyId === model.id}
                onClick={(): void => {
                  void onDelete(model)
                }}
              >
                Delete
              </Button>
            </div>
          </li>
        ),
      )}
    </ul>
  )
}
