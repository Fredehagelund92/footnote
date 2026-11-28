import { useQuery } from '@tanstack/react-query'
import { toast } from '@/lib/toast'
import { toApiError } from '@/api/errors'
import { namesQuery, useWrite } from '@/api/queries'
import {
  ArrowRightIcon,
  CircleDotIcon,
  LayersIcon,
  LockIcon,
  SearchIcon,
  SparklesIcon,
  TriangleAlertIcon,
  UserIcon,
} from '@/components/icons'
import { DockFrame, DockMissing, DockWaiting } from '@/components/dock'
import { TypeTile } from '@/components/footnote/definition'
import { MeaningWords } from '@/components/footnote/family-meaning'
import {
  PeekAttention,
  PeekBand,
  PeekBands,
  PeekDetails,
  PeekFact,
  PeekFacts,
  PeekLabel,
  PeekTitle,
} from '@/components/footnote/peek'
import { SourceText } from '@/components/footnote/source-text'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { conversionLines, familyBy } from '@/lib/definitions'
import { closeDock } from '@/lib/dock'
import { useReported } from '@/lib/reported'
import { href } from '@/lib/router'
import { useOnline } from '@/lib/send'
import { cn } from '@/lib/utils'
import { useDomains, useMe } from '@/lib/workspace'

// What a family's parts in a definition's quick view and a suggested family's panel use of the app
// (family-peek.tsx, suggested-family-peek.tsx), handed to them as their parts. They load when one first opens; were
// they to import these themselves, the bundler would split the code the first load shares with
// them into more chunks the first load then fetches too. Everything here is on the first load.

export const familyParts = {
  useQuery,
  toast,
  toApiError,
  namesQuery,
  useWrite,
  ArrowRightIcon,
  CircleDotIcon,
  LayersIcon,
  LockIcon,
  SearchIcon,
  SparklesIcon,
  TriangleAlertIcon,
  UserIcon,
  DockFrame,
  DockMissing,
  DockWaiting,
  TypeTile,
  MeaningWords,
  PeekAttention,
  PeekBand,
  PeekBands,
  PeekDetails,
  PeekFact,
  PeekFacts,
  PeekLabel,
  PeekTitle,
  SourceText,
  Button,
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  conversionLines,
  familyBy,
  closeDock,
  useReported,
  href,
  useOnline,
  cn,
  useDomains,
  useMe,
}
export type FamilyParts = typeof familyParts
