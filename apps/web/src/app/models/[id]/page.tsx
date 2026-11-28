import type { ReactElement } from 'react'
import { ModelDetail } from '@/components/models/ModelDetail'

type PageProps = {
  params: Promise<{ id: string }>
}

export default async function Page({ params }: PageProps): Promise<ReactElement> {
  const { id } = await params
  return <ModelDetail id={id} />
}
