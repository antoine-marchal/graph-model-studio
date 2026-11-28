import type { GraphModel } from '@/core/model'

/**
 * A laid-out view as plain data: what a slide deck needs to redraw it with native shapes
 * (Corporate Slides "transform to shapes", the gmc harness's `window.gmc.native()`).
 * Rects are absolute flow coordinates (px).
 */
export interface NativeLayout {
  nodes: {
    id: string
    name: string
    type: string
    notation: string
    description?: string
    technology?: string
    parentId?: string
    container: boolean
    depth: number
    rect: { x: number; y: number; w: number; h: number }
  }[]
  edges: { id: string; source: string; target: string; type?: string; direction?: string; label?: string }[]
  bbox: { x: number; y: number; w: number; h: number }
}

export interface NativeNodeInfo { id: string; parentId?: string; rect: { x: number; y: number; w: number; h: number } }
export interface NativeEdgeInfo { id: string; source: string; target: string; label?: string }

type El = { name: string; type: string; notation: string; description?: string; technology?: string; parentId?: string }
type Rel = { id: string; sourceId: string; targetId: string; type?: string; direction?: string; label?: string }

export function nativeLayout(model: GraphModel, info: NativeNodeInfo[], edgeInfo: NativeEdgeInfo[]): NativeLayout {
  const els = model.elements as unknown as Record<string, El>
  const shown = info.filter(n => els[n.id] && n.rect.w > 0 && n.rect.h > 0)
  const ids = new Set(shown.map(n => n.id))
  const depth = (id: string): number => { let d = 0, p = els[id]?.parentId; while (p && ids.has(p)) { d++; p = els[p]?.parentId } return d }
  const rels = Object.values((model as unknown as { relations?: Record<string, Rel> }).relations ?? {})
  const nodes = shown.map(n => {
    const e = els[n.id]!
    return {
      id: n.id, name: e.name, type: e.type, notation: e.notation, description: e.description, technology: e.technology,
      parentId: e.parentId && ids.has(e.parentId) ? e.parentId : undefined,
      container: shown.some(c => els[c.id]?.parentId === n.id), depth: depth(n.id), rect: n.rect,
    }
  })
  const edges = edgeInfo.filter(e => ids.has(e.source) && ids.has(e.target) && e.source !== e.target).map(e => {
    const r = rels.find(x => x.id === e.id) ?? rels.find(x => x.sourceId === e.source && x.targetId === e.target)
    return { id: e.id, source: e.source, target: e.target, type: r?.type, direction: r?.direction, label: e.label ?? r?.label }
  })
  if (!nodes.length) return { nodes, edges, bbox: { x: 0, y: 0, w: 0, h: 0 } }
  const x = Math.min(...nodes.map(n => n.rect.x)), y = Math.min(...nodes.map(n => n.rect.y))
  const bbox = { x, y, w: Math.max(...nodes.map(n => n.rect.x + n.rect.w)) - x, h: Math.max(...nodes.map(n => n.rect.y + n.rect.h)) - y }
  return { nodes, edges, bbox }
}

/** Edge label as React Flow carries it (plain `label`, or `data.label`). */
export function edgeLabelOf(e: { label?: unknown; data?: unknown }): string | undefined {
  if (typeof e.label === 'string') return e.label
  const d = e.data as { label?: unknown } | undefined
  return typeof d?.label === 'string' ? d.label : undefined
}
