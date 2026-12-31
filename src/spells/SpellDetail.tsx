import { ExternalLink } from 'lucide-react'
import { groupLabel, type Modifier, type Spell } from '../data/spells'
import { BadgeList } from './Badges'

/** Expanded row: the full wiki text, the parsed bonuses, and the fields not shown as columns. */
export function SpellDetail({ spell }: { spell: Spell }) {
  const facts: [string, string | null][] = [
    ['School', spell.school],
    ['Target', spell.area],
    ['Duration', spell.duration.join(' or ')],
    ['Saving throw', spell.save],
    ['Spell resistance', spell.spellResistance],
    ['Casting time', spell.castingTime],
    ['Temporary HP', spell.tempHp],
  ]
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_17rem]" onClick={(e) => e.stopPropagation()}>
      <div className="space-y-3">
        <p className="text-[14px] leading-6 whitespace-pre-line text-parchment-100">{spell.summary}</p>
        {spell.description && <p className="text-[13.5px] leading-6 whitespace-pre-line text-parchment-300">{spell.description}</p>}
        {spell.modifiers.length > 0 && <Modifiers modifiers={spell.modifiers} />}
        <a
          href={spell.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-gold-300 hover:text-gold-200 hover:underline"
        >
          Read on the wiki <ExternalLink className="size-3.5" />
        </a>
      </div>
      <dl className="space-y-2.5 rounded-lg border border-ink-700 bg-ink-900/70 p-3.5 text-[13px]">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-semibold tracking-wider text-parchment-500 uppercase">{k}</dt>
              <dd className="text-parchment-200">{v}</dd>
            </div>
          ))}
        <div>
          <dt className="mb-1 text-[11px] font-semibold tracking-wider text-parchment-500 uppercase">Groups</dt>
          <dd>
            <BadgeList items={spell.groups.map(groupLabel)} />
          </dd>
        </div>
      </dl>
    </div>
  )
}

function Modifiers({ modifiers }: { modifiers: Modifier[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {modifiers.map((m) => (
        <span
          key={`${m.stat}${m.sign}${m.type}`}
          className={`inline-flex items-baseline gap-1 rounded-md px-2 py-1 text-[12.5px] ring-1 ring-inset ${
            m.sign > 0 ? 'bg-emerald-500/10 text-emerald-100 ring-emerald-400/25' : 'bg-red-500/10 text-red-100 ring-red-400/25'
          }`}
        >
          <span className="font-medium">{m.stat}</span>
          <span className="font-mono text-[12px]">{m.value ?? (m.sign > 0 ? '+' : '−')}</span>
          {m.type && <span className="text-[11.5px] opacity-70">{m.type}</span>}
        </span>
      ))}
    </div>
  )
}
