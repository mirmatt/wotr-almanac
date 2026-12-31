// Turns the wiki's free-form values ("1 round / level.", "Reflex Half.", "All craetures
// within a 30 foto burst...") into one spelling per meaning, so columns can be filtered and
// compared. Every function returns null (or []) for a value it does not recognise, which
// also discards values the wiki put in the wrong slot.

const NUM = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', ten: '10' }

// ------------------------------------------------------------------ name
const SMALL_WORDS = /^(of|the|and|from|to|in|with|for)$/i
const SUFFIXES = 'Greater|Lesser|Mass|Communal'
const RENAMES = {
  'Greater Command': 'Command, Greater',
  'Greater Invisibility': 'Invisibility, Greater',
  'Greater Magic Weapon': 'Magic Weapon, Greater',
}

/** Title case, with variants written as "Heroism, Greater". */
export function normalizeName(raw) {
  const name = raw
    .replace(/，/g, ', ')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w, i) => (i && SMALL_WORDS.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ')
    .replace(new RegExp(`^([^,]+) (${SUFFIXES})$`), '$1, $2')
  return RENAMES[name] ?? name
}

// ------------------------------------------------------------------ duration
const DURATION_RE = /(\d+(?:d\d+(?:\+\d+)?)?)\s*(round|minute|hour|day)s?\.?(?:\s*(?:\/|per)\s*(\d)?\s*(?:caster )?levels?)?/

function durationPart(s) {
  if (/instant/.test(s)) return 'Instantaneous'
  if (/perman/.test(s)) return 'Permanent'
  if (s.includes(' + ')) {
    const parts = s.split(' + ').map(durationPart)
    return parts.every(Boolean) ? parts.join(' + ') : null
  }
  const m = s.match(DURATION_RE)
  if (!m) return null
  const perLevel = /level/.test(m[0]) ? (m[3] ? `/${m[3]} levels` : '/level') : ''
  return `${m[1]} ${m[2]}${m[1] === '1' ? '' : 's'}${perLevel}`
}

/** "1 round /level or 1 round; see text" -> ["1 round/level", "1 round"] */
export function normalizeDuration(raw) {
  if (!raw) return []
  const s = raw
    .toLowerCase()
    .replace(/\b(lvl|leve)\b/g, 'level')
    .replace(/\bred (?=\w+ levels)/g, 'per ')
    .replace(/\b(one|two|three|four|five|six|ten)\b/g, (w) => NUM[w])
    // the Fandom wiki's shorthands: "one round * (caster level / 5)", "1r/l", "24h"
    .replace(/\*\s*\(?caster level\s*\/\s*(\d)\)?/g, '/ $1 levels')
    .replace(/\*\s*caster level/g, '/ level')
    .replace(/^\s*caster level\s*\/\s*(\d)/, '1 round / $1 levels')
    .replace(/^\s*rounds (?=per)/, '1 round ')
    .replace(/(\d+)r\/l\b/g, '$1 round/level')
    .replace(/(\d+)h\b/g, '$1 hours')
    .replace(/\([^)]*\)/g, '')
  if (/^\s*vari(es|able)|or more rounds|based on|mythic rank/.test(s)) return ['Varies']
  const parts = s.split(/\bor\b/).map(durationPart).filter(Boolean)
  if (parts.length) return [...new Set(parts)]
  return /^\s*see (text|spell)/.test(s) ? ['Varies'] : []
}

// ------------------------------------------------------------------ saving throw
const SAVE_TYPES = ['Fortitude', 'Reflex', 'Will']

