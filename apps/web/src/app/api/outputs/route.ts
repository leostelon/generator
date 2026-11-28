import { listOutputs } from '@/helpers/Outputs'
import { jsonError, jsonOk } from '@/utils/Json'

export async function GET(): Promise<Response> {
  try {
    const list = await listOutputs()
    return jsonOk(list)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to list outputs'
    return jsonError(message, 500)
  }
}
