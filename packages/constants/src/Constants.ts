export const BYTES_PER_GIB = 1024 ** 3

export const DOWNLOAD_HEADROOM_BYTES = 2 * BYTES_PER_GIB

export const MAX_DOWNLOAD_CONCURRENCY = 1

export const MODEL_FILE_EXTENSIONS = [
  '.safetensors',
  '.ckpt',
  '.pt',
  '.pth',
  '.bin',
] as const

export const DEFAULT_TRAIN_BATCH_SIZE = 1
export const DEFAULT_TRAIN_EPOCHS = 10
export const DEFAULT_NETWORK_DIM = 16
export const DEFAULT_NETWORK_ALPHA = 16
export const DEFAULT_LEARNING_RATE = 1e-4
export const DEFAULT_TRAIN_RESOLUTION = 1024
export const TRAIN_LOG_TAIL_MAX = 400
