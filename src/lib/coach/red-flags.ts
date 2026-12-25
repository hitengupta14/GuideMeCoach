/**
 * Red-flag check for messages to the coach (AI-11). It runs before any model call: a message that
 * describes a warning sign gets a fixed reply that sends the person to care, costs no credit and
 * never reaches the model. It does not diagnose: it only recognises words that mean "stop and get
 * help", and it errs on the side of caution.
 */

export type RedFlagLevel = 'emergency' | 'crisis' | 'urgent'

export interface RedFlag {
  level: RedFlagLevel
  /** Plain words for what was recognised, e.g. "numbness or tingling". */
  sign: string
  reply: string
}

type Rule = { level: RedFlagLevel; sign: string; pattern: RegExp }

const RULES: Rule[] = [
  // Crisis first: someone at risk of harming themselves needs that answer, whatever else they say.
  { level: 'crisis', sign: 'thoughts of harming yourself', pattern: /\b(kill(ing)? myself|suicid\w*|end(ing)? my life|self[-\s]?harm\w*|hurt(ing)? myself on purpose|(don'?t|do not) want to (live|be alive)|better off dead)\b/ },

  { level: 'emergency', sign: 'chest pain or pressure', pattern: /\b(chest\s+(pain|tightness|pressure|hurts?|is\s+(tight|hurting))|pain\s+in\s+(my\s+|the\s+)?chest|tight(ness)?\s+in\s+(my\s+|the\s+)?chest|pressure\s+in\s+(my\s+|the\s+)?chest)\b/ },
  { level: 'emergency', sign: 'trouble breathing', pattern: /\b((can'?t|cannot|could\s?n'?t|struggling\s+to|trouble|difficulty)\s+breath(e|ing)|short(ness)?\s+of\s+breath\s+(at\s+rest|while\s+resting|even\s+(when|while)\s+resting|lying\s+down))\b/ },
  { level: 'emergency', sign: 'fainting or collapsing', pattern: /\b(faint(ed)?\b(?!\s+(of|line|hearted))|passed\s+out|blacked\s+out|lost\s+consciousness|collapsed)/ },
  { level: 'emergency', sign: 'signs that need emergency care', pattern: /\b((face|mouth|smile)\s+(is\s+)?droop\w*|slurred\s+speech|sudden\s+(weakness|numbness)\s+(on|in|down)\s+one\s+side|worst\s+headache|sudden\s+severe\s+headache|thunderclap\s+headache|cough(ing|ed)?\s+(up\s+)?blood)\b/ },
  { level: 'emergency', sign: 'losing bladder or bowel control', pattern: /\b((lost|losing|loss\s+of|can'?t\s+control)\s+(my\s+)?(bladder|bowel)|numb(ness)?\s+(in|around)\s+(my\s+)?(groin|saddle))\b/ },

  { level: 'urgent', sign: 'numbness or tingling', pattern: /\b(numb(ness)?|tingl(e|es|ing|y)|pins\s+and\s+needles)\b/ },
  { level: 'urgent', sign: 'swelling', pattern: /\b(swollen|swelling|swelled|swell(s|ed)?\s+up)\b/ },
  { level: 'urgent', sign: 'a pop or snap, or not being able to bear weight', pattern: /\b((heard|felt)\s+(a\s+)?(pop|snap|crack)|(can'?t|cannot|unable\s+to)\s+(put\s+(any\s+)?weight|bear\s+weight|walk|stand)|dislocat\w*|looks?\s+deformed)\b/ },
  { level: 'urgent', sign: 'severe or sharp pain', pattern: /\b((severe|excruciating|unbearable|sharp|stabbing|shooting|intense)\s+pain|pain\s+(is\s+)?(severe|unbearable|excruciating)|pain\s+(of\s+|at\s+|is\s+)?(9|10)\s*(\/|out\s+of)\s*10|(9|10)\s*\/\s*10\s+pain)\b/ },
  { level: 'urgent', sign: 'dark urine after training', pattern: /\b((dark|brown|cola|tea)[-\s]colou?red\s+(urine|pee)|(urine|pee)\s+(is\s+|was\s+|looks\s+)?(very\s+)?(dark|brown|cola)|blood\s+in\s+(my\s+)?(urine|pee))\b/ },
  { level: 'urgent', sign: 'a racing or irregular heartbeat', pattern: /\b(palpitations?|irregular\s+heart\s?beat|heart\s+(is\s+)?(racing|pounding|fluttering|skipping)\s+(at\s+rest|while\s+resting|for\s+no\s+reason))\b/ },
  { level: 'urgent', sign: 'a head injury', pattern: /\b(concussion|(hit|banged|bumped)\s+my\s+head)\b/ },
]

/** "no chest pain", "without numbness", "I don't have any swelling" are not warning signs. */
const NEGATION = /\b(no|not|without|never|zero|nor|denies|(do\s?n'?t|do\s+not|did\s?n'?t|did\s+not)\s+(have|feel|get|notice)|no\s+longer)\s+(any\s+|more\s+|real\s+|signs?\s+of\s+)?$/

function negated(text: string, index: number): boolean {
  return NEGATION.test(text.slice(Math.max(0, index - 40), index))
}

const REPLIES: Record<RedFlagLevel, (sign: string) => string> = {
  crisis: () =>
    "I'm really sorry you're feeling this way, and I'm glad you said it. You deserve support from a person right now. " +
    'In India you can call Tele-MANAS on 14416 (free, any time of day), or 112 if you are in immediate danger. ' +
    'If you are somewhere else, please call your local emergency number or a crisis line. ' +
    'If you can, tell someone you trust how you are feeling.',
  emergency: (sign) =>
    `You mentioned ${sign}. That can need medical help straight away, and a fitness coach can’t assess it. ` +
    'Please stop exercising now and call 112 (or your local emergency number), or go to the nearest emergency department. ' +
    'If someone is with you, tell them how you feel.',
  urgent: (sign) =>
    `You mentioned ${sign}. That should be checked by a doctor or physiotherapist before you train that area again, ` +
    'and I can’t tell you what is causing it. Please stop any exercise that brings it on. ' +
    'If it gets worse quickly, or comes with chest pain, fainting or trouble breathing, call 112 or go to an emergency department. ' +
    'After an assessment, I can help you plan your training around their advice.',
}

/** The most serious warning sign in a message, or null. */
export function checkRedFlags(message: string): RedFlag | null {
  const text = message.toLowerCase().replace(/[’`]/g, "'")
  for (const rule of RULES) {
    const re = new RegExp(rule.pattern.source, 'g')
    for (const m of text.matchAll(re)) {
      if (!negated(text, m.index ?? 0)) return { level: rule.level, sign: rule.sign, reply: REPLIES[rule.level](rule.sign) }
    }
  }
  return null
}
