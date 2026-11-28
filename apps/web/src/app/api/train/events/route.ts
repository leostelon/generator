import type { NextRequest } from 'next/server'
import type { TrainLogEvent, TrainStatus } from '@generator/shared/schema'
import { getTrainWorker } from '@/helpers/TrainWorker'

function isTerminal(status: TrainStatus): boolean {
  switch (status) {
    case 'idle':
    case 'completed':
    case 'failed':
    case 'cancelled':
      return true
    case 'starting':
    case 'running':
    case 'stopping':
      return false
  }
}

export function GET(request: NextRequest): Response {
  const worker = getTrainWorker()
  const existing = worker.getJob()
  if (!existing) {
    return new Response('No training job', { status: 404 })
  }

  const jobId = existing.id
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

      const send = (event: TrainLogEvent): void => {
        if (closed) {
          return
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        if (isTerminal(event.job.status)) {
          closeStream()
        }
      }

      unsubscribe = worker.subscribe(jobId, send)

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