/** "Reflex halves damage and Will negates fear" -> "Reflex half, Will negates" */
export function normalizeSave(raw, eachRound = false) {
  if (!raw) return null
  const out = []
  const text = raw.toLowerCase().replace(/\bfort\b/g, 'fortitude').replace(/\brelax\b/g, 'reflex')
  for (const clause of text.split(/,|;|\band\b|\bthen\b/)) {
    const type = SAVE_TYPES.find((t) => new RegExp(`\\b${t}\\b`, 'i').test(clause))
    if (!type) continue
    // a save that negates only one of the effects is a partial save
    const outcome = /hal(f|ves)/.test(clause)
      ? 'half'
      : /partial|reduces|blinding only|negates (the )?(stun|stagger)/.test(clause)
        ? 'partial'
        : 'negates'
    out.push(`${type} ${outcome}`)
  }
  if (!out.length) return null
  const note = /used to damage/.test(text) ? ' (if used to damage)' : eachRound || /each round/.test(text) ? ' (each round)' : ''
  return [...new Set(out)].join(', ') + note
}

export const saveTypes = (save) => {
  const types = SAVE_TYPES.filter((t) => save?.includes(t))
  return types.length ? types : ['None']
}

/** Some durations carry the save: "1 round/level, can save each round". */
export const savesEachRound = (duration) => /save each round/i.test(duration ?? '')

// ------------------------------------------------------------------ simple enumerations
/** Whether the target's spell resistance applies. */
export function normalizeSpellResistance(raw) {
  const s = (raw ?? '').toLowerCase()
  // "Not affected / Affected" is the page template, never filled in
  if (/not affected\s*\/\s*affected/.test(s)) return null
  if (/not affected/.test(s)) return 'No'
  return /affected/.test(s) ? 'Yes' : null
}

export function normalizeCastingTime(raw) {
  const s = (raw ?? '').toLowerCase()
  if (/full.?round/.test(s)) return 'Full-round action'
  if (/swift/.test(s)) return 'Swift action'
  if (/free action/.test(s)) return 'Free action'
  return /sta\w+ action/.test(s) ? 'Standard action' : null
}

// ------------------------------------------------------------------ target / area
/**
 * Reads the targeting sentence into { area, areaKind, who }:
 * "All craetures within a 5 foot burst, centered on target point within long range."
 *  -> "All creatures within a 5-foot burst, centered on a target point within long range", "Area 5 ft"
 */
export function normalizeArea(raw) {
  const s = (raw ?? '').toLowerCase().replace(/\s+/g, ' ')
  const range = s.match(/\b(touch|close|medium|long|any)\b(?= (range|image))/)?.[1]
  const within = range ? ` within ${range} range` : ''
  const all = s.match(/\ball (allies|enemies|cr\w+)/)?.[1]
  if (all) {
    const who = /^cr/.test(all) ? 'creatures' : all
    const ft = s.match(/(\d+)[ -]?(?:foot|foto|feet|ft|for)\b/)?.[1]
    if (!ft) return null
    if (/\bcone\b/.test(s)) return { area: `All ${who} within a ${ft}-foot cone`, areaKind: `Cone ${ft} ft`, who }
    if (/\bline\b/.test(s)) return { area: `All ${who} along a ${ft}-foot line`, areaKind: `Line ${ft} ft`, who }
    const center = /on caster/.test(s) ? 'the caster' : /target (point|opint)/.test(s) ? `a target point${within}` : `a target creature${within}`
    return { area: `All ${who} within a ${ft}-foot burst, centered on ${center}`, areaKind: `Area ${ft} ft`, who }
  }
  if (/target point/.test(s)) return { area: `Target point${within}`, areaKind: 'Point', who: null }
  if (/\bonc?e\b/.test(s) && /cr\w*tures?|target|enemy/.test(s)) {
    const who = /fr\w+dly/.test(s) ? 'friendly creature' : /enm?e?my/.test(s) ? 'enemy creature' : 'creature'
    return { area: `One ${who}${within}`, areaKind: 'Single target', who: null }
  }
  if (/^personal/.test(s)) return { area: 'Personal', areaKind: 'Self', who: null }
  return null
}

// ------------------------------------------------------------------ free text
/** The wiki has escaped line breaks ("\n") and ones that lost their backslash ("enemies.nThe"). */
export const fixLineBreaks = (t) => t.replace(/\\n/g, '\n').replace(/([.!?])n(?=[A-Z])/g, '$1\n')

export const capitalize = (s) => s && s[0].toUpperCase() + s.slice(1)
