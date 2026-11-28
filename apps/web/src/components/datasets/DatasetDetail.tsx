'use client'

import { useEffect, useState, type FormEvent, type ReactElement } from 'react'
import type { Dataset } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import styles from './DatasetDetail.module.css'

export function DatasetDetail({ id }: { id: string }): ReactElement {
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [repeats, setRepeats] = useState('10')
  const [notes, setNotes] = useState('')

  async function load(): Promise<void> {
    const response = await fetch(`/api/datasets/${id}`)
    if (!response.ok) {
      setError('Dataset not found')
      return
    }
    const payload = (await response.json()) as Dataset
    setDataset(payload)
    setName(payload.name)
    setRepeats(String(payload.repeats))
    setNotes(payload.notes ?? '')
    setError(null)
  }

  useEffect((): void => {
    void load()
  }, [id])

  async function onSave(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    try {
      const response = await fetch(`/api/datasets/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          repeats: Number(repeats),
          notes: notes.length > 0 ? notes : null,
        }),
      })
      if (!response.ok) {
        const payload: unknown = await response.json().catch((): null => null)
        throw new Error(
          payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
            ? payload.error
            : 'Save failed',
        )
      }
      const updated = (await response.json()) as Dataset
      setDataset(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  if (!dataset && !error) {
    return <p className={styles.muted}>Loading…</p>
  }

  if (!dataset) {
    return <p className={styles.error}>{error ?? 'Missing dataset'}</p>
  }

  return (
    <div className={styles.page}>
      <header>
        <ButtonLink href='/datasets' variant='ghost' size='small'>
          ← Datasets
        </ButtonLink>
        <h1>{dataset.name}</h1>
        <p className={styles.path}>{dataset.path}</p>
      </header>

      <dl className={styles.facts}>
        <div>
          <dt>Images</dt>
          <dd className='mono'>{dataset.imageCount}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd className='mono'>{formatBytes(dataset.size)}</dd>
        </div>
        <div>
          <dt>Repeats</dt>
          <dd className='mono'>{dataset.repeats}×</dd>
        </div>
        <div>
          <dt>Captions</dt>
          <dd>{dataset.hasCaptions ? 'present' : 'none'}</dd>
        </div>
      </dl>

      {error && <p className={styles.error}>{error}</p>}

      <form
        className={styles.form}
        onSubmit={(event): void => {
          void onSave(event)
        }}
      >
        <h2>Edit</h2>
        <label>
          Name
          <input
            value={name}
            onChange={(event): void => {
              setName(event.target.value)
            }}
            required
          />
        </label>
        <label>
          Repeats
          <input
            type='number'
            min={1}
            max={1000}
            value={repeats}
            onChange={(event): void => {
              setRepeats(event.target.value)
            }}
            required
          />
        </label>
        <label>
          Notes
          <textarea
            rows={4}
            value={notes}
            onChange={(event): void => {
              setNotes(event.target.value)
            }}
          />
        </label>
        <Button type='submit' busy={busy}>
          Save changes
        </Button>
      </form>
    </div>
  )
}
