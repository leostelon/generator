import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { NextRequest } from 'next/server'
import { Readable } from 'node:stream'
import { getModel } from '@/helpers/Models'
import { jsonError } from '@/utils/Json'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  const model = await getModel(id)
  if (!model) {
    return jsonError('Model not found', 404)
  }

  const fileStat = await stat(model.path)
  const nodeStream = createReadStream(model.path)
  const webStream = Readable.toWeb(nodeStream)

  return new Response(webStream as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(fileStat.size),
      'Content-Disposition': `attachment; filename="${model.name}"`,
    },
  })
}
