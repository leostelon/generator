import type { NextRequest } from 'next/server'
import { UpdateDatasetBodySchema } from '@generator/shared/schema'
import {
  deleteDataset,
  getDataset,
  updateDataset,
} from '@/helpers/Datasets'
import { jsonError, jsonOk } from '@/utils/Json'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  const dataset = await getDataset(id)
  if (!dataset) {
    return jsonError('Dataset not found', 404)
  }
  return jsonOk(dataset)
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  try {
    const body: unknown = await request.json()
    const parsed = UpdateDatasetBodySchema.parse(body)
    const dataset = await updateDataset(id, parsed)
    return jsonOk(dataset)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Update failed'
    const status = message === 'Dataset not found' ? 404 : 400
    return jsonError(message, status)
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params
  try {
    await deleteDataset(id)
    return jsonOk({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Delete failed'
    const status = message === 'Dataset not found' ? 404 : 400
    return jsonError(message, status)
  }
}
