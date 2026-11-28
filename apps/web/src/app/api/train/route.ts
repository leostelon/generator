import type { NextRequest } from 'next/server'
import { StartTrainBodySchema } from '@generator/shared/schema'
import { getTrainWorker } from '@/helpers/TrainWorker'
import { jsonError, jsonOk } from '@/utils/Json'

export function GET(): Response {
  const worker = getTrainWorker()
  const job = worker.getJob()
  return jsonOk({ job })
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body: unknown = await request.json()
    const parsed = StartTrainBodySchema.parse(body)
    const worker = getTrainWorker()
    const job = await worker.start(parsed)
    return jsonOk(job, 202)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to start training'
    const status = message.includes('already running') ? 409 : 400
    return jsonError(message, status)
  }
}

export function DELETE(): Response {
  const worker = getTrainWorker()
  const job = worker.stop()
  if (!job) {
    return jsonError('No training job', 404)
  }
  return jsonOk(job)
}
