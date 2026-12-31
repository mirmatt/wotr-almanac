// Extracts the stat modifiers a spell's text states explicitly, e.g.
//   "grants a +4 enhancement bonus to Strength, adding the usual benefits to melee attack rolls"
//   -> [{ stat: 'Strength', type: 'enhancement', value: '+4', sign: 1 }]
// Only stats named as the target of a bonus/penalty are recorded: the "usual benefits"
// that follow from them (attack and damage from Strength...) are not.

export const BONUS_TYPES = [
  'alchemical', 'armor', 'circumstance', 'competence', 'deflection', 'dodge', 'enhancement', 'inherent',
  'insight', 'luck', 'morale', 'natural armor', 'profane', 'racial', 'resistance', 'sacred', 'shield', 'size', 'trait',
]
const TYPE_RE = new RegExp(`\\b(${BONUS_TYPES.join('|')})\\b`)
// "<type> bonus" (or "<type> penalty"), the type naming the kind of bonus, not its target
const TYPED_BONUS_RE = new RegExp(`\\b(${BONUS_TYPES.join('|')}) (bonus|penalty)(es|ies)?\\b`)

// Stat names, matched against the target of a modifier. Order matters for display only.
const STATS = [
  ['Natural armor', /natural armor/],
  ['AC', /\bac\b|armor class|(?<!natural )\barmor\b(?! check)|\bshield\b/],
  ['Attack', /\battacks?\b|attack rolls?|to[- ]hit/],
  ['Damage', /damage rolls?|weapon damage|\b(on|to) damage\b|^\s*damage\s*$/],
  ['Saves', /(?<!(fortitude|reflex|will) )\b(saves|saving throws?|save)\b(?! dc)/],
  ['Fortitude', /fortitude/],
  ['Reflex', /reflex/],
  ['Will', /\bwill\b/],
  ['Strength', /strength|\bstr\b/],
  ['Dexterity', /dexterity|\bdex\b/],
  ['Constitution', /constitution|\bcon\b/],
  ['Intelligence', /intelligence|\bint\b/],
  ['Wisdom', /wisdom|\bwis\b/],
  ['Charisma', /charisma|\bcha\b/],
  ['Ability scores', /ability scores|all abilit/],
  ['Ability checks', /ability checks?/],
  ['Skills', /skill|perception|stealth|persuasion|mobility|athletics|trickery|knowledge|lore\b|use magic device|intimidat|diplomacy|bluff/],
  ['Speed', /speed|movement/],
  ['Initiative', /initiative/],
  ['CMB', /\bcmb\b|combat maneuver (bonus|checks?)|maneuver checks?/],
  ['CMD', /\bcmd\b|combat maneuver defen[cs]e/],
  ['Caster level', /caster level/],
  ['Concentration', /concentration/],
  ['Spell DC', /\bdcs?\b|difficulty class/],
  ['Critical', /critical/],
  ['Spell resistance', /spell resistance/],
]

export const STAT_NAMES = STATS.map(([n]) => n)

const ABILITY = '(strength|dexterity|constitution|intelligence|wisdom|charisma)'

function statsOf(raw) {
  const phrase = raw
    // "Constitution damage" is a hit to Constitution, not damage
    .replace(new RegExp(`${ABILITY} (damage|drain)`, 'g'), '$1')
    // "Strength checks" are ability checks, not the Strength score
    .replace(new RegExp(`${ABILITY} checks?`, 'g'), 'ability checks')
    // a modifier's target ends where its conditions begin
    // "equal to 1/2 your caster level" is the size of the bonus, not its target
    .replace(/equal to [^,;]*?(caster level|character level|hit dice|\bhd\b|modifier)/g, '')
    .split(/\b(against|when|if|until|that|which|made by|made to|for every|per|equal to)\b/)[0]
  const out = []
  for (const [name, re] of STATS) if (re.test(phrase)) out.push(name)
  // "Strength" inside "Strength-based skill checks" is not a Strength bonus
  if (/(strength|dexterity|constitution|intelligence|wisdom|charisma)-(based|related)/.test(phrase)) {
    return out.filter((s) => !['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'].includes(s))
  }
  return out
}

