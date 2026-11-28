'use client'

import { useState, type FormEvent, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import type { ModelKind } from '@generator/shared/schema'
import { Button } from '@/components/ui/Button'
import styles from './GetModels.module.css'

export function GetModels(): ReactElement {
  const router = useRouter()
  const [source, setSource] = useState('')
  const [kind, setKind] = useState<ModelKind>('checkpoint')
  const [destName, setDestName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function queueDownload(body: Record<string, unknown>): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/models/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const payload: unknown = await response.json().catch((): null => null)
        throw new Error(
          payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
            ? payload.error
            : 'Download failed',
        )
      }
      router.push('/jobs')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed')
      setBusy(false)
    }
  }

  async function onPasteSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    await queueDownload({
      source: source.trim(),
      kind,
      destName: destName.trim().length > 0 ? destName.trim() : null,
    })
  }

  async function onUpload(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!file) {
      setError('Choose a file to upload')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.set('file', file)
      form.set('kind', kind)
      if (destName.trim()) {
        form.set('destName', destName.trim())
      }
      const response = await fetch('/api/models/download', {
        method: 'POST',
        body: form,
      })
      if (!response.ok) {
        throw new Error('Upload failed')
      }
      router.push('/jobs')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
      setBusy(false)
    }
  }

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.kicker}>Install only</p>
        <h1>Get models</h1>
        <p className={styles.lede}>
          Paste a Hugging Face / Civitai / direct URL, or upload a local weight
          file.
        </p>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      <section className={styles.section}>
        <h2>Paste URL</h2>
        <form
          className={styles.form}
          onSubmit={(event): void => {
            void onPasteSubmit(event)
          }}
        >
          <label>
            Source
            <input
              value={source}
              onChange={(event): void => {
                setSource(event.target.value)
              }}
              placeholder='https://huggingface.co/... or civitai.com/models/...'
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
            Dest filename (optional)
            <input
              value={destName}
              onChange={(event): void => {
                setDestName(event.target.value)
              }}
              placeholder='my_model.safetensors'
            />
          </label>
          <Button type='submit' busy={busy}>
            Start download
          </Button>
        </form>
      </section>

      <section className={styles.section}>
        <h2>Upload</h2>
        <form
          className={styles.form}
          onSubmit={(event): void => {
            void onUpload(event)
          }}
        >
          <label>
            File
            <input
              type='file'
              accept='.safetensors,.ckpt,.pt,.pth,.bin'
              onChange={(event): void => {
                setFile(event.target.files?.[0] ?? null)
              }}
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
          <Button type='submit' busy={busy}>
            Upload
          </Button>
        </form>
      </section>
    </div>
  )
}
