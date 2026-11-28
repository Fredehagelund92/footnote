import * as React from 'react'
import { DockFrame, DockMissing, DockWaiting } from '@/components/dock'
import { familyParts } from '@/components/footnote/family-parts'
import { useGlossary } from '@/lib/definitions'

// The definition quick view: the definition's page in the panel's width (definition-panel.tsx),
// loaded when one first opens. Here only what the first load needs to say there is none.

const DefinitionPanel = React.lazy(() => import('@/components/footnote/definition-panel'))

export function DefinitionPeek({ name }: { name: string }) {
  const glossary = useGlossary()
  const d = glossary.find(name)
  if (!d)
    return (
      <DockFrame title="Definition">
        <DockMissing>
          There is no definition by this name. It may have been renamed; search Definitions for it.
        </DockMissing>
      </DockFrame>
    )
  return (
    <React.Suspense fallback={<DockWaiting title="Definition" />}>
      <DefinitionPanel key={d.name} d={d} parts={familyParts} />
    </React.Suspense>
  )
}
