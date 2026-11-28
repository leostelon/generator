import type { NextRequest } from 'next/server'
import { DownloadRequestSchema, ModelKindSchema } from '@generator/shared/schema'
import { getDownloadWorker } from '@/helpers/DownloadWorker'
import { jsonError, jsonOk } from '@/utils/Json'

export async function POST(request: NextRequest): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? ''

  try {
    if (contentType.includes('multipart/form-data')) {
      return await handleUpload(request)
    }

    const body: unknown = await request.json()
    const parsed = DownloadRequestSchema.parse(body)
    const worker = getDownloadWorker()
    const job = await worker.enqueue(parsed)
    return jsonOk(job, 202)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to start download'
    return jsonError(message, 400)
  }
}

async function handleUpload(request: NextRequest): Promise<Response> {
  const form = await request.formData()
  const fileValue = form.get('file')
  const kindValue = form.get('kind')
  const destNameValue = form.get('destName')
  const replaceModelIdValue = form.get('replaceModelId')

  if (!(fileValue instanceof File)) {
    return jsonError('file is required')
  }

  const kindParsed = ModelKindSchema.safeParse(kindValue)
  if (!kindParsed.success) {
    return jsonError('kind must be a ComfyUI models folder')
  }

  const destName =
    typeof destNameValue === 'string' && destNameValue.trim().length > 0
      ? destNameValue.trim()
      : fileValue.name

  const replaceModelId =
    typeof replaceModelIdValue === 'string' && replaceModelIdValue.length > 0
      ? replaceModelIdValue
      : null

  const worker = getDownloadWorker()
  const job = await worker.enqueueUpload({
    kind: kindParsed.data,
    destName,
    file: fileValue,
    replaceModelId,
  })
  return jsonOk(job, 202)
}
