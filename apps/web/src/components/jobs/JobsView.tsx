'use client'

import { useEffect, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import type { DownloadJob, DownloadJobStatus } from '@generator/shared/schema'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatBytes, formatSpeed } from '@/utils/FormatBytes'
import styles from './JobsView.module.css'

function isTerminal(status: DownloadJobStatus): boolean {
  switch (status) {
    case 'completed':
    case 'failed':
    case 'cancelled':
      return true
    case 'queued':
    case 'running':
      return false
  }
}

function isActive(status: DownloadJobStatus): boolean {
  switch (status) {
    case 'queued':
    case 'running':
      return true
    case 'completed':
    case 'failed':
    case 'cancelled':
      return false
  }
}

function sortJobs(jobs: DownloadJob[]): DownloadJob[] {
  return [...jobs].sort((a, b): number =>
    b.createdAt.localeCompare(a.createdAt),
  )
}

export function JobsView(): ReactElement {
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const [error, setError] = useState<string | null>(null)
  const sourcesRef = useRef<Map<string, EventSource>>(new Map())
  const terminalIdsRef = useRef<Set<string>>(new Set())

  function upsertJob(updated: DownloadJob): void {
    setJobs((prev): DownloadJob[] => {
      const without = prev.filter((item): boolean => item.id !== updated.id)
      return sortJobs([updated, ...without])
    })
  }

  function closeSource(id: string): void {
    const source = sourcesRef.current.get(id)
    if (!source) {
      return
    }
    source.close()
    sourcesRef.current.delete(id)
  }

  function watchJob(id: string): void {
    if (sourcesRef.current.has(id) || terminalIdsRef.current.has(id)) {
      return
    }
    const source = new EventSource(`/api/models/jobs/${id}/events`)

    source.onmessage = (event): void => {
      const updated = JSON.parse(event.data) as DownloadJob
      upsertJob(updated)
      if (isTerminal(updated.status)) {
        terminalIdsRef.current.add(id)
        closeSource(id)
      }
    }

    source.addEventListener('end', (): void => {
      terminalIdsRef.current.add(id)
      closeSource(id)
    })

    source.onerror = (): void => {
      // Stop browser auto-reconnect once the job is done (or stream ended).
      if (terminalIdsRef.current.has(id)) {
        closeSource(id)
      }
    }

    sourcesRef.current.set(id, source)
  }

  async function refresh(): Promise<void> {
    const response = await fetch('/api/models/jobs')
    if (!response.ok) {
      setError('Failed to load jobs')
      return
    }
    const payload = (await response.json()) as { data: DownloadJob[] }
    setJobs(sortJobs(payload.data))
    setError(null)
    for (const job of payload.data) {
      if (isActive(job.status)) {
        watchJob(job.id)
      } else {
        closeSource(job.id)
      }
    }
  }

  useEffect((): (() => void) => {
    void refresh()
    const interval = window.setInterval((): void => {
      void refresh()
    }, 4000)

    return (): void => {
      window.clearInterval(interval)
      for (const id of sourcesRef.current.keys()) {
        closeSource(id)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount/watch lifecycle only
  }, [])

  async function onCancel(id: string): Promise<void> {
    await fetch(`/api/models/jobs/${id}`, { method: 'DELETE' })
    closeSource(id)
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
        <div className={styles.headerActions}>
          <ButtonLink href='/get'>Get models</ButtonLink>
        </div>
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {jobs.length === 0 ? (
        <p className={styles.empty}>
          No jobs yet. <Link href='/get'>Get a model</Link> to start one.
        </p>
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
                    {isActive(job.status) && (
                      <span>{formatSpeed(job.speedBytesPerSec)}</span>
                    )}
                  </p>
                  {job.error && <p className={styles.error}>{job.error}</p>}
                  <Progress job={job} />
                </div>
                {isActive(job.status) && (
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
  const pct = Math.min(
    100,
    Math.round((job.bytesReceived / job.bytesTotal) * 100),
  )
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
