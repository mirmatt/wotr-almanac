// Derives the almanac fields from a scraped spell: which groups it belongs to
// (buff/debuff/control/heal/damage/summon) and the per-group columns.
// These are keyword heuristics over the wiki text; scripts/data/overrides.json
// corrects the spells they get wrong.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { grantedEffects, parseModifiers } from './modifiers.mjs'
import { capitalize } from './normalize.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
export const OVERRIDES = JSON.parse(readFileSync(path.resolve(here, '..', 'data', 'overrides.json'), 'utf8'))

// ------------------------------------------------------------------ descriptors
const DESCRIPTORS = {
  acid: 'Acid', air: 'Air', chaos: 'Chaos', charm: 'Charm', charmed: 'Charm', cold: 'Cold',
  compulsion: 'Compulsion', cure: 'Cure', curse: 'Curse', darkness: 'Darkness', death: 'Death',
  disease: 'Disease', earth: 'Earth', electricity: 'Electricity', emotion: 'Emotion', evil: 'Evil',
  fear: 'Fear', fire: 'Fire', force: 'Force', good: 'Good', law: 'Law', light: 'Light',
  'mind-affecting': 'Mind-Affecting', 'mind affecting': 'Mind-Affecting', 'mind-affection': 'Mind-Affecting',
  'movement impairing': 'Movement Impairing', 'negative emotion': 'Negative Emotion', pain: 'Pain',
  poison: 'Poison', polymorph: 'Polymorph', shadow: 'Shadow', sight: 'Sight', sleep: 'Sleep',
  sonic: 'Sonic', summoning: 'Summoning', water: 'Water',
}

export function normalizeDescriptors(list) {
  const out = new Set()
  for (const raw of list.flatMap((d) => d.split('\n'))) {
    const d = DESCRIPTORS[raw.trim().replace(/\.$/, '').toLowerCase()]
    if (d) out.add(d)
  }
  return [...out].sort()
}

// ------------------------------------------------------------------ text helpers
const sentences = (t) => t.split(/(?<=[.;!])\s+|\n+/).filter(Boolean)