// A list continuation ("Dexterity", "and weapon damage rolls") starts with a stat word.
const CONTINUATION =
  /^(on |to |in )?(the |your |its |their |all )?(melee |ranged |touch |weapon |base |existing )*(natural armor|ac\b|armor class|attack|damage|sav|fortitude|reflex|will\b|strength|dexterity|constitution|intelligence|wisdom|charisma|str\b|dex\b|con\b|int\b|wis\b|cha\b|ability|skill|perception|stealth|persuasion|mobility|athletics|trickery|knowledge|lore|speed|initiative|cmb|cmd|combat maneuver|caster level|concentration|critical|spell resistance)/

const ANCHOR = /[+\-−–]\s?\d+|\bbonus(es)?\b|\bpenalt(y|ies)\b|\bdrops? to\b|\b(increases?|improves?)\b[^.]{0,40}?\bby \d|\b(strength|dexterity|constitution|intelligence|wisdom|charisma) (damage|drain)\b/
// Sentences that talk about bonuses without granting them.
const SKIP_SENTENCE = /stack|doesn't apply|does not apply|successful (fortitude|reflex|will)? ?sav|instead of|in place of/
const SKIP_SEGMENT = /\blos(e|es|t|ing)\b|\bdeni|if any|\bunlike\b|\bwithout\b|no armor check|\bnot\b|n't\b|cannot|penalty on (its|their|the) sav/

const NEGATIVE = /penalt|(^|[^\w+])[-−–]\s?\d|drops? to|(strength|dexterity|constitution|intelligence|wisdom|charisma|ability) (damage|drain)|reduc|decreas/

/** @returns {{stat: string, type: string | null, value: string | null, sign: 1 | -1}[]} */
export function parseModifiers(text) {
  const out = []
  const sentences = text
    .toLowerCase()
    .replace(/base attack bonus/g, 'bab')
    .replace(/\b(except|so) that\b/g, '')
    .split(/(?<=[.;!])\s+|\n+/)

  // State carries across sentence breaks: the wiki sometimes breaks a list with a stray period.
  let current = null // the modifier a list continuation inherits
  let lastStats = [] // for "a -1 penalty on such rolls"
  let pending = [] // stats named just before a verb anchor: "Int and Cha drop to 1"
  for (const sentence of sentences) {
    if (SKIP_SENTENCE.test(sentence)) {
      current = null
      continue
    }
    // Split into list items, keeping parentheses together: "+30 speed (enhancement bonus, up to ...)"
    const segments = splitOutsideParens(sentence)
    for (const raw of segments) {
      const seg = raw
        // limits and scaling are not targets: "(maximum +6)", "for every three caster levels you have"
        .replace(/\((at least|max|maximum|up to|to a maximum|minimum)[^)]*\)/g, '')
        .replace(/(for every|per) (\w+ )?(caster )?levels?( you have)?/g, '')
        .replace(/at (\d+\w*|\w+) (caster )?level/g, '')
        .trim()
      if (!seg) continue
      if (SKIP_SEGMENT.test(seg)) {
        current = null
        continue
      }
      if (ANCHOR.test(seg)) {
        const sign = NEGATIVE.test(seg) ? -1 : 1
        const value =
          seg.match(/(?<![\dd])[+\-−–]\s?\d+/)?.[0].replace(/[−–]/, '-').replace(/\s/g, '') ??
          (seg.match(/\bby (\d+)/) ? '+' + seg.match(/\bby (\d+)/)[1] : null)
        // type: "<type> bonus", or "(dodge)" after the stat, as in "+1 AC (Dodge)"
        const typed = seg.match(TYPED_BONUS_RE)
        const paren = seg.match(/\(([^)]*)\)/)?.[1]
        let type = typed?.[1] ?? (paren && !/^\d/.test(paren) ? paren.match(TYPE_RE)?.[1] : null) ?? null
        // the target is what is left once the type and the parenthesis are removed
        let target = seg.replace(/\([^)]*\)/g, '')
        if (typed) target = target.replace(typed[0], '')
        if (/(increases?|improves?)\b[^.]{0,40}?\bby \d/.test(target)) target = target.replace(/\bby \d.*$/, '')
        if (/drops? to/.test(target)) target = target.split(/drops? to/)[0]
        let stats = statsOf(target.replace(/[+\-−–]\s?\d+(-foot)?/g, ''))
        if (/drops? to|(increases?|improves?)\b[^.]{0,40}?\bby \d/.test(seg)) stats = [...new Set([...pending, ...stats])]
        if (/such rolls|the same|these rolls/.test(target)) stats = lastStats
        if (!stats.length && ['natural armor', 'armor', 'shield', 'deflection', 'dodge'].includes(type)) stats = ['AC']
        if (type === 'natural armor' && stats.includes('Natural armor') && !typed) type = null
        // "...on attack and damage rolls of +1": the value belongs to the modifier being listed
        if (!type && current && sign === current.sign && CONTINUATION.test(seg)) type = current.type
        if (!type && value && sign > 0) type = 'untyped'
        if (!type && /\bbonus\b/.test(seg) && sign > 0) type = 'untyped'
        for (const stat of stats) out.push({ stat, type: sign > 0 ? type : null, value, sign })
        current = stats.length ? { type: sign > 0 ? type : null, value, sign } : null
        if (stats.length) lastStats = stats
        pending = []
      } else if (current && CONTINUATION.test(seg)) {
        const stats = statsOf(seg)
        for (const stat of stats) out.push({ stat, ...current })
        lastStats = [...lastStats, ...stats]
      } else {
        current = null
        // remember stat names in short phrases, for a verb anchor that may follow
        pending = seg.split(/\s+/).length <= 5 ? statsOf(seg) : []
      }
    }
  }
  return dedupe(out)
}

