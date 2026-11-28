import { z } from 'zod'

/** ComfyUI `models/` subfolders (Manager sidebar order). */
export const COMFY_MODEL_FOLDERS = [
  'checkpoints',
  'loras',
  'vae',
  'text_encoders',
  'diffusion_models',
  'clip_vision',
  'style_models',
  'embeddings',
  'diffusers',
  'vae_approx',
  'controlnet',
  'gligen',
  'upscale_models',
  'latent_upscale_models',
  'datasets',
  'hypernetworks',
  'photomaker',
  'classifiers',
  'model_patches',
  'audio_encoders',
  'background_removal',
  'frame_interpolation',
  'geometry_estimation',
  'optical_flow',
] as const

export const ComfyModelFolderSchema = z.enum(COMFY_MODEL_FOLDERS)

/** Legacy singular kinds stored in older meta — normalize to folder names. */
export const LegacyModelKindSchema = z.enum(['checkpoint', 'lora'])

export const ModelKindSchema = z.enum([
  ...COMFY_MODEL_FOLDERS,
  ...LegacyModelKindSchema.options,
])

export const ModelSourceKindSchema = z.enum([
  'huggingface',
  'civitai',
  'url',
  'local_upload',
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
  replaceModelId: z.string().trim().min(1).nullish(),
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

export type ComfyModelFolder = z.infer<typeof ComfyModelFolderSchema>
export type ModelKind = z.infer<typeof ModelKindSchema>
export type ModelSourceKind = z.infer<typeof ModelSourceKindSchema>
export type DownloadJobStatus = z.infer<typeof DownloadJobStatusSchema>
export type Model = z.infer<typeof ModelSchema>
export type ModelMeta = z.infer<typeof ModelMetaSchema>
export type UpdateModelBody = z.infer<typeof UpdateModelBodySchema>
export type DownloadRequest = z.infer<typeof DownloadRequestSchema>
export type DownloadJob = z.infer<typeof DownloadJobSchema>

/** Map kind (including legacy aliases) to the on-disk ComfyUI folder name. */
export function modelFolderForKind(kind: ModelKind): ComfyModelFolder {
  switch (kind) {
    case 'checkpoint':
      return 'checkpoints'
    case 'lora':
      return 'loras'
    case 'checkpoints':
    case 'loras':
    case 'vae':
    case 'text_encoders':
    case 'diffusion_models':
    case 'clip_vision':
    case 'style_models':
    case 'embeddings':
    case 'diffusers':
    case 'vae_approx':
    case 'controlnet':
    case 'gligen':
    case 'upscale_models':
    case 'latent_upscale_models':
    case 'datasets':
    case 'hypernetworks':
    case 'photomaker':
    case 'classifiers':
    case 'model_patches':
    case 'audio_encoders':
    case 'background_removal':
    case 'frame_interpolation':
    case 'geometry_estimation':
    case 'optical_flow':
      return kind
  }
}

export function isCheckpointKind(kind: ModelKind): boolean {
  switch (kind) {
    case 'checkpoint':
    case 'checkpoints':
      return true
    case 'lora':
    case 'loras':
    case 'vae':
    case 'text_encoders':
    case 'diffusion_models':
    case 'clip_vision':
    case 'style_models':
    case 'embeddings':
    case 'diffusers':
    case 'vae_approx':
    case 'controlnet':
    case 'gligen':
    case 'upscale_models':
    case 'latent_upscale_models':
    case 'datasets':
    case 'hypernetworks':
    case 'photomaker':
    case 'classifiers':
    case 'model_patches':
    case 'audio_encoders':
    case 'background_removal':
    case 'frame_interpolation':
    case 'geometry_estimation':
    case 'optical_flow':
      return false
  }
}

export function isLoraKind(kind: ModelKind): boolean {
  switch (kind) {
    case 'lora':
    case 'loras':
      return true
    case 'checkpoint':
    case 'checkpoints':
    case 'vae':
    case 'text_encoders':
    case 'diffusion_models':
    case 'clip_vision':
    case 'style_models':
    case 'embeddings':
    case 'diffusers':
    case 'vae_approx':
    case 'controlnet':
    case 'gligen':
    case 'upscale_models':
    case 'latent_upscale_models':
    case 'datasets':
    case 'hypernetworks':
    case 'photomaker':
    case 'classifiers':
    case 'model_patches':
    case 'audio_encoders':
    case 'background_removal':
    case 'frame_interpolation':
    case 'geometry_estimation':
    case 'optical_flow':
      return false
  }
}
