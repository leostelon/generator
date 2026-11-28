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
