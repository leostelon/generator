import { getDownloadWorker } from '@/helpers/DownloadWorker'
import { jsonOk } from '@/utils/Json'

export function GET(): Response {
  const worker = getDownloadWorker()
  return jsonOk({ data: worker.listJobs() })
}
