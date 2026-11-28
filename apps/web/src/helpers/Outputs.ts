import 'server-only'

import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { Readable } from 'node:stream'
import type { List, OutputFile } from '@generator/shared/schema'
import { ensureDataLayout, getDataPaths, joinUnder } from '@/helpers/DataRoot'

export async function listOutputs(): Promise<List<OutputFile>> {
  const paths = await ensureDataLayout()
  let entries: string[]
  try {
    entries = await readdir(paths.output)
  } catch {
    return { limit: 1, offset: 0, data: [] }
  }

  const data: OutputFile[] = []
  for (const entry of entries) {
    if (!entry.toLowerCase().endsWith('.safetensors')) {
      continue
    }
    const absolutePath = joinUnder(paths.output, entry)
    const fileStat = await stat(absolutePath)
    if (!fileStat.isFile()) {
      continue
    }
    data.push({
      name: entry,
      path: absolutePath,
      size: fileStat.size,
      mtime: fileStat.mtime.toISOString(),
    })
  }

  data.sort((a, b): number => b.mtime.localeCompare(a.mtime))
  return {
    limit: data.length || 1,
    offset: 0,
    data,
  }
}

export async function getOutputFile(
  name: string,
): Promise<{ file: OutputFile; stream: ReadableStream } | null> {
  const safe = basename(name)
  if (safe !== name || safe.includes('..')) {
    throw new Error('Invalid output name')
  }
  if (!safe.toLowerCase().endsWith('.safetensors')) {
    throw new Error('Only .safetensors outputs can be downloaded')
  }

  const paths = getDataPaths()
  const absolutePath = joinUnder(paths.output, safe)
  try {
    const fileStat = await stat(absolutePath)
    if (!fileStat.isFile()) {
      return null
    }
    const nodeStream = createReadStream(absolutePath)
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream
    return {
      file: {
        name: safe,
        path: absolutePath,
        size: fileStat.size,
        mtime: fileStat.mtime.toISOString(),
      },
      stream: webStream,
    }
  } catch {
    return null
  }
}
