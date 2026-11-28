'use client'

import { useEffect, useState, type FormEvent, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import type { Model, ModelKind } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import styles from './ModelDetail.module.css'

export function ModelDetail({ id }: { id: string }): ReactElement {
  const router = useRouter()
  const [model, setModel] = useState<Model | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [kind, setKind] = useState<ModelKind>('checkpoint')
  const [notes, setNotes] = useState('')
  const [trigger, setTrigger] = useState('')
  const [replaceUrl, setReplaceUrl] = useState('')

  async function load(): Promise<void> {
    const response = await fetch(`/api/models/${id}`)
    if (!response.ok) {
      setError('Model not found')
      return
    }
    const payload = (await response.json()) as Model
    setModel(payload)
    setDisplayName(payload.displayName)
    setKind(payload.kind)
    setNotes(payload.notes ?? '')
    setTrigger(payload.trigger ?? '')
    setError(null)
  }

  useEffect((): void => {
    void load()
  }, [id])

  async function onSave(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    try {
      const response = await fetch(`/api/models/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName,
          kind,
          notes: notes.length > 0 ? notes : null,
          trigger: trigger.length > 0 ? trigger : null,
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
      const updated = (await response.json()) as Model
      setModel(updated)
      if (updated.id !== id) {
        router.replace(`/models/${updated.id}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  async function onReplace(): Promise<void> {
    if (!model || !replaceUrl.trim()) {
      return
    }
    const confirmed = window.confirm(
      'Queue a new download to replace these weights?',
    )
    if (!confirmed) {
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/models/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: replaceUrl.trim(),
          kind: model.kind,
          destName: model.name,
          replaceModelId: model.id,
        }),
      })
      if (!response.ok) {
        throw new Error('Failed to queue replace download')
      }
      router.push('/jobs')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Replace failed')
      setBusy(false)
    }
  }

  if (!model && !error) {
    return <p className={styles.muted}>Loading…</p>
  }

  if (!model) {
    return <p className={styles.error}>{error ?? 'Missing model'}</p>
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <ButtonLink href='/' variant='ghost' size='small'>
          ← Library
        </ButtonLink>
        <h1>{model.displayName}</h1>
        <p className={styles.path}>{model.path}</p>
      </header>

      <dl className={styles.facts}>
        <div>
          <dt>Kind</dt>
          <dd>{model.kind}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd className='mono'>{formatBytes(model.size)}</dd>
        </div>
        <div>
          <dt>Modified</dt>
          <dd className='mono'>{new Date(model.mtime).toLocaleString()}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd className='mono'>{model.sourceUrl ?? '—'}</dd>
        </div>
      </dl>

      {error && <p className={styles.error}>{error}</p>}

      <form className={styles.form} onSubmit={(event): void => {
        void onSave(event)
      }}>
        <h2>Edit metadata</h2>
        <label>
          Display name
          <input
            value={displayName}
            onChange={(event): void => {
              setDisplayName(event.target.value)
            }}
            required
          />
        </label>
        <label>
          Kind
          <select
            value={kind}
            onChange={(event): void => {
              setKind(event.target.value as ModelKind)
            }}
          >
            <option value='checkpoint'>checkpoint</option>
            <option value='lora'>lora</option>
          </select>
        </label>
        <label>
          Trigger words
          <input
            value={trigger}
            onChange={(event): void => {
              setTrigger(event.target.value)
            }}
          />
        </label>
        <label>
          Notes
          <textarea
            value={notes}
            rows={4}
            onChange={(event): void => {
              setNotes(event.target.value)
            }}
          />
        </label>
        <Button type='submit' busy={busy}>
          Save changes
        </Button>
      </form>

      <section className={styles.replace}>
        <h2>Replace weights</h2>
        <p>Queues a new download into the same logical model. Confirm before overwrite.</p>
        <input
          placeholder='https://huggingface.co/.../resolve/main/file.safetensors'
          value={replaceUrl}
          onChange={(event): void => {
            setReplaceUrl(event.target.value)
          }}
        />
        <Button
          variant='secondary'
          busy={busy}
          onClick={(): void => {
            void onReplace()
          }}
        >
          Queue replace
        </Button>
      </section>
    </div>
  )
}
