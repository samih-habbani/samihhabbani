'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { MonthFigures } from '@/lib/overview-months'
import { Button, Card } from './ui'

const VISIBLE = 5

// Month selector: arrows (or the ← → keys) move one month, a click jumps to a month.
export default function MonthCarousel({ months, index, onChange }: { months: MonthFigures[]; index: number; onChange: (index: number) => void }) {
  const go = (i: number) => onChange(Math.max(0, Math.min(months.length - 1, i)))
  const start = Math.max(0, Math.min(months.length - VISIBLE, index - Math.floor(VISIBLE / 2)))
  const currentIndex = months.findIndex((m) => m.isCurrent)
  const font: React.CSSProperties = { fontFamily: 'var(--font-lora)' }

  return (
    <Card style={{ padding: 14, marginBottom: 18 }}>
      <div
        role="group" aria-label="Choose a month"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1) }
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1) }
        }}
        style={{ display: 'flex', alignItems: 'center', gap: 10 }}
      >
        <Button size="sm" variant="secondary" aria-label="Previous month" disabled={index === 0} onClick={() => go(index - 1)} style={{ flexShrink: 0 }}><ChevronLeft size={15} /></Button>
        <div style={{ display: 'flex', gap: 8, flex: 1, minWidth: 0, overflow: 'hidden' }}>
          {months.slice(start, start + VISIBLE).map((m) => {
            const i = months.indexOf(m)
            const on = i === index
            return (
              <button
                key={m.key} type="button" onClick={() => go(i)} aria-current={on ? 'date' : undefined} aria-label={m.label}
                style={{ ...font, flex: '1 1 0', minWidth: 0, cursor: 'pointer', padding: '10px 6px', borderRadius: 8, textAlign: 'center', background: on ? 'rgba(184,151,74,0.16)' : 'transparent', border: `1px solid ${on ? 'rgba(184,151,74,0.6)' : m.isCurrent ? 'rgba(184,151,74,0.28)' : 'transparent'}`, transition: 'background 0.2s ease, border-color 0.2s ease' }}
              >
                <div style={{ fontSize: 12.5, fontWeight: on ? 700 : 500, color: on ? '#f5eedd' : '#a8a89a', whiteSpace: 'nowrap' }}>{m.short} {m.year}</div>
                <div style={{ fontSize: 11, color: on ? '#d4b472' : '#6b6b60', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.main.value}</div>
              </button>
            )
          })}
        </div>
        <Button size="sm" variant="secondary" aria-label="Next month" disabled={index === months.length - 1} onClick={() => go(index + 1)} style={{ flexShrink: 0 }}><ChevronRight size={15} /></Button>
        <Button size="sm" variant="ghost" disabled={index === currentIndex} onClick={() => go(currentIndex)} style={{ flexShrink: 0 }}>This month</Button>
      </div>
    </Card>
  )
}
