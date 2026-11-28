import type { NextRequest } from 'next/server'
import { UpdateModelBodySchema } from '@generator/shared/schema'
import { deleteModel, getModel, updateModel } from '@/helpers/Models'
import { jsonError, jsonOk } from '@/utils/Json'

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
  return jsonOk(model)
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  try {
    const body: unknown = await request.json()
    const parsed = UpdateModelBodySchema.parse(body)
    const model = await updateModel(id, parsed)
    return jsonOk(model)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Update failed'
    const status = message === 'Model not found' ? 404 : 400
    return jsonError(message, status)
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  try {
    await deleteModel(id)
    return jsonOk({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Delete failed'
    const status = message === 'Model not found' ? 404 : 400
    return jsonError(message, status)
  }
}
