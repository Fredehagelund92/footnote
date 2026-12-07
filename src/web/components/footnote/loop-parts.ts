import { toast } from '@/lib/toast'
import {
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  AtSignIcon,
  BellIcon,
  BookOpenIcon,
  BotIcon,
  CalendarClockIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  CircleStopIcon,
  ClockIcon,
  FlagIcon,
  FolderIcon,
  GitPullRequestArrowIcon,
  GlobeIcon,
  InboxIcon,
  LayersIcon,
  PencilIcon,
  PlugIcon,
  RefreshCwIcon,
  SearchIcon,
  SigmaIcon,
  SplitIcon,
  TableIcon,
  TagIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  UsersIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PersonAvatar } from '@/components/footnote/bits'
import { NameCard } from '@/components/footnote/name-card'
import { FoldTrigger } from '@/components/footnote/fold'
import { kindIcons } from '@/components/footnote/kind-icons'
import { ReadingLine } from '@/components/footnote/reading'
import { WorkingMark } from '@/components/footnote/working-mark'
import { DefinitionHelp, StateHelp } from '@/components/footnote/state-help'
import { useWrite } from '@/api/queries'
import { PRODUCT } from '@/lib/brand'
import { useDefinitions } from '@/lib/definitions'
import { docHref, docTitle } from '@/lib/doc-links'
import { closeDock, handToWritingHelp, openDock, openFromButton, useDock } from '@/lib/dock'
import { open as openOverlay } from '@/lib/events'
import { ANSWER_LINES } from '@/lib/help-content'
import { href } from '@/lib/router'
import { answerKey, keepShown, useReportSent } from '@/lib/shown-answers'
import { chipTone, domainHue } from '@/lib/tones'
import { cn } from '@/lib/utils'
import { useDomains, useFacts, useMe, usePeople } from '@/lib/workspace'
import { useReadAhead, useReadCitedAhead } from '@/lib/read-ahead'
import { askedOf, searchWordsOf } from '@/model/ask'
import { isLive } from '@/model/ask-turn'

/**
 * What Ask's loop answer (loop-answer.tsx) uses of Ask, handed to it by Ask, as the records answer
 * is given its parts (records-parts.ts). The answer loads on its own, with the first loop answer;
 * were it to import these itself, the bundler would split the code Ask shares with it into more
 * chunks that Ask's first load then fetches too. Ask adds its own answer actions (answer.tsx).
 */
export const loopParts = {
  toast,
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  AtSignIcon,
  BellIcon,
  BookOpenIcon,
  BotIcon,
  CalendarClockIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  CircleStopIcon,
  ClockIcon,
  FlagIcon,
  FolderIcon,
  GitPullRequestArrowIcon,
  GlobeIcon,
  InboxIcon,
  LayersIcon,
  PencilIcon,
  PlugIcon,
  RefreshCwIcon,
  SearchIcon,
  SigmaIcon,
  SplitIcon,
  TableIcon,
  TagIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  UsersIcon,
  Button,
  Collapsible,
  CollapsibleContent,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  PersonAvatar,
  NameCard,
  FoldTrigger,
  kindIcons,
  ReadingLine,
  WorkingMark,
  DefinitionHelp,
  StateHelp,
  useWrite,
  PRODUCT,
  useDefinitions,
  docHref,
  docTitle,
  openDock,
  openFromButton,
  closeDock,
  useDock,
  handToWritingHelp,
  openOverlay,
  useReadAhead,
  useReadCitedAhead,
  ANSWER_LINES,
  href,
  answerKey,
  keepShown,
  useReportSent,
  chipTone,
  domainHue,
  cn,
  useDomains,
  useFacts,
  useMe,
  usePeople,
  askedOf,
  searchWordsOf,
  isLive,
}
export type LoopPartsOfAsk = typeof loopParts
