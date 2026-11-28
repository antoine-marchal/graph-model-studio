import { describe, expect, it } from 'vitest'
import { parseDsl } from '@/core/dsl/parser'
import { serializeModel } from '@/core/dsl/serializer/serializer'

const src = (anchor: string) => `model {
  a = node "A"
  b = node "B"
  a -> b "calls" ${anchor}
}
views {
  view main {
    include *
  }
}
`

const rel = (anchor: string) => Object.values(parseDsl(src(anchor)).model!.relations)[0]!

describe('relation ends placed freely along a side', () => {
  it('parses a position in percent after each pinned side', () => {
    const r = rel('anchor t 30 r')
    expect([r.sourceHandle, r.sourceOffset, r.targetHandle, r.targetOffset]).toEqual(['t', 0.3, 'r', undefined])
    const s = rel('anchor _ b 75')
    expect([s.sourceHandle, s.sourceOffset, s.targetHandle, s.targetOffset]).toEqual([undefined, undefined, 'b', 0.75])
  })

  it('round-trips through the serializer, the middle of a side staying implicit', () => {
    const model = parseDsl(src('anchor l 12.5 b 50')).model!
    const out = serializeModel(model)
    expect(out).toContain('anchor l 12.5 b')
    expect(out).not.toContain('b 50')
    const again = Object.values(parseDsl(out).model!.relations)[0]!
    expect([again.sourceHandle, again.sourceOffset, again.targetHandle]).toEqual(['l', 0.125, 'b'])
  })

  it('keeps the plain side syntax unchanged', () => {
    const r = rel('anchor r l')
    expect([r.sourceHandle, r.sourceOffset, r.targetHandle, r.targetOffset]).toEqual(['r', undefined, 'l', undefined])
    expect(serializeModel(parseDsl(src('anchor r l')).model!)).toContain('anchor r l')
  })
})
