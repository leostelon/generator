import { resolve } from 'node:path'
import type { NextConfig } from 'next'

const outputFileTracingRoot = resolve(import.meta.dirname, '../..')

const nextConfig: NextConfig = {
  agentRules: false,
  output: 'standalone',
  outputFileTracingRoot,
  transpilePackages: ['@generator/shared'],
  serverExternalPackages: [],
}

export default nextConfig