// ------------------------------------------------------------------ conditions
// Conditions a spell can inflict, and whether they take a creature out of the fight
// (control) or just weaken it (debuff).
const CONDITIONS = [
  ['Paralyzed', /paraly[sz]/, 'control'],
  ['Stunned', /\bstun(ned|s)?\b/, 'control'],
  ['Dazed', /\bdazed?\b(?! by)|takes? no actions/, 'control'],
  ['Prone', /\bprone\b|knock(s|ed)? (them |it |targets? |enemies )?(down|over)|knocked down/, 'control'],
  ['Entangled', /entangle/, 'control'],
  ['Grappled', /grappl|\bpinned\b/, 'control'],
  ['Nauseated', /nauseat/, 'control'],
  ['Confused', /confus|turn on each other|attack (the )?nearest (creature|target)/, 'control'],
  ['Frightened', /frighten/, 'control'],
  ['Panicked', /panick/, 'control'],
  ['Cowering', /cower/, 'control'],
  ['Asleep', /\basleep\b|\bfalls? asleep|magical slumber|unconscious/, 'control'],
  ['Helpless', /helpless/, 'control'],
  ['Dominated', /dominat/, 'control'],
  ['Charmed', /\bcharm(ed|s)?\b/, 'control'],
  ['Petrified', /petrif|turn(s|ed)? (in)?to stone/, 'control'],
  ['Staggered', /stagger/, 'control'],
  ['Slowed', /\bslow(ed|s)?\b(?! fall)|\bslow\b/, 'control'],
  ['Fascinated', /fascinat/, 'control'],
  ['Immobilized', /immobil|can(no|')t move|unable to move|cannot move/, 'control'],
  ['Difficult terrain', /difficult terrain/, 'control'],
  ['Pushed', /push(es|ed)? (back|away)|knockback|pushback/, 'control'],
  ['Banished', /banish|send(s)? .* back to (its|their) home plane/, 'control'],
  ['Blinded', /\bblind(ed|s|ness)?\b/, 'control'],
  ['Shaken', /\bshaken\b/, 'debuff'],
  ['Sickened', /sicken/, 'debuff'],
  ['Fatigued', /fatigue/, 'debuff'],
  ['Exhausted', /exhaust/, 'debuff'],
  ['Dazzled', /dazzle/, 'debuff'],
  ['Deafened', /deaf/, 'debuff'],
  ['Flat-footed', /flat-footed|loses? (its |their )?dexterity bonus/, 'debuff'],
  ['Negative levels', /negative levels?/, 'debuff'],
  ['Ability damage', /(strength|dexterity|constitution|intelligence|wisdom|charisma|ability) (damage|drain)|points? of (strength|dexterity|constitution|intelligence|wisdom|charisma) damage/, 'debuff'],
  ['Cursed', /\bcurse[ds]?\b/, 'debuff'],
  ['Death', /\bslays?\b|instantly (kills?|dies?|killed|slain|destroyed)|\bdies\b(?! within)|death effect|immediately destroyed|snuffs out/, 'control'],
]

// ------------------------------------------------------------------ damage
const DAMAGE_TYPES = [
  ['Fire', /fire|flame|burn/], ['Cold', /cold|frost|ice\b/], ['Acid', /acid/],
  ['Electricity', /electric|lightning|shock/], ['Sonic', /sonic|thunder/], ['Force', /force/],
  ['Negative energy', /negative/], ['Positive energy', /positive/],
  ['Unholy', /unholy/], ['Holy', /^holy|divine/], ['Bludgeoning', /bludgeon/], ['Piercing', /piercing/],
  ['Slashing', /slashing/], ['Physical', /physical/], ['Untyped', /untyped/],
]

function damageTypesIn(text, descriptors) {
  const out = new Set()
  for (const m of text.matchAll(/(\b[\w-]+(?: energy)?)\s+damage/g)) {
    for (const [name, re] of DAMAGE_TYPES) if (re.test(m[1])) out.add(name)
  }
  for (const d of descriptors) {
    if (['Fire', 'Cold', 'Acid', 'Electricity', 'Sonic', 'Force'].includes(d)) out.add(d)
  }
  if (!out.size && /negative energy/.test(text)) out.add('Negative energy')
  if (!out.size && /positive energy/.test(text)) out.add('Positive energy')
  if (!out.size) out.add('Untyped')
  return [...out]
}

const NUM_WORDS = { two: 2, three: 3, four: 4, five: 5 }
const PER_LEVELS = '(?:per|for every|for each) (?:(two|three|four|five|\\d) )?(?:caster )?levels?'
const perCL = (n) => `/${n ? (NUM_WORDS[n] ?? n) + ' ' : ''}CL`

/**
 * Find a dice expression in a sentence mentioning `keyword` and return a compact
 * amount such as "1d6/CL (max 10d6)" or "1d8 +1/CL (max +5)".
 */
function amountNear(text, keyword) {
  for (const s of sentences(text)) {
    if (!keyword.test(s)) continue
    const dice =
      s.match(/(\d+d\d+)(\s*[+-]\s*\d+(?!\s*(?:points?\s*)?per))?/) ??
      s.match(/(\d+)()(?=\s*(?:points?|hit points|hp)\b)/)
    if (dice) {
      const rest = s.slice(dice.index + dice[0].length, dice.index + dice[0].length + 110)
      let out = dice[1] + (dice[2] ? dice[2].replace(/\s+/g, '') : '')
      const plusPer = rest.match(new RegExp(`^[^.()]{0,40}?(?:\\+|plus)\\s*(\\d+)\\s*(?:\\w+\\s+)?(?:(?:points?|damage)\\s*)*${PER_LEVELS}`))
      const plusLevel = /^[^.()]{0,12}?(?:\+|plus)\s*(?:your )?caster level/.test(rest)
      const per = rest.match(new RegExp(`^[^.()]{0,60}?\\b${PER_LEVELS}`))
      if (plusPer) out += ` +${plusPer[1]}${perCL(plusPer[2])}`
      else if (plusLevel) out += ' +1/CL'
      else if (per) out += perCL(per[1])
      const max = rest.match(/\((?:to a )?(?:max(?:imum|\.)?|up to)\s*(?:of\s*)?([^)]*)\)/)
      if (max) out += ` (max ${max[1].replace(/\s*(points?|damage|hit points|at|caster level).*$/, '').trim()})`
      return out
    }
  }
  return null
}

// ------------------------------------------------------------------ heal effects
const HEAL_EFFECTS = [
  ['Heal HP', /\b(cures?|heals?|healed( for)?|healing|restores?) (\d|up to|a number|all|hit points|damage|the target|living|wounds|\w+ hit points)|regain(s)? \S+ hit points|\bhit points? (are )?restored|wipe away injury/],
  ['Fast healing', /fast healing/],
  ['Regeneration', /regenerat/],
  ['Remove poison', /(neutraliz|remov|cure|purg|detoxif)\w* (all )?(the )?(\w+ )?(poison|venom|toxin)/],
  ['Remove disease', /(remov|cure|purg)\w* (all )?(the )?(\w+ )?disease/],
  ['Remove curse', /remov\w* (all )?(the )?curse|break(s)? (the )?curse/],
  ['Remove fear', /remov\w* (the )?fear|suppress\w* (any )?fear/],
  ['Remove blindness/deafness', /(remov|cure)\w* (the )?(blind|deaf)/],
  ['Remove paralysis', /(remov|free)\w* .*paraly/],
  ['Remove fatigue', /(remov|cure)\w* (the )?(fatigue|exhaust)/],
  ['Restore abilities', /(restor|heal|cure|remov|dispel)\w* [^.]{0,40}(ability (damage|drain|score)|negative levels|points? of (strength|dexterity|constitution|intelligence|wisdom|charisma))/],
  ['Resurrection', /raise dead|\brevive|resurrect|return\w* (\w+ )?to life|back to life/],
  ['Remove conditions', /(remov|cure|\bend|dispel|cleans)\w* [^.]{0,30}(dazed|dazzled|confus|sicken|nause|stagger|stun|shaken|frighten|panick|conditions)/],
]

// ------------------------------------------------------------------ main
export function classify(spell) {
  const { descriptors } = spell
  const t = `${spell.summary}\n${spell.description}`.toLowerCase()
  const name = spell.name.toLowerCase()
  const icon = spell.targetIcon ?? ''
  const friendlyTarget = /friendly|personal(?!_aoe_(all|enemy))/.test(icon)
  const hostileTarget = /enemy|_all/.test(icon)

  const groups = new Set()

  // conditions
  const conditions = []
  for (const [cond, re, kind] of CONDITIONS) {
    if (re.test(t)) conditions.push({ cond, kind })
  }
  // When the spell protects against a condition (immunity, removal) it is not inflicting it.
  const protective =
    /(immun|protect(s|ion)? (from|against)|\bwards? (against|off)|remov|negat|suppress|\bcures?\b|free(s|dom)? (from|of)|freedom of movement|resist|\bends? (the |any |all )?(of )?(the )?(following|effects?|conditions?|adverse)|cleans|even under the influence|dispel|bonus on saves)/
  const inflicted = conditions.filter(({ cond }) => {
    const re = CONDITIONS.find((c) => c[0] === cond)[1]
    const sents = sentences(t).filter((s) => re.test(s))
    return sents.some((s) => !protective.test(s))
  })

  // damage
  const dealsDamage =
    /(deals?|dealing|inflicts?|takes?|taking|suffers?|causing|causes?)\s[^.]{0,80}?damage/.test(t) ||
    /\d+d\d+[^.]{0,40}?damage/.test(t) ||
    /\b(points? of|untyped) [\w ]{0,25}damage/.test(t)
  const weaponRider = /weapons?|natural attacks?|unarmed strikes?|attacks deal|your attacks/.test(t) && friendlyTarget
  const isDamageRaw = dealsDamage && !weaponRider && !(friendlyTarget && !/personal_aoe|enemies|foes/.test(icon + t))

  // heal
  // A heal effect only counts in a sentence that is not negated ("cannot be healed"),
  // and not when it is about countering another spell ("counters remove fear").
  const NEGATED = /cannot|can't|can not|unable|prevent|not be|no longer|counter|immune|reduc|halv|instead of/
  const healSentences = sentences(t).filter((s) => !NEGATED.test(s))
  const healEffects = HEAL_EFFECTS.filter(([n, re]) =>
    healSentences.some((s) => re.test(s) && !(n === 'Heal HP' && /ability/.test(s))),
  ).map(([n]) => n)
  const isUndeadMaker = /animate|create (greater )?undead|undead/.test(name)
  const negativeHeal = /^(inflict|harm)\b/.test(name) || (/negative energy/.test(t) && !/positive energy/.test(t) && /undead/.test(t))
  const removalOnly = !healEffects.some((e) => ['Heal HP', 'Fast healing', 'Regeneration', 'Resurrection'].includes(e))
  const offensive = !friendlyTarget && (inflicted.length > 0 || dealsDamage)
  const isHeal = healEffects.length > 0 && !negativeHeal && !isUndeadMaker && !(removalOnly && offensive)
  // Cure spells "damage undead": that is a side use, not a damage spell.
  const damageOnlyUndead = sentences(t)
    .filter((s) => /damage/.test(s) && !/temporary|\bcures?\b|\bheals?\b|ability damage/.test(s))
    .every((s) => /undead/.test(s))
  const isDamage = isDamageRaw && !(isHeal && damageOnlyUndead)

  // summon
  const isSummon =
    descriptors.includes('Summoning') ||
    /^summon|animate dead|create (greater )?undead|call (the )?\w*\s?(ally|creature)/.test(name) ||
    /\bsummons? (a|an|\d|one|two|three|several|1d|2d|the)\b/.test(t)

  // stats: only what the text states as a bonus or penalty (see modifiers.mjs)
  const modifiers = parseModifiers(`${spell.summary}\n${spell.description}`)
  const granted = grantedEffects(t)
  const uniq = (xs) => [...new Set(xs)]
  const bonusStats = uniq([...modifiers.filter((m) => m.sign > 0).map((m) => m.stat), ...granted])
  const penaltyStats = uniq(modifiers.filter((m) => m.sign < 0).map((m) => m.stat))
  const bonusTypes = uniq(modifiers.filter((m) => m.sign > 0 && m.stat !== 'Spell DC' && m.type).map((m) => capitalize(m.type))).sort()
  const helps =
    bonusStats.length > 0 ||
    /\bhaste\b|freedom of movement|true seeing|see invisib|\bfly\b|flight|immun|protect(s|ion)? (from|against)|ward(s|ed)? against/.test(t)

  const inflictedControl = inflicted.filter((c) => c.kind === 'control' && !(c.cond === 'Death' && isHeal))
  const inflictedDebuff = inflicted.filter((c) => c.kind === 'debuff')

  if (isSummon) groups.add('summon')
  if (isHeal) groups.add('heal')
  if (isDamage) groups.add('damage')
  if (!friendlyTarget && inflictedControl.length) groups.add('control')
  // Penalties count as a debuff when they hit enemies, not when they are the price of a
  // self-buff (Enlarge Person's -2 Dexterity).
  const aimsAtFoes = /\benem(y|ies)\b|\bfoes?\b|\bopponents?\b|\bfails\b/.test(t)
  const penaltyDebuff = penaltyStats.length > 0 && (aimsAtFoes || (!friendlyTarget && !bonusStats.length))
  if (!isHeal && ((!friendlyTarget && inflictedDebuff.length) || penaltyDebuff)) groups.add('debuff')
  // Buffs land on allies or self. Area spells that hit everyone count only when the
  // text says allies benefit; untargeted spells only when nothing hostile was found.
  if (helps && !isSummon) {
    if (friendlyTarget) {
      if (!(isHeal && !bonusStats.length)) groups.add('buff')
    } else if (hostileTarget) {
      if (bonusStats.length && /\ballies\b|\byou and\b/.test(t)) groups.add('buff')
    } else if (!groups.size) groups.add('buff')
  }
  // Spells cast on allies/self that are not heals are buffs (new forms, weapon properties...),
  // except movement, dispelling and detection, which are utility.
  const UTILITY = /^(light|dimension door|teleport|dismiss|dispel|find traps|break enchantment|walk through space)/
  if (!groups.size && friendlyTarget && !UTILITY.test(name)) groups.add('buff')
  if (!groups.size) groups.add('utility')

  // per-group values
  const damageTypes = isDamage ? damageTypesIn(t, descriptors) : []
  const damageAmount = isDamage ? amountNear(t, /damage/) : null
  const healAmount =
    isHeal && healEffects.includes('Heal HP')
      ? amountNear(healSentences.filter((s) => !/ability/.test(s)).join('\n'), /cure|heal|restor|hit points|regain/)
      : null
  const temp = bonusStats.includes('Temp HP') ? amountNear(t, /temporary hit points?/) : null

  let summonAmount = null
  let summoned = null
  if (isSummon) {
    const m = t.match(/(?:summons?|raises) (?:to your side )?(\d+d\d+(?:\s*\+\s*\d+)?|\d+|one|two|three|four|five|a|an)\b\s*([^.,;]*)/)
    if (m) {
      summonAmount = /^(a|an|one)$/.test(m[1]) ? '1' : m[1]
      summoned = capitalize(m[2].replace(/\s+(from|to|that|which|who|for|in|at|on)\b.*$/, '').replace(/\b(extraplanar|natural) /g, '').trim()) || null
    }
  }

  const targetsAllies = spell.areaWho ? spell.areaWho === 'creatures' : /_all$/.test(icon)

  const result = {
    groups: [...groups],
    conditions: inflicted.map((c) => c.cond),
    modifiers,
    bonusStats,
    penaltyStats,
    bonusTypes,
    damageTypes,
    damageAmount,
    healAmount: healAmount ?? null,
    healEffects: isHeal ? healEffects : [],
    tempHp: temp,
    summonAmount,
    summoned,
    targetsAllies,
  }
  return tidy(applyOverrides(result, OVERRIDES[spell.id] ?? {}), OVERRIDES[spell.id] ?? {})
}

// Read by the scraper instead, which normalises them like the wiki's own values.
const SCRAPER_KEYS = ['source', 'target', 'duration', 'save', 'spellResistance', 'castingTime', 'descriptors']

/** Manual corrections: "+key"/"-key" add to or remove from a list, any other key replaces the value. */
function applyOverrides(result, overrides) {
  const out = { ...result }
  for (const [key, value] of Object.entries(overrides)) {
    if (SCRAPER_KEYS.includes(key)) continue
    const list = key.slice(1)
    if (key[0] === '+') out[list] = [...new Set([...out[list], ...value])]
    else if (key[0] === '-') out[list] = out[list].filter((v) => !value.includes(v))
    else out[key] = value
  }
  if (out.groups.length > 1) out.groups = out.groups.filter((g) => g !== 'utility')
  if (!out.groups.length) out.groups = ['utility']
  return out
}

/**
 * Clears the values that make no sense for the spell's final groups, unless an override states
 * them: a cure names the conditions it removes, an attack spell the resistances it ignores.
 */
function tidy(spell, overrides) {
  const out = { ...spell }
  const isIn = (...groups) => groups.some((g) => out.groups.includes(g))
  const clear = (key, empty) => {
    if (!(key in overrides) && !(`+${key}` in overrides)) out[key] = empty
  }
  if (!isIn('control', 'debuff', 'damage')) clear('conditions', [])
  if (!isIn('buff')) clear('bonusStats', [])
  if (!isIn('buff', 'debuff', 'control', 'damage')) clear('penaltyStats', [])
  if (!isIn('heal')) {
    clear('healEffects', [])
    clear('healAmount', null)
  }
  if (!isIn('damage')) {
    clear('damageTypes', [])
    clear('damageAmount', null)
  }
  if (!out.bonusStats.length) clear('bonusTypes', [])
  out.modifiers = out.modifiers.filter((m) => (m.sign > 0 ? out.bonusStats : out.penaltyStats).includes(m.stat))
  return out
}
