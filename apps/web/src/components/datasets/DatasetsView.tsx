'use client'

import { useState, type FormEvent, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import {
  uploadFormData,
  type UploadProgress,
} from '@/utils/UploadFormData'
import styles from './DatasetsView.module.css'

export function DatasetsView(): ReactElement {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'processing'>('idle')

  const [name, setName] = useState('')
  const [repeats, setRepeats] = useState('10')
  const [notes, setNotes] = useState('')
  const [zip, setZip] = useState<File | null>(null)
  const [files, setFiles] = useState<FileList | null>(null)

  async function onUpload(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setProgress({ loaded: 0, total: 0, percent: 0 })
    setPhase('uploading')
    try {
      const form = new FormData()
      form.set('name', name.trim())
      form.set('repeats', repeats)
      if (notes.trim()) {
        form.set('notes', notes.trim())
      }
      if (zip) {
        form.set('zip', zip)
      }
      if (files) {
        for (const file of Array.from(files)) {
          form.append('files', file)
        }
      }
      const response = await uploadFormData({
        url: '/api/datasets/upload',
        form,
        onProgress: (next): void => {
          setProgress(next)
          if (next.percent >= 100) {
            setPhase('processing')
          }
        },
      })
      if (!response.ok) {
        const payload: unknown = await response.json().catch((): null => null)
        throw new Error(
          payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
            ? payload.error
            : 'Upload failed',
        )
      }
      router.push('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
      setBusy(false)
      setPhase('idle')
      setProgress(null)
    }
  }

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.kicker}>Upload only</p>
        <h1>Datasets</h1>
        <p className={styles.lede}>
          Upload a zip and/or images with optional per-image{' '}
          <code className='mono'>.txt</code> captions. Stored as kohya folders
          like <code className='mono'>10_name</code>. Browse installed datasets
          in the Library.
        </p>
        <div className={styles.headerActions}>
          <ButtonLink href='/' variant='secondary' size='small'>
            ← Library
          </ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      <section className={styles.section}>
        <h2>Upload</h2>
        <form
          className={styles.form}
          onSubmit={(event): void => {
            void onUpload(event)
          }}
        >
          <label>
            Name
            <input
              value={name}
              onChange={(event): void => {
                setName(event.target.value)
              }}
              placeholder='ocrena'
              required
              disabled={busy}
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
              disabled={busy}
            />
          </label>
          <label>
            Zip (optional)
            <input
              type='file'
              accept='.zip,application/zip'
              onChange={(event): void => {
                setZip(event.target.files?.[0] ?? null)
              }}
              disabled={busy}
            />
          </label>
          <label>
            Images / caption txt (optional)
            <input
              type='file'
              accept='.png,.jpg,.jpeg,.webp,.bmp,.gif,.txt'
              multiple
              onChange={(event): void => {
                setFiles(event.target.files)
              }}
              disabled={busy}
            />
          </label>
          <label>
            Notes (optional)
            <textarea
              rows={2}
              value={notes}
              onChange={(event): void => {
                setNotes(event.target.value)
              }}
              disabled={busy}
            />
          </label>

          {busy && progress && (
            <div className={styles.progressBlock}>
              <div className={styles.progressMeta}>
                <span>
                  {phase === 'processing'
                    ? 'Processing on server…'
                    : `Uploading ${progress.percent}%`}
                </span>
                {progress.total > 0 && (
                  <span className='mono'>
                    {formatBytes(progress.loaded)} / {formatBytes(progress.total)}
                  </span>
                )}
              </div>
              <div
                className={styles.progress}
                role='progressbar'
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  phase === 'processing' ? 100 : progress.percent
                }
              >
                <span
                  style={{
                    width: `${phase === 'processing' ? 100 : progress.percent}%`,
                  }}
                  data-indeterminate={
                    phase === 'processing' ? true : undefined
                  }
                />
              </div>
            </div>
          )}

          <Button type='submit' busy={busy}>
            Upload dataset
          </Button>
        </form>
      </section>
    </div>
  )
}
