import { z } from 'zod'

export const TrainStatusSchema = z.enum([
  'idle',
  'starting',
  'running',
  'stopping',
  'completed',
  'failed',
  'cancelled',
])

export const StartTrainBodySchema = z.object({
  checkpointId: z.string().trim().min(1),
  datasetId: z.string().trim().min(1),
  outputName: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+$/, 'outputName must be alphanumeric/._-'),
  trainBatchSize: z.number().int().min(1).max(8).nullish(),
  maxTrainEpochs: z.number().int().min(1).max(200).nullish(),
  networkDim: z.number().int().min(1).max(128).nullish(),
  networkAlpha: z.number().int().min(1).max(128).nullish(),
  learningRate: z.number().positive().max(1).nullish(),
  resolution: z.number().int().min(512).max(1536).nullish(),
})

export const TrainJobSchema = z.object({
  id: z.string().min(1),
  status: TrainStatusSchema,
  checkpointId: z.string().min(1),
  checkpointPath: z.string().min(1),
  datasetId: z.string().min(1),
  datasetPath: z.string().min(1),
  outputName: z.string().min(1),
  outputDir: z.string().min(1),
  trainBatchSize: z.number().int().positive(),
  maxTrainEpochs: z.number().int().positive(),
  networkDim: z.number().int().positive(),
  networkAlpha: z.number().int().positive(),
  learningRate: z.number().positive(),
  resolution: z.number().int().positive(),
  pid: z.number().int().positive().nullish(),
  exitCode: z.number().int().nullish(),
  error: z.string().nullish(),
  logTail: z.array(z.string()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export const TrainLogEventSchema = z.object({
  type: z.enum(['log', 'status']),
  line: z.string().nullish(),
  job: TrainJobSchema,
})

export const OutputFileSchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  mtime: z.string().datetime(),
})

export type TrainStatus = z.infer<typeof TrainStatusSchema>
export type StartTrainBody = z.infer<typeof StartTrainBodySchema>
export type TrainJob = z.infer<typeof TrainJobSchema>
export type TrainLogEvent = z.infer<typeof TrainLogEventSchema>
export type OutputFile = z.infer<typeof OutputFileSchema>
