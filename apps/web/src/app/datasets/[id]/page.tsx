import type { ReactElement } from 'react'
import { DatasetDetail } from '@/components/datasets/DatasetDetail'

type PageProps = {
  params: Promise<{ id: string }>
}

export default async function Page({ params }: PageProps): Promise<ReactElement> {
  const { id } = await params
  return <DatasetDetail id={id} />
}
