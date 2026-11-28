import { z } from 'zod'

export const DatasetFileKindSchema = z.enum(['image', 'caption', 'other'])

export const DatasetFileSchema = z.object({
  name: z.string().min(1),
  size: z.number().int().nonnegative(),
  kind: DatasetFileKindSchema,
})

export const DatasetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  imageCount: z.number().int().nonnegative(),
  captionedImageCount: z.number().int().nonnegative(),
  size: z.number().int().nonnegative(),
  mtime: z.string().datetime(),
  notes: z.string().nullish(),
  repeats: z.number().int().min(1).max(1000),
  hasCaptions: z.boolean(),
})

export const DatasetDetailSchema = DatasetSchema.extend({
  files: z.array(DatasetFileSchema),
})

export const DatasetMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  notes: z.string().nullish(),
  repeats: z.number().int().min(1).max(1000),
  folderName: z.string().min(1),
  relativePath: z.string().min(1),
})

export const UpdateDatasetBodySchema = z.object({
  name: z.string().trim().min(1).max(120).nullish(),
  notes: z.string().trim().max(4000).nullish(),
  repeats: z.number().int().min(1).max(1000).nullish(),
})

export type DatasetFileKind = z.infer<typeof DatasetFileKindSchema>
export type DatasetFile = z.infer<typeof DatasetFileSchema>
export type Dataset = z.infer<typeof DatasetSchema>
export type DatasetDetail = z.infer<typeof DatasetDetailSchema>
export type DatasetMeta = z.infer<typeof DatasetMetaSchema>
export type UpdateDatasetBody = z.infer<typeof UpdateDatasetBodySchema>
