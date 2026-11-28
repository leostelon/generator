import type { NextRequest } from 'next/server'
import { uploadDataset } from '@/helpers/Datasets'
import { jsonError, jsonOk } from '@/utils/Json'

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const form = await request.formData()
    const nameValue = form.get('name')
    const repeatsValue = form.get('repeats')
    const notesValue = form.get('notes')
    const zipValue = form.get('zip')

    if (typeof nameValue !== 'string' || nameValue.trim().length === 0) {
      return jsonError('name is required')
    }

    const repeats =
      typeof repeatsValue === 'string' && repeatsValue.trim().length > 0
        ? Number(repeatsValue)
        : 10
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 1000) {
      return jsonError('repeats must be an integer from 1 to 1000')
    }

    const notes =
      typeof notesValue === 'string' && notesValue.trim().length > 0
        ? notesValue.trim()
        : null

    const zip = zipValue instanceof File && zipValue.size > 0 ? zipValue : null
    const files: File[] = []
    for (const value of form.getAll('files')) {
      if (value instanceof File && value.size > 0) {
        files.push(value)
      }
    }

    if (!zip && files.length === 0) {
      return jsonError('Provide a zip and/or image files')
    }

    const dataset = await uploadDataset({
      name: nameValue.trim(),
      repeats,
      notes,
      zip,
      files,
    })
    return jsonOk(dataset, 201)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Dataset upload failed'
    return jsonError(message, 400)
  }
}
