import type { ReactElement } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import styles from '../train/page.module.css'

export default function Page(): ReactElement {
  return (
    <div className={styles.page}>
      <h1>Outputs</h1>
      <p>
        Kohya outputs browser comes with the train plan. Files will live under{' '}
        <code className='mono'>/data/output</code>.
      </p>
      <ButtonLink href='/' variant='secondary'>
        Back to library
      </ButtonLink>
    </div>
  )
}
