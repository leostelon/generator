import type { ReactElement } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import styles from './page.module.css'

export default function Page(): ReactElement {
  return (
    <div className={styles.page}>
      <h1>Train</h1>
      <p>
        Training UI lands with the train plan. Base model dropdown will read
        checkpoints from this library.
      </p>
      <ButtonLink href='/' variant='secondary'>
        Back to library
      </ButtonLink>
    </div>
  )
}
