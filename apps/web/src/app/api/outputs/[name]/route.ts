import { getOutputFile } from '@/helpers/Outputs'
import { jsonError } from '@/utils/Json'

type RouteContext = {
  params: Promise<{ name: string }>
}

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  try {
    const { name } = await context.params
    const decoded = decodeURIComponent(name)
    const result = await getOutputFile(decoded)
    if (!result) {
      return jsonError('Output not found', 404)
    }
    return new Response(result.stream, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${result.file.name}"`,
        'Content-Length': String(result.file.size),
      },
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to download output'
    return jsonError(message, 400)
  }
}
