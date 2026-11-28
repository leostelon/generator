'use client'

import { useEffect, useState, type ReactElement } from 'react'
import Link from 'next/link'
import type { List, Model } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import styles from './LibraryView.module.css'

export function LibraryView(): ReactElement {
  const [models, setModels] = useState<Model[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function load(): Promise<void> {
    const response = await fetch('/api/models')
    if (!response.ok) {
      const payload: unknown = await response.json().catch((): null => null)
      const message =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof payload.error === 'string'
          ? payload.error
          : 'Failed to load library'
      setError(message)
      return
    }
    const payload = (await response.json()) as List<Model>
    setModels(payload.data)
    setError(null)
  }

  useEffect((): void => {
    void load()
  }, [])

  async function onDelete(model: Model): Promise<void> {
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

  async function copyPath(path: string): Promise<void> {
    await navigator.clipboard.writeText(path)
  }

  const checkpoints = models.filter(
    (model): boolean => model.kind === 'checkpoint',
  )
  const loras = models.filter((model): boolean => model.kind === 'lora')

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.kicker}>Installed weights</p>
        <h1>Library</h1>
        <p className={styles.lede}>
          Checkpoints and LoRAs on this box. Pull more from Get models — no
          scp required.
        </p>
        <div className={styles.actions}>
          <ButtonLink href='/get'>Get models</ButtonLink>
          <ButtonLink href='/jobs' variant='secondary'>
            Jobs
          </ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {models.length === 0 && !error ? (
        <p className={styles.empty}>
          Nothing installed yet.{' '}
          <Link href='/get'>Paste a model URL to download</Link>.
        </p>
      ) : (
        <>
          <Section
            title='Checkpoints'
            models={checkpoints}
            busyId={busyId}
            onDelete={onDelete}
            onCopyPath={copyPath}
          />
          <Section
            title='LoRAs'
            models={loras}
            busyId={busyId}
            onDelete={onDelete}
            onCopyPath={copyPath}
          />
        </>
      )}
    </div>
  )
}

function Section({
  title,
  models,
  busyId,
  onDelete,
  onCopyPath,
}: {
  title: string
  models: Model[]
  busyId: string | null
  onDelete: (model: Model) => Promise<void>
  onCopyPath: (path: string) => Promise<void>
}): ReactElement | null {
  if (models.length === 0) {
    return null
  }
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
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
    </section>
  )
}
