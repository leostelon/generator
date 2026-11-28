'use client'

import { useEffect, useState, type ReactElement } from 'react'
import type { OutputFile } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes } from '@/utils/FormatBytes'
import styles from './OutputsView.module.css'

export function OutputsView(): ReactElement {
  const [files, setFiles] = useState<OutputFile[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(): Promise<void> {
    setBusy(true)
    try {
      const response = await fetch('/api/outputs')
      if (!response.ok) {
        setError('Failed to load outputs')
        return
      }
      const payload = (await response.json()) as { data: OutputFile[] }
      setFiles(payload.data)
      setError(null)
    } finally {
      setBusy(false)
    }
  }

  useEffect((): void => {
    void refresh()
  }, [])

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.kicker}>Finished LoRAs</p>
        <h1>Outputs</h1>
        <p className={styles.lede}>
          <code className='mono'>.safetensors</code> written by kohya under the
          data output folder. Download without scp.
        </p>
        <div className={styles.headerActions}>
          <Button
            variant='secondary'
            size='small'
            busy={busy}
            onClick={(): void => {
              void refresh()
            }}
          >
            Refresh
          </Button>
          <ButtonLink href='/train' variant='ghost' size='small'>
            ← Train
          </ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {files.length === 0 ? (
        <p className={styles.empty}>No outputs yet.</p>
      ) : (
        <ul className={styles.list}>
          {files.map((file): ReactElement => (
            <li key={file.name} className={styles.row}>
              <div className={styles.meta}>
                <strong className='mono'>{file.name}</strong>
                <p className={styles.stats}>
                  <span>{formatBytes(file.size)}</span>
                  <span>{new Date(file.mtime).toLocaleString()}</span>
                </p>
              </div>
              <ButtonLink
                href={`/api/outputs/${encodeURIComponent(file.name)}`}
                variant='secondary'
                size='small'
              >
                Download
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
