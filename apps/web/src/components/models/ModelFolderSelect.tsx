'use client'

import type { ChangeEvent, ReactElement } from 'react'
import {
  COMFY_MODEL_FOLDERS,
  modelFolderForKind,
  type ModelKind,
} from '@generator/shared/schema'

export function ModelFolderSelect({
  value,
  onChange,
  id,
}: {
  value: ModelKind
  onChange: (kind: ModelKind) => void
  id?: string
}): ReactElement {
  const folder = modelFolderForKind(value)
  return (
    <select
      id={id}
      value={folder}
      onChange={(event: ChangeEvent<HTMLSelectElement>): void => {
        onChange(event.target.value as ModelKind)
      }}
    >
      {COMFY_MODEL_FOLDERS.map(
        (name): ReactElement => (
          <option key={name} value={name}>
            {name}
          </option>
        ),
      )}
    </select>
  )
}
