import { listDatasets } from '@/helpers/Datasets'
import { jsonError, jsonOk } from '@/utils/Json'

export async function GET(): Promise<Response> {
  try {
    const datasets = await listDatasets()
    return jsonOk(datasets)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to list datasets'
    return jsonError(message, 500)
  }
}
