import { listModels } from '@/helpers/Models'
import { jsonError, jsonOk } from '@/utils/Json'

export async function GET(): Promise<Response> {
  try {
    const models = await listModels()
    return jsonOk(models)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to list models'
    return jsonError(message, 500)
  }
}
