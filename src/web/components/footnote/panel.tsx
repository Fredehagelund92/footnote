import * as React from 'react'
import { PanelRightOpenIcon, XIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import { takeDockFocus } from '@/lib/dock'
import { useToastFloor } from '@/lib/toast-floor'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// Every right-hand panel has one anatomy: a title bar (the bar's height, its title, its own actions
// and a way to close it), one scrolling body, and a footer for the actions that must stay in reach.
// The body is the panel's only scroller; the bar and the footer never scroll away.

export function Panel({
  title,
  quietTitle,
  leading,
  back,
  actions,
  onClose,
  closeLabel = 'Close the panel',
  footer,
  label,
  waiting,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode
  /** A peek names what it is quietly in the bar; its own title is in the body, once. */
  quietTitle?: boolean
  /** Before the title: a phone's back arrow. */
  leading?: React.ReactNode
  /** Under the bar, above the body: the way back to the panel this one was reached from. */
  back?: React.ReactNode
  actions?: React.ReactNode
  onClose?: () => void
  closeLabel?: string
  /** Stays under the body: the decision, the primary actions. */
  footer?: React.ReactNode
  /** The region's name, when the title isn't plain text. */
  label?: string
  /** A frame held while its content loads: it leaves the focus hand-off to the panel that replaces it. */
  waiting?: boolean
  children: React.ReactNode
  className?: string
  /** On the scrolling body only: the bar and the footer stay as they are. */
  bodyClassName?: string
}) {
  const heading = React.useRef<HTMLHeadingElement>(null)
  const floor = useToastFloor<HTMLDivElement>()
  // Opened from a list row by the keyboard, or by a link in the panel before it, the panel takes
  // focus on its title. While its code loads it takes the focus only when nothing has it (the link
  // pressed is gone), so Escape and H work at once; a panel that waits again keeps its own.
  React.useEffect(() => {
    const lost = !document.activeElement || document.activeElement === document.body
    if (waiting && !lost) return
    if (takeDockFocus(waiting)) heading.current?.focus({ preventScroll: true })
  }, [waiting])
  return (
    <section
      aria-label={label ?? (typeof title === 'string' ? title : 'Side panel')}
      className={cn('@container flex h-full min-h-0 flex-col bg-background', className)}
    >
      <div className="flex h-bar shrink-0 items-center gap-1 border-b px-2 md:px-4">
        {leading}
        <h2
          ref={heading}
          tabIndex={-1}
          className={cn(
            'min-w-0 flex-1 truncate px-1 text-sm font-medium outline-none',
            quietTitle && 'text-sm font-normal text-muted-foreground',
          )}
        >
          {title}
        </h2>
        {actions}
        {onClose && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="ghost" size="icon" aria-label={closeLabel} onClick={onClose} />
              }
            >
              <XIcon />
            </TooltipTrigger>
            <TooltipContent>{closeLabel}</TooltipContent>
          </Tooltip>
        )}
      </div>
      {back}
      <div
        data-slot="panel-body"
        className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', bodyClassName)}
      >
        {children}
      </div>
      {footer && (
        <div ref={floor} className="shrink-0 border-t bg-background">
          {footer}
        </div>
      )}
    </section>
  )
}

/**
 * A group inside a panel body that folds to its heading, so a long block (a preview) can step
 * aside and the next one (the decisions) comes into view. One row: title, a muted count, chevron.
 */
export function PanelGroup({
  title,
  count,
  description,
  defaultOpen = true,
  children,
  className,
}: {
  title: string
  count?: number
  description?: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      render={<section className={cn('border-b last:border-b-0', className)} />}
    >
      <h3>
        <FoldTrigger
          label={
            <>
              {title}
              {count !== undefined && (
                <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
                  {count}
                </span>
              )}
            </>
          }
          // The chevron sits under the bar's close button.
          className="px-4 md:pr-6"
        />
      </h3>
      <CollapsibleContent keepMounted>
        <div className="px-4 pb-4">
          {description && <p className="mb-3 text-sm text-muted-foreground">{description}</p>}
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A folded panel's rail: one button that opens it again, where the panel's close was. */
export function PanelRail({ label, onShow }: { label: string; onShow: () => void }) {
  return (
    <div className="flex h-full flex-col items-center pt-1.5">
      <Tooltip>
        <TooltipTrigger
          render={<Button variant="ghost" size="icon-lg" aria-label={label} onClick={onShow} />}
        >
          <PanelRightOpenIcon />
        </TooltipTrigger>
        <TooltipContent side="left">{label}</TooltipContent>
      </Tooltip>
    </div>
  )
}
