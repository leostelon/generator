import 'server-only'

import { statfs } from 'node:fs/promises'
import { DOWNLOAD_HEADROOM_BYTES } from '@generator/shared/constants'
import { getDataPaths } from '@/helpers/DataRoot'

export async function assertEnoughDiskSpace(
  requiredBytes: number | null,
): Promise<void> {
  const paths = getDataPaths()
  const stats = await statfs(paths.root)
  const freeBytes = stats.bavail * stats.bsize
  const estimated = requiredBytes ?? 0
  const need =
    estimated > 0 ? estimated + DOWNLOAD_HEADROOM_BYTES : DOWNLOAD_HEADROOM_BYTES
  if (freeBytes < need) {
    throw new Error(
      `Not enough free disk space (need ~${formatGib(need)}, have ${formatGib(freeBytes)})`,
    )
  }
}

function formatGib(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`
}
