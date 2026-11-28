import { describe, expect, it } from 'vitest';
import { diagramStyle, gmcLayoutToElements, relationForGmcType, stencilForGmcType } from './diagram.js';

describe('native diagrams', () => {
  it('maps Graph Model Studio types to stencils and relations', () => {
    expect(stencilForGmcType('applicationComponent', false).id).toBe('archimate.applicationComponent');
    expect(stencilForGmcType('technologyNode', false).shape).toBe('cube');
    // a leaf type that holds children becomes a frame
    expect(stencilForGmcType('applicationComponent', true).container).toBe(true);
    expect(stencilForGmcType('unknownType', false).id).toBe('box.light');
    expect(relationForGmcType('realization').style.dash).toBe('dash');
    expect(relationForGmcType('rel', 'bidirectional').id).toBe('bidirectional');
  });

  it('gives an element its stencil style under its own style', () => {
    expect(diagramStyle({ id: 'a', type: 'shape', shape: 'rect', stencil: 'archimate.node' }).fill).toBe('theme.accent6.lighter80');
    expect(diagramStyle({ id: 'c', type: 'connector', from: 'a', to: 'b', relation: 'access' }).dash).toBe('dot');
  });

  it('fits a laid-out view into a slide box, frames behind their children', () => {
    const els = gmcLayoutToElements(
      {
        nodes: [
          { id: 'app', name: 'App', type: 'applicationComponent', parentId: 'grp', container: false, depth: 1, rect: { x: 120, y: 60, w: 160, h: 60 } },
          { id: 'grp', name: 'Applicatif', type: 'grouping', container: true, depth: 0, rect: { x: 100, y: 20, w: 400, h: 140 } },
          { id: 'db', name: 'Base', type: 'systemSoftware', description: 'Oracle', container: false, depth: 1, rect: { x: 320, y: 60, w: 160, h: 60 }, parentId: 'grp' },
        ],
        edges: [{ id: 'e1', source: 'app', target: 'db', type: 'access', label: 'SQL' }],
      },
      { box: { x: 1, y: 1, w: 8, h: 4 }, prefix: 'd-' },
    );
    expect(els.map((e) => e.id)).toEqual(['d-grp', 'd-app', 'd-db', 'd-app-db']);
    const grp = els[0]!;
    // 400 x 140 px into 8 x 4 in: width-limited, scale 0.02 in/px, centred vertically
    expect(grp).toMatchObject({ x: 1, w: 8, h: 2.8, y: 1.6, stencil: 'archimate.grouping' });
    const link = els[3]!;
    expect(link).toMatchObject({ type: 'connector', from: 'd-app', to: 'd-db', relation: 'access', paragraphs: [{ runs: [{ text: 'SQL' }] }] });
    const db = els[2]!;
    expect(db.type === 'shape' && db.paragraphs?.[1]?.runs[0]?.text).toBe('Oracle');
  });
});
