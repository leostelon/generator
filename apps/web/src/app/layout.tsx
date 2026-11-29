import type { Metadata, Viewport } from 'next'
import type { ReactElement, ReactNode } from 'react'
import { AppShell } from '@/components/shell/AppShell'
import { THEME } from '@/theme/Config'
import { plexMono, plexSans } from '@/theme/Fonts'
import '@/theme/Tokens.css'
import '@/theme/Foundation.css'

export const metadata: Metadata = {
  title: 'generator — model shelf',
  description: 'Download and manage SDXL checkpoints and LoRAs on this GPU box.',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    shortcut: '/favicon.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
}

export default function RootLayout({
  children,
}: {
  children: ReactNode
}): ReactElement {
  return (
    <html
      lang='en'
      data-theme={THEME.name}
      className={`${plexSans.variable} ${plexMono.variable}`}
    >
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
