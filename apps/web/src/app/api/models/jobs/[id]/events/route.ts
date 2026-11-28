import type { NextRequest } from 'next/server'
import type { DownloadJob, DownloadJobStatus } from '@generator/shared/schema'
import { getDownloadWorker } from '@/helpers/DownloadWorker'

type RouteContext = {
  params: Promise<{ id: string }>
}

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

export async function GET(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  const worker = getDownloadWorker()
  const existing = worker.getJob(id)
  if (!existing) {
    return new Response('Job not found', { status: 404 })
  }

  const encoder = new TextEncoder()
  let unsubscribe: (() => void) | null = null
  let closed = false

  const stream = new ReadableStream<Uint8Array>({
    start(controller): void {
      const closeStream = (): void => {
        if (closed) {
          return
        }
        closed = true
        unsubscribe?.()
        try {
          controller.enqueue(encoder.encode('event: end\ndata: done\n\n'))
          controller.close()
        } catch {
          // already closed
        }
      }

      const send = (job: DownloadJob): void => {
        if (closed) {
          return
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(job)}\n\n`))
        if (isTerminal(job.status)) {
          closeStream()
        }
      }

      unsubscribe = worker.subscribe(id, send)

      const onAbort = (): void => {
        closed = true
        unsubscribe?.()
        try {
          controller.close()
        } catch {
          // already closed
        }
      }
      request.signal.addEventListener('abort', onAbort)
    },
    cancel(): void {
      closed = true
      unsubscribe?.()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
