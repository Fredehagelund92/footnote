/*
  The language some words are written in, by their small words (FR-719.9): Ask answers in the
  language of the person's latest message, and the answer check flags a paragraph written in
  another. Only the languages Ask is seen drifting into are told apart, and only when the words
  say so plainly; quoted titles, marks and numbers say nothing, so they are left out first.
*/

/** The small words that tell a language, a few dozen each: none is a name Ask writes. */
const WORDS: Record<string, readonly string[]> = {
  English:
    'the and of to is are in that it for with on as was not this be have by which from you has there what no nothing were their only about'.split(
      ' ',
    ),
  German:
    'der die das und ist nicht ein eine mit für auf den dem sich auch es sind wird zu von im wurde kein keine nur über bei wie oder noch'.split(
      ' ',
    ),
  French:
    'le la les et est des une un pour dans que qui pas sur avec du sont au aux ce il elle ne rien plus été'.split(
      ' ',
    ),
  Spanish:
    'el los las y es que una para con por del se está son al lo como pero nada sin fue'.split(' '),
  Dutch: 'de het en van een niet op met voor dat zijn die te aan wordt geen ook nog bij als'.split(
    ' ',
  ),
  Danish: 'og er det at en til af på med ikke for den som har var der et kan ingen også fra'.split(
    ' ',
  ),
  Norwegian:
    'og er det at en til av på med ikke for den som har var der et kan ingen også fra ble'.split(
      ' ',
    ),
  Swedish:
    'och är det att en till av på med inte för den som har var där ett kan ingen också från blev'.split(
      ' ',
    ),
  Italian: 'il la e è di che non per con una un sono del della gli le si nel anche ma'.split(' '),
}
/** Languages close enough that their small words cannot tell them apart: one is as good as the other. */
const KIN = [new Set(['Danish', 'Norwegian'])]

/** Words in quotes (a title), marks in brackets and numbers: none tells a language. */
const NOT_SAID = /“[^”\n]*”|"[^"\n]*"|\[[^\]\n]*\]|\d[\d,.:]*/g

/**
 * The language the words are plainly written in, or null when they are too few or too mixed to
 * say: the language whose small words they use most, at least `least` times and twice as often as
 * any other that is not its kin.
 */
export function languageOf(text: string, least = 3): string | null {
  const words = text
    .replace(NOT_SAID, ' ')
    .toLowerCase()
    .split(/[^\p{L}']+/u)
    .filter(Boolean)
  const scores = Object.entries(WORDS)
    .map(([language, small]) => ({
      language,
      score: words.filter((w) => small.includes(w)).length,
    }))
    .sort((a, b) => b.score - a.score)
  const [top, ...rest] = scores
  if (!top || top.score < least) return null
  const kin = (a: string, b: string) => KIN.some((k) => k.has(a) && k.has(b))
  const next = rest.find((r) => !kin(r.language, top.language))
  return !next || top.score >= next.score * 2 ? top.language : null
}

/** Whether two languages are the same as far as the small words can tell. */
export const sameLanguage = (a: string, b: string) =>
  a === b || KIN.some((k) => k.has(a) && k.has(b))
