import type { ComponentPropsWithRef, ReactElement } from 'react'
import Link from 'next/link'
import styles from './Button.module.css'

interface ActionStyleProps {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'small' | 'medium'
  fullWidth?: boolean
}

export type ButtonProps = ComponentPropsWithRef<'button'> &
  ActionStyleProps & {
    busy?: boolean
  }

export type ButtonLinkProps = ComponentPropsWithRef<typeof Link> &
  ActionStyleProps

export type ButtonAnchorProps = ComponentPropsWithRef<'a'> & ActionStyleProps

function actionClassName({
  className,
  variant,
  size,
  fullWidth,
}: ActionStyleProps & { className?: string }): string {
  return [styles.action, className].filter(Boolean).join(' ')
}

export function Button({
  children,
  className,
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  busy = false,
  disabled,
  type = 'button',
  'aria-busy': ariaBusy,
  ...props
}: ButtonProps): ReactElement {
  return (
    <button
      {...props}
      className={actionClassName({ className, variant, size, fullWidth })}
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth || undefined}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || ariaBusy}
    >
      {busy && <span className={styles.spinner} aria-hidden='true' />}
      {children}
    </button>
  )
}

export function ButtonLink({
  children,
  className,
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  ...props
}: ButtonLinkProps): ReactElement {
  return (
    <Link
      {...props}
      className={actionClassName({ className, variant, size, fullWidth })}
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth || undefined}
    >
      {children}
    </Link>
  )
}

/** Plain <a> for downloads / non-App-Router URLs (avoids Next Link prefetch). */
export function ButtonAnchor({
  children,
  className,
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  ...props
}: ButtonAnchorProps): ReactElement {
  return (
    <a
      {...props}
      className={actionClassName({ className, variant, size, fullWidth })}
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth || undefined}
    >
      {children}
    </a>
  )
}
