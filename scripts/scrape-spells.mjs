// Scrapes spell data from the Fextralife WotR wiki and writes src/data/spells.json.
//
//   node scripts/scrape-spells.mjs            # uses cached HTML when available
//   node scripts/scrape-spells.mjs --refresh  # re-downloads every page
//
// Step 1: read every class spell list to learn which classes get which spell at which level.
// Step 2: read every spell page for its infobox (target/area, duration, save, descriptors...).
// Step 3: fill what is missing from the Fandom wiki (see lib/fandom.mjs).
// Step 4: derive the almanac fields (groups, affected stats, damage type...) via classify.mjs.
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WIKI, fetchPage, pool, tables, text, linkSlug } from './lib/wiki.mjs'
import { fetchFandom, readFandomPage } from './lib/fandom.mjs'
import { classify, normalizeDescriptors, OVERRIDES } from './lib/classify.mjs'
import {
  fixLineBreaks, normalizeArea, normalizeCastingTime, normalizeDuration, normalizeName, normalizeSave,
  normalizeSpellResistance, savesEachRound, saveTypes,
} from './lib/normalize.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(here, '..', 'src', 'data', 'spells.json')

export const ARCANE = ['Alchemist', 'Arcanist', 'Bard', 'Bloodrager', 'Magus', 'Skald', 'Sorcerer', 'Witch', 'Wizard']
export const DIVINE = ['Cleric', 'Druid', 'Hunter', 'Inquisitor', 'Oracle', 'Paladin', 'Ranger', 'Shaman', 'Warpriest']
const CLASSES = [...ARCANE, ...DIVINE]

const keyOf = (name) => name.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()

function parseLevel(s) {
  const t = s.trim().toLowerCase()
  if (t === 'cantrip' || t === 'orison' || t === '0') return 0
  const m = t.match(/\d+/)
  return m ? Number(m[0]) : null
}

// Typos and second names in the wiki's class lists, mapped to the spell they refer to.
const ALIASES = {
  'Greater Magic Weapo': 'Greater Magic Weapon',
  'Inflight Light Wounds': 'Inflict Light Wounds',
  'Animated Dead, Lesser': 'Animate Dead, Lesser',
  'Feather Step, Mas': 'Feather Step, Mass',
  'Invisibility, Masss': 'Invisibility, Mass',
  Firestorm: 'Fire Storm',
  'Rage (Spell)': 'Rage',
  'Spirit Pit': 'Spiked Pit',
}

// ---------------------------------------------------------------- step 1
async function readClassLists() {
  const spells = new Map() // key -> { name, slug, school, summary, classes: {Class: level} }
  const upsert = (rawName, slug) => {
    const name = ALIASES[rawName] ?? rawName
    if (ALIASES[rawName]) slug = null
    const key = keyOf(name)
    if (!spells.has(key)) spells.set(key, { name, slug, school: null, summary: '', classes: {}, mythic: {} })
    const s = spells.get(key)
    if (!s.slug && slug) s.slug = slug
    return s
  }

  for (const cls of CLASSES) {
    const html = await fetchPage(`${cls}_Spells`)
    const [table] = tables(html)
    for (const row of table.slice(1)) {
      if (row.length < 4) continue
      const name = text(row[0])
      if (!name) continue
      const s = upsert(name, linkSlug(row[0]))
      s.school ??= text(row[1]) || null
      if (!s.summary) s.summary = text(row[2])
      const lvl = parseLevel(text(row[3]))
      if (lvl !== null) s.classes[cls] = lvl
    }
  }

  // Mythic spellbooks: columns are Name / Path / Effects / Level
  const [mythic] = tables(await fetchPage('Mythic_Spells'))
  for (const row of mythic.slice(1)) {
    if (row.length < 4) continue
    const name = text(row[0])
    if (!name) continue
    const s = upsert(name, linkSlug(row[0]))
    if (!s.summary) s.summary = text(row[2])
    const lvl = parseLevel(text(row[3]))
    for (const p of text(row[1]).split(/[,\n/]+/).map((x) => x.trim()).filter(Boolean)) {
      if (lvl !== null) s.mythic[p] = lvl
    }
  }
  return spells
}

