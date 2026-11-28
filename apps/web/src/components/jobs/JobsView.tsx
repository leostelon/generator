'use client'

import { useEffect, useState, type ReactElement } from 'react'
import type { DownloadJob } from '@generator/shared/schema'
import { Button } from '@/components/ui/Button'
import { formatBytes, formatSpeed } from '@/utils/FormatBytes'
import styles from './JobsView.module.css'

export function JobsView(): ReactElement {
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const [error, setError] = useState<string | null>(null)

  async function refresh(): Promise<void> {
    const response = await fetch('/api/models/jobs')
    if (!response.ok) {
      setError('Failed to load jobs')
      return
    }
    const payload = (await response.json()) as { data: DownloadJob[] }
    setJobs(payload.data)
    setError(null)
  }

  useEffect((): (() => void) => {
    void refresh()
    const sources: EventSource[] = []

    const connect = async (): Promise<void> => {
      const response = await fetch('/api/models/jobs')
      if (!response.ok) {
        return
      }
      const payload = (await response.json()) as { data: DownloadJob[] }
      setJobs(payload.data)
      for (const job of payload.data) {
        switch (job.status) {
          case 'queued':
          case 'running': {
            const source = new EventSource(`/api/models/jobs/${job.id}/events`)
            source.onmessage = (event): void => {
              const updated = JSON.parse(event.data) as DownloadJob
              setJobs((prev): DownloadJob[] => {
                const without = prev.filter((item): boolean => item.id !== updated.id)
                return [updated, ...without].sort(
                  (a, b): number =>
                    b.createdAt.localeCompare(a.createdAt),
                )
              })
              switch (updated.status) {
                case 'completed':
                case 'failed':
                case 'cancelled':
                  source.close()
                  break
                case 'queued':
                case 'running':
                  break
              }
            }
            sources.push(source)
            break
          }
          case 'completed':
          case 'failed':
          case 'cancelled':
            break
        }
      }
    }

    void connect()
    const interval = window.setInterval((): void => {
      void refresh()
    }, 5000)

    return (): void => {
      window.clearInterval(interval)
      for (const source of sources) {
        source.close()
      }
    }
  }, [])

  async function onCancel(id: string): Promise<void> {
    await fetch(`/api/models/jobs/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return (
    <div className={styles.page}>
      <header>
        <p className={styles.kicker}>Live progress</p>
        <h1>Jobs</h1>
        <p className={styles.lede}>
          One download at a time. Cancel removes the partial cache file.
        </p>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {jobs.length === 0 ? (
        <p className={styles.empty}>No jobs yet.</p>
      ) : (
        <ul className={styles.list}>
          {jobs.map(
            (job): ReactElement => (
              <li key={job.id} className={styles.row}>
                <div className={styles.meta}>
                  <strong>{job.destName}</strong>
                  <p className={styles.status} data-status={job.status}>
                    {job.status}
                  </p>
                  <p className={styles.stats}>
                    <span>
                      {formatBytes(job.bytesReceived)}
                      {job.bytesTotal ? ` / ${formatBytes(job.bytesTotal)}` : ''}
                    </span>
                    <span>{formatSpeed(job.speedBytesPerSec)}</span>
                  </p>
                  {job.error && <p className={styles.error}>{job.error}</p>}
                  <Progress job={job} />
                </div>
                {(job.status === 'queued' || job.status === 'running') && (
                  <Button
                    variant='danger'
                    size='small'
                    onClick={(): void => {
                      void onCancel(job.id)
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

function Progress({ job }: { job: DownloadJob }): ReactElement | null {
  if (!job.bytesTotal || job.bytesTotal <= 0) {
    return null
  }
  const pct = Math.min(100, Math.round((job.bytesReceived / job.bytesTotal) * 100))
  return (
    <div
      className={styles.progress}
      role='progressbar'
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}
