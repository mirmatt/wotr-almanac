// Small helpers to fetch and parse pages of the Fextralife WotR wiki.
// Raw HTML is cached on disk (scripts/.cache) so re-running the scraper
// does not hit the wiki again unless --refresh is passed.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const WIKI = 'https://pathfinderwrathoftherighteous.wiki.fextralife.com'
const here = path.dirname(fileURLToPath(import.meta.url))
const CACHE_DIR = path.resolve(here, '..', '.cache')
const REFRESH = process.argv.includes('--refresh')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) wotr-almanac-scraper'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function cacheFile(slug) {
  return path.join(CACHE_DIR, slug.replace(/[^A-Za-z0-9_%+-]/g, '_') + '.html')
}

/** Fetch a wiki page by its path slug (e.g. "Haste"). Returns HTML or null on 404. */
export async function fetchPage(slug) {
  await mkdir(CACHE_DIR, { recursive: true })
  const file = cacheFile(slug)
  if (!REFRESH && existsSync(file)) return readFile(file, 'utf8')
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${WIKI}/${slug}`, { headers: { 'User-Agent': UA }, redirect: 'follow' })
      if (res.status === 404) {
        await writeFile(file, '')
        return null
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const html = await res.text()
      await writeFile(file, html)
      await sleep(250) // be polite
      return html
    } catch (err) {
      console.warn(`  retry ${slug}: ${err.message}`)
      await sleep(1500 * (attempt + 1))
    }
  }
  throw new Error(`Failed to fetch ${slug}`)
}

/** Run an async mapper over items with limited concurrency. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length)
  let i = 0
  const workers = Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++
      out[idx] = await fn(items[idx], idx)
    }
  })
  await Promise.all(workers)
  return out
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

export function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENTITIES[n] ?? m)
}

/** Strip tags, turning <br> and block ends into newlines, and normalise whitespace. */
export function text(html) {
  return decode(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|div|h\d|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/** Extract every <table class="...wikitable..."> as arrays of rows of raw cell HTML. */
export function tables(html) {
  const result = []
  const re = /<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/g
  let m
  while ((m = re.exec(html))) {
    const rows = []
    for (const r of m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1])
      if (cells.length) rows.push(cells)
    }
    result.push(rows)
  }
  return result
}

/** First wiki link slug inside an HTML fragment, if any. */
export function linkSlug(html) {
  const m = html.match(/href="\/([^"#?]+)"/)
  return m ? m[1] : null
}