// ---------------------------------------------------------------- step 2
const INFO_FIELDS = {
  TARGET: 'target',
  DURATION: 'duration',
  SAVING_THROW: 'save',
  SPELL_RESISTANCE: 'spellResistance',
  SPELL_DESCRIPTORS: 'descriptors',
  CASTING_TIME: 'castingTime',
  AREA: 'area',
}

function parseSpellPage(html) {
  const info = {}
  const box = html.match(/<div id="infobox"[\s\S]*?<\/table>/)
  if (box) {
    const td = box[0].match(/<td[^>]*colspan="2"[^>]*>([\s\S]*)<\/td>/)
    if (td) {
      // Text before the first <h4> is the short effect summary.
      const [intro, ...rest] = td[1].split(/<h4[^>]*id="/)
      if (rest.length) info.short = text(intro)
      for (const part of rest) {
        const id = part.slice(0, part.indexOf('"'))
        const body = part.slice(part.indexOf('</h4>') + 5)
        const field = INFO_FIELDS[id]
        if (field) info[field] = text(body)
        if (id === 'TARGET') {
          const icon = body.match(/File:([^"]+?)_pathfinder/i)
          if (icon) info.targetIcon = icon[1].toLowerCase()
        }
      }
    }
  }
  // The page body repeats the details as a bullet list ("Duration: ..."). It is the better
  // source: many infoboxes are shifted by one slot or keep text from the page template.
  const bulletHtml = (label) => {
    const m = html.match(new RegExp(`<li>\\s*${label}:\\s*([\\s\\S]*?)(?:</li>|<li>|</ul>)`, 'i'))
    return m ? m[1] : undefined
  }
  const bullet = (label) => {
    const h = bulletHtml(label)
    return h === undefined ? undefined : text(h)
  }
  const listed = {}
  const LABELS = {
    target: 'Target',
    duration: 'Duration',
    save: 'Saving Throw',
    spellResistance: 'Spell Resistance',
    descriptors: 'Spell Descriptors',
    castingTime: 'Casting Time',
    area: 'Area',
  }
  for (const [field, label] of Object.entries(LABELS)) {
    const v = bullet(label)
    if (v) listed[field] = v
  }
  const icon = bulletHtml('Target')?.match(/File:([^"]+?)_pathfinder/i)
  if (icon) info.targetIcon = icon[1].toLowerCase()
  const level = bullet('Level')
  const school = bullet('School')?.replace(/\s+Spells?$/i, '')
  const effectMatch = html.match(/<li>\s*Spell Effect:([\s\S]*?)(?:<\/li>|<h3)/i)
  const effect = effectMatch ? text(effectMatch[1]) : undefined
  const acquire = html.match(/id="How_to_Acquire[^"]*"[\s\S]*?<ul>([\s\S]*?)<\/ul>/)
  const acquireClasses = acquire ? [...acquire[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])) : []
  const cats = html.match(/"wgCategories":\[([^\]]*)\]/)
  const categories = cats ? [...cats[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : []
  return { info, listed, level, school, effect, acquireClasses, categories }
}

const clean = (v) => {
  if (v == null) return null
  const t = v.trim()
  return !t || /^-+$/.test(t) || /^none$/i.test(t) ? null : t
}

// ---------------------------------------------------------------- main
async function main() {
  console.log('Reading class spell lists...')
  const spells = await readClassLists()
  console.log(`  ${spells.size} unique spells`)

  console.log('Reading spell pages...')
  const list = [...spells.values()]
  let done = 0
  await pool(list, 4, async (s) => {
    const nameSlug = s.name.replace(/ /g, '_')
    let slug = s.slug ?? nameSlug
    let html = null
    try {
      html = await fetchPage(slug)
      if (!html && slug !== nameSlug) {
        html = await fetchPage(nameSlug)
        if (html) slug = nameSlug
      }
    } catch (e) {
      console.warn(`  ! ${s.name}: ${e.message}`)
    }
    s.page = html ? parseSpellPage(html) : null
    s.resolvedSlug = slug
    if (++done % 50 === 0) console.log(`  ${done}/${list.length}`)
  })

  console.log('Reading the Fandom wiki...')
  const fandom = await fetchFandom(list.map((s) => normalizeName(s.name)))
  console.log(`  ${fandom.size} spells found`)

  const out = list
    .map((s) => {
      const name = normalizeName(s.name)
      const id = keyOf(name).replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
      const alt = fandom.has(name) ? readFandomPage(fandom.get(name)) : null
      // "source": "fandom" marks spells whose Fextralife page describes something else
      const p = OVERRIDES[id]?.source === 'fandom' && alt ? null : s.page
      const info = p?.info ?? {}
      // A manual override wins, even when it says "None". Otherwise the first source with a value
      // the normaliser understands: page body, infobox, Fandom.
      const field = (key, normalize) => {
        const override = OVERRIDES[id]?.[key]
        if (override !== undefined) return normalize(override)
        for (const raw of [p?.listed[key], info[key], alt?.[key]]) {
          const v = raw ? normalize(raw) : null
          if (v && (!Array.isArray(v) || v.length)) return v
        }
        return null
      }
      const target = field('target', normalizeArea)
      const eachRound = savesEachRound(p?.listed.duration ?? info.duration)
      const classes = Object.entries(s.classes)
        .map(([c, level]) => ({ class: c, level }))
        .sort((a, b) => a.class.localeCompare(b.class))
      const mythic = Object.entries(s.mythic)
        .map(([c, level]) => ({ class: c, level }))
        .sort((a, b) => a.class.localeCompare(b.class))
      const levels = [...classes, ...mythic].map((c) => c.level)
      const pageLevel = p?.level ? parseLevel(p.level) : null
      const type = []
      if (classes.some((c) => ARCANE.includes(c.class))) type.push('arcane')
      if (classes.some((c) => DIVINE.includes(c.class))) type.push('divine')
      if (!classes.length && mythic.length) type.push('mythic')

      const base = {
        id,
        name,
        disabled: false, // set to true in overrides.json to keep a spell out of the app
        url: !p && alt ? alt.url : `${WIKI}/${s.resolvedSlug}`,
        school: clean(p?.school) ?? clean(s.school),
        level: levels.length ? Math.min(...levels) : pageLevel,
        type,
        classes,
        mythic,
        descriptors: field('descriptors', (v) => normalizeDescriptors(v.split(/[,;]+/))) ?? [],
        area: target?.area ?? null,
        areaKind: target?.areaKind ?? null,
        areaWho: target?.who ?? null,
        targetIcon: info.targetIcon ?? alt?.targetIcon ?? null,
        duration: field('duration', normalizeDuration) ?? [],
        save: field('save', (v) => normalizeSave(v, eachRound)),
        spellResistance: field('spellResistance', normalizeSpellResistance),
        castingTime: field('castingTime', normalizeCastingTime),
        summary: fixLineBreaks(clean(info.short) ?? (p ? null : clean(alt?.text)) ?? clean(s.summary) ?? ''),
        description: fixLineBreaks(clean(p?.effect) ?? (p ? null : clean(alt?.text)) ?? clean(s.summary) ?? ''),
      }
      base.saves = saveTypes(base.save)
      const derived = classify(base)
      if (base.description === base.summary) base.description = ''
      delete base.areaWho
      const spell = { ...base, ...derived }
      // The wiki leaves the duration blank for instant spells, but also where it is just missing.
      if (!spell.duration.length) {
        spell.duration = [spell.groups.some((g) => g === 'damage' || g === 'heal') ? 'Instantaneous' : 'Not stated']
      }
      return spell
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  await mkdir(path.dirname(OUT), { recursive: true })
  await writeFile(OUT, JSON.stringify(out, null, 2) + '\n')
  const ids = new Set(out.map((s) => s.id))
  const stale = Object.keys(OVERRIDES).filter((id) => !ids.has(id))
  if (stale.length) console.warn(`  ! overrides for unknown spells: ${stale.join(', ')}`)
  const missing = list.filter((s) => !s.page && !fandom.has(normalizeName(s.name))).map((s) => s.name)
  console.log(`Wrote ${out.length} spells to ${path.relative(process.cwd(), OUT)}`)
  if (missing.length) console.log(`  ${missing.length} without a page on either wiki (class-list data only): ${missing.join(', ')}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
