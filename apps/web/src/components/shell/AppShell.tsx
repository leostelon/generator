'use client'

import type { ReactElement, ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import styles from './AppShell.module.css'

const NAV = [
  { href: '/', label: 'Library' },
  { href: '/get', label: 'Get models' },
  { href: '/datasets', label: 'Datasets' },
  { href: '/jobs', label: 'Jobs' },
  { href: '/train', label: 'Train' },
  { href: '/outputs', label: 'Outputs' },
] as const

export function AppShell({ children }: { children: ReactNode }): ReactElement {
  const pathname = usePathname()

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link href='/' className={styles.brand}>
          <span className={styles.mark}>G</span>
          <span className={styles.brandText}>
            <strong>generator</strong>
            <em>model shelf</em>
          </span>
        </Link>
        <nav className={styles.nav} aria-label='Primary'>
          {NAV.map((item): ReactElement => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={styles.navLink}
                data-active={active || undefined}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  )
}
