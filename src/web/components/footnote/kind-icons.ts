import {
  RouteIcon,
  RulerIcon,
  TrendingUpDownIcon,
  TriangleAlertIcon,
  ZapIcon,
  type LucideIcon,
} from '@/components/icons'
import type { Kind } from '@/model/items'

/**
 * A context item's kind as an icon, the same in lists, mentions and the picker. A Rule is a ruler:
 * a fixed measure for reading the numbers. The bulb it replaced said "an idea", which a rule is not.
 * A Driver says which way one metric moves another.
 */
export const kindIcons: Record<Kind, LucideIcon> = {
  event: ZapIcon,
  issue: TriangleAlertIcon,
  note: RulerIcon,
  guide: RouteIcon,
  driver: TrendingUpDownIcon,
}
