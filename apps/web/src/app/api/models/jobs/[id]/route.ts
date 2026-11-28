import type { NextRequest } from 'next/server'
import { getDownloadWorker } from '@/helpers/DownloadWorker'
import { jsonError, jsonOk } from '@/utils/Json'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  const worker = getDownloadWorker()
  const job = worker.getJob(id)
  if (!job) {
    return jsonError('Job not found', 404)
  }
  return jsonOk(job)
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  const worker = getDownloadWorker()
  const job = worker.cancel(id)
  if (!job) {
    return jsonError('Job not found', 404)
  }
  return jsonOk(job)
}