function splitOutsideParens(s) {
  const parts = []
  let depth = 0
  let buf = ''
  const tokens = s.split(/(\(|\)|,|;|\band\b|\bor\b|\bplus\b|\bwhile\b|\bbut\b)/)
  for (const tok of tokens) {
    if (tok === '(') depth++
    if (tok === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && /^(,|;|and|or|plus|while|but)$/.test(tok)) {
      parts.push(buf)
      buf = ''
    } else buf += tok
  }
  parts.push(buf)
  return parts
}

function dedupe(all) {
  // a stat with a named bonus type also stated untyped (e.g. in the short summary) is the same bonus
  const mods = all.filter(
    (m) => (m.type && m.type !== 'untyped') || !all.some((o) => o.stat === m.stat && o.sign === m.sign && o.type && o.type !== 'untyped'),
  )
  const seen = new Map()
  for (const m of mods) {
    const key = `${m.stat}|${m.sign}|${m.type ?? ''}`
    const prev = seen.get(key)
    // keep the version that carries a value
    if (!prev || (!prev.value && m.value)) seen.set(key, m)
  }
  return [...seen.values()]
}

// Effects that are granted outright rather than as a +N bonus.
const GRANTED = [
  ['Temp HP', /temporary hit points?/],
  ['Damage reduction', /damage reduction|\bdr \d+\/|\bdr\/\w/],
  ['Energy resistance', /resist(ance)? (\d+ )?(to|against) (fire|cold|acid|electricity|sonic|energy)|energy resistance|resistance to (fire|cold|acid|electricity|sonic)|resist energy/],
  ['Spell resistance', /(gains?|grants?|has) spell resistance|spell resistance (equal to|of) \d|\bsr (equal|of)/],
  ['Concealment', /concealment|miss chance/],
  ['Immunity', /immun(e|ity) to/],
  ['Fast healing', /fast healing/],
  ['Regeneration', /regeneration/],
  ['Extra attack', /extra attack|additional attack/],
  ['Invisibility', /(becomes?|turns?|is|are|remains?) invisible|invisibility/],
  ['Size', /size category|size increases|grows? (in size|larger)/],
]

/** Granted effects named in sentences that are not negated. */
export function grantedEffects(text) {
  const out = new Set()
  for (const s of text.toLowerCase().split(/(?<=[.;!])\s+|\n+/)) {
    if (/\bnot\b|cannot|can't|\blose|\bloses|unless|ignore|negates? (the )?(target|creature)'?s?/.test(s)) continue
    for (const [name, re] of GRANTED) {
      // a weapon that bypasses damage reduction does not grant any
      if (name === 'Damage reduction' && /bypass|overcom/.test(s)) continue
      if (re.test(s)) out.add(name)
    }
  }
  return [...out]
}
