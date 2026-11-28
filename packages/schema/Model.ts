import { z } from 'zod'

export const ModelKindSchema = z.enum(['checkpoint', 'lora'])

export const ModelSourceKindSchema = z.enum([
  'huggingface',
  'civitai',
  'url',
  'upload',
  'catalog',
])

export const DownloadJobStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
])

export const ModelSchema = z.object({
  id: z.string().min(1),
  kind: ModelKindSchema,
  name: z.string().min(1),
  displayName: z.string().min(1),
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  mtime: z.string().datetime(),
  sourceUrl: z.string().nullish(),
  notes: z.string().nullish(),
  trigger: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
})

export const ModelMetaSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1).nullish(),
  kind: ModelKindSchema.nullish(),
  notes: z.string().nullish(),
  trigger: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  sourceUrl: z.string().nullish(),
  filename: z.string().min(1),
  relativePath: z.string().min(1),
})

export const UpdateModelBodySchema = z.object({
  displayName: z.string().trim().min(1).max(200).nullish(),
  kind: ModelKindSchema.nullish(),
  notes: z.string().trim().max(4000).nullish(),
  trigger: z.string().trim().max(200).nullish(),
  tags: z.array(z.string().trim().min(1).max(64)).max(32).nullish(),
  renameTo: z.string().trim().min(1).max(200).nullish(),
})

export const DownloadRequestSchema = z.object({
  source: z.string().trim().min(1).nullish(),
  url: z.string().trim().url().nullish(),
  repoId: z.string().trim().min(1).nullish(),
  filename: z.string().trim().min(1).nullish(),
  kind: ModelKindSchema,
  destName: z.string().trim().min(1).max(200).nullish(),
  catalogId: z.string().trim().min(1).nullish(),
  replaceModelId: z.string().trim().min(1).nullish(),
})

export const CatalogPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  kind: ModelKindSchema,
  source: ModelSourceKindSchema,
  url: z.string().url(),
  filename: z.string().min(1),
  repoId: z.string().nullish(),
  approximateBytes: z.number().int().positive().nullish(),
})

export const DownloadJobSchema = z.object({
  id: z.string().min(1),
  status: DownloadJobStatusSchema,
  kind: ModelKindSchema,
  destName: z.string().min(1),
  sourceUrl: z.string().min(1),
  bytesReceived: z.number().int().nonnegative(),
  bytesTotal: z.number().int().nonnegative().nullish(),
  speedBytesPerSec: z.number().nonnegative().nullish(),
  error: z.string().nullish(),
  modelId: z.string().nullish(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type ModelKind = z.infer<typeof ModelKindSchema>
export type ModelSourceKind = z.infer<typeof ModelSourceKindSchema>
export type DownloadJobStatus = z.infer<typeof DownloadJobStatusSchema>
export type Model = z.infer<typeof ModelSchema>
export type ModelMeta = z.infer<typeof ModelMetaSchema>
export type UpdateModelBody = z.infer<typeof UpdateModelBodySchema>
export type DownloadRequest = z.infer<typeof DownloadRequestSchema>
export type CatalogPreset = z.infer<typeof CatalogPresetSchema>
export type DownloadJob = z.infer<typeof DownloadJobSchema>
