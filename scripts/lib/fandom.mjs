// Second source: the Pathfinder Fandom wiki, used for what the Fextralife wiki leaves blank.
// Its spell pages are built from a {{spell}} template, so the fields can be read directly.
// The pages are cached in scripts/.cache/fandom.json (--refresh downloads them again).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const FANDOM = 'https://pathfinderkingmaker.fandom.com'
const here = path.dirname(fileURLToPath(import.meta.url))
const CACHE = path.resolve(here, '..', '.cache', 'fandom.json')
const REFRESH = process.argv.includes('--refresh')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) wotr-almanac-scraper'
const BATCH = 50 // the API's limit of titles per request

// Spells listed under another name there.
const TITLES = {
  'Summon Large Beer Elemental': 'Summon Lager Beer Elemental',
  'Summon Monster Zero': 'Summon Monster 0',
  'Walk Through Space': 'Walk through Space',
  'Ward from Disease': 'Ward Against Disease',
  'Ward from Disease, Communal': 'Ward Against Disease, Communal',
  'Ward from Unclean': 'Ward Against Impurity',
  'Ward from Unclean, Communal': 'Ward Against Impurity, Communal',
  'Ward from Harm': 'Ward Against Harm',
  'Ward from Harm, Communal': 'Ward Against Harm, Communal',
  'Ward from Weakness': 'Ward Against Weakness',
  'Ward from Weakness, Communal': 'Ward Against Weakness, Communal',
}

/** Page titles that may hold the spell, best first. */
const candidates = (name) => [TITLES[name], `${name} (Spell)`, `${name} (spell)`, name].filter(Boolean)

async function query(titles) {
  const params = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    format: 'json', formatversion: '2', redirects: '1', titles: titles.join('|'),
  })
  const res = await fetch(`${FANDOM}/api.php`, { method: 'POST', body: params, headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`Fandom API: HTTP ${res.status}`)
  const { query: q } = await res.json()
  const pages = new Map(q.pages.filter((p) => !p.missing).map((p) => [p.title, p.revisions[0].slots.main.content]))
  const follow = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]))
  return titles.map((title) => {
    let t = title
    for (let i = 0; i < 4 && follow.has(t); i++) t = follow.get(t)
    return pages.has(t) ? [title, { title: t, wikitext: pages.get(t) }] : [title, null]
  })
}

/** Fields of the first {{spell}} template, by parameter name; null when there is none. */
export function parseTemplate(wikitext) {
  const start = wikitext.search(/\{\{spell\s*\n/i)
  if (start < 0) return null
  const fields = {}
  let depth = 0
  let key = null
  for (const line of wikitext.slice(start).split('\n').slice(1)) {
    const m = depth === 0 && line.match(/^\|\s*(\w+)\s*=\s*(.*)$/)
    if (depth === 0 && /^\}\}/.test(line)) break
    if (m) fields[(key = m[1])] = m[2]
    else if (key) fields[key] += '\n' + line
    const text = m ? m[2] : line
    depth = Math.max(0, depth + (text.match(/\{\{/g) ?? []).length - (text.match(/\}\}/g) ?? []).length)
  }
  return fields
}

/** Map of spell name -> { title, fields } for the names that have a page. */
export async function fetchFandom(names) {
  const cache = !REFRESH && existsSync(CACHE) ? JSON.parse(await readFile(CACHE, 'utf8')) : {}
  const wanted = [...new Set(names.flatMap(candidates))].filter((t) => !(t in cache))
  for (let i = 0; i < wanted.length; i += BATCH) {
    for (const [title, page] of await query(wanted.slice(i, i + BATCH))) cache[title] = page
  }
  if (wanted.length) {
    await mkdir(path.dirname(CACHE), { recursive: true })
    await writeFile(CACHE, JSON.stringify(cache))
  }
  const out = new Map()
  for (const name of names) {
    for (const title of candidates(name)) {
      const fields = cache[title] && parseTemplate(cache[title].wikitext)
      if (fields) {
        out.set(name, { title: cache[title].title, fields })
        break
      }
    }
  }
  return out
}

const plain = (v, br = '\n') =>
  (v ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, br)
    .replace(/<[^>]+>/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim()

/** {{abilitytarget|shape|centre|who|range|size}} as a targeting sentence and the matching icon name. */
function readTarget(raw) {
  const m = (raw ?? '').match(/\{\{abilitytarget\|([^}]*)\}\}/i)
  if (!m) return {}
  const [shape, centre, who, range, size] = m[1].toLowerCase().split('|').map((x) => x.trim())
  const within = range ? ` within ${range} range` : ''
  const ft = size?.match(/\d+/)?.[0]
  const many = { ally: 'allies', enemy: 'enemies' }[who] ?? 'creatures'
  const side = { ally: 'friendly', enemy: 'enemy' }[who] ?? 'all'
  if (shape === 'cone' || shape === 'line') {
    return { target: `All ${many} within a ${ft} foot ${shape}`, targetIcon: `target_${shape}_${side}` }
  }
  if (shape === 'burst') {
    const on = { owner: 'caster', point: `target point${within}` }[centre] ?? `target creature${within}`
    const icon = { owner: 'personal', point: 'point' }[centre] ?? 'creature'
    return { target: `All ${many} within a ${ft} foot burst, centered on ${on}`, targetIcon: `target_center_${icon}_aoe_${side}` }
  }
  if (centre === 'owner') return { target: 'Personal', targetIcon: 'target_center_personal' }
  if (centre === 'point') return { target: `Target point${within}`, targetIcon: 'target_center_point_enemy' }
  const one = { ally: 'friendly ', enemy: 'enemy ' }[who] ?? ''
  return { target: `One ${one}creature${within}`, targetIcon: { ally: 'target_center_friendly', enemy: 'target_center_creature' }[who] ?? 'target_center_any' }
}

const ACTIONS = { fra: 'Full round', full: 'Full round', standard: 'Standard action', swift: 'Swift action', free: 'Free action' }

/** The template's fields under the scraper's names, worded so that normalize.mjs understands them. */
export function readFandomPage({ title, fields }) {
  return {
    url: `${FANDOM}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    ...readTarget(fields.target),
    duration: plain(fields.duration, ' or '),
    save: plain(fields.save, ' '),
    // "nosr" is filled in when spell resistance does not apply
    spellResistance: plain(fields.nosr) ? 'Not affected' : 'Affected',
    castingTime: ACTIONS[plain(fields.action).toLowerCase()],
    descriptors: plain(fields.desc),
    text: plain(fields.text),
  }
}
