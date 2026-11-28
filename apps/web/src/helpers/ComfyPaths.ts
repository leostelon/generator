import 'server-only'

import {
  access,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { COMFYUI_DIR, DATA_ROOT } from '@/config/Env'
import { COMFY_MODEL_FOLDERS } from '@generator/shared/schema'
import { joinUnder } from '@/helpers/DataRoot'

const GENERATOR_BLOCK_START = '# BEGIN generator-managed'
const GENERATOR_BLOCK_END = '# END generator-managed'

/**
 * Point ComfyUI at DATA_ROOT models via extra_model_paths.yaml and by
 * replacing Comfy's model dirs with symlinks into DATA_ROOT.
 * Also registers output/ so trained LoRAs show up without a copy step.
 */
export async function syncComfyModelPaths(): Promise<void> {
  const comfyDir = await resolveComfyDir()
  if (!comfyDir) {
    return
  }

  const output = joinUnder(DATA_ROOT, 'output')
  await mkdir(output, { recursive: true })

  await Promise.all([
    ...COMFY_MODEL_FOLDERS.map(async (folder): Promise<void> => {
      const target = joinUnder(DATA_ROOT, 'models', folder)
      await mkdir(target, { recursive: true })
      await replaceDirWithSymlink(
        target,
        join(/* turbopackIgnore: true */ comfyDir, 'models', folder),
      )
    }),
    writeExtraModelPaths(comfyDir),
  ])
}

async function resolveComfyDir(): Promise<string | null> {
  const candidates = [COMFYUI_DIR, resolve(homedir(), 'ComfyUI')]
  for (const candidate of candidates) {
    if (!candidate) {
      continue
    }
    try {
      await access(candidate)
      return candidate
    } catch {
      continue
    }
  }
  return null
}

async function writeExtraModelPaths(comfyDir: string): Promise<void> {
  const configPath = join(
    /* turbopackIgnore: true */ comfyDir,
    'extra_model_paths.yaml',
  )
  const folderLines = COMFY_MODEL_FOLDERS.flatMap((folder): string[] => {
    if (folder === 'loras') {
      // Multiline: installed Library LoRAs + train Outputs folder.
      return ['  loras: |', '    models/loras/', '    output/']
    }
    return [`  ${folder}: models/${folder}/`]
  })
  const block = [
    GENERATOR_BLOCK_START,
    'generator:',
    '  is_default: true',
    `  base_path: ${yamlString(DATA_ROOT)}`,
    ...folderLines,
    GENERATOR_BLOCK_END,
    '',
  ].join('\n')

  let existing: string
  try {
    existing = await readFile(configPath, 'utf8')
  } catch {
    existing = ''
  }

  const next = upsertGeneratorBlock(existing, block)
  if (next !== existing) {
    await writeFile(configPath, next, 'utf8')
  }
}

async function replaceDirWithSymlink(
  target: string,
  link: string,
): Promise<void> {
  await mkdir(dirname(link), { recursive: true })

  try {
    const stats = await lstat(link)
    if (stats.isSymbolicLink()) {
      await rm(link, { force: true })
    } else if (stats.isDirectory()) {
      await mergeDirectoryIntoTarget(link, target)
      await rm(link, { recursive: true, force: true })
    } else {
      await rm(link, { force: true })
    }
  } catch {
    // link does not exist yet
  }

  await symlink(target, link)
}

async function mergeDirectoryIntoTarget(
  source: string,
  target: string,
): Promise<void> {
  await mkdir(target, { recursive: true })
  const entries = await readdir(source)
  for (const entry of entries) {
    const from = join(/* turbopackIgnore: true */ source, entry)
    const to = join(/* turbopackIgnore: true */ target, entry)
    try {
      await access(to)
    } catch {
      await rename(from, to)
    }
  }
}

function upsertGeneratorBlock(existing: string, block: string): string {
  const start = existing.indexOf(GENERATOR_BLOCK_START)
  const end = existing.indexOf(GENERATOR_BLOCK_END)
  if (start >= 0 && end > start) {
    const afterEnd = end + GENERATOR_BLOCK_END.length
    const before = existing.slice(0, start).trimEnd()
    const after = existing.slice(afterEnd).replace(/^\r?\n/, '')
    const parts = [before, block.trimEnd(), after.trimStart()].filter(
      (part): boolean => part.length > 0,
    )
    return `${parts.join('\n\n')}\n`
  }
  if (existing.trim().length === 0) {
    return block
  }
  return `${existing.trimEnd()}\n\n${block}`
}

function yamlString(value: string): string {
  if (
    /[:#{}[\],&*?|>!%@`]/.test(value) ||
    value.includes("'") ||
    value.includes('"')
  ) {
    return JSON.stringify(value)
  }
  return value
}
