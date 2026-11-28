import type { NextRequest } from 'next/server'
import { getDownloadWorker } from '@/helpers/DownloadWorker'
import type { DownloadJob } from '@generator/shared/schema'

type RouteContext = {
  params: Promise<{ id: string }>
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
      const send = (job: DownloadJob): void => {
        if (closed) {
          return
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(job)}\n\n`))
        switch (job.status) {
          case 'completed':
          case 'failed':
          case 'cancelled':
            closed = true
            unsubscribe?.()
            controller.close()
            break
          case 'queued':
          case 'running':
            break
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
