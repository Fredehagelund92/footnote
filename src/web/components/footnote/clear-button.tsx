import type * as React from 'react'
import { CLEAR_KEYS } from '@/lib/clear-filters'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * A button that clears what narrows a list, with Shift and Esc (lib/clear-filters.ts) in its
 * tooltip and said to a screen reader. `tip` says what the key clears when it is more than the
 * button does.
 */
export function ClearButton({
  tip,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { tip?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-keyshortcuts={CLEAR_KEYS} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {tip ?? children} <Kbd>⇧Esc</Kbd>
      </TooltipContent>
    </Tooltip>
  )
}
