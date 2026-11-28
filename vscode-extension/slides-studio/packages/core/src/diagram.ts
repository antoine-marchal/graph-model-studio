import type { ElementStyle, Paragraph, ShapeKind, SlideElement } from './schema.js';
import { tr } from './i18n.js';

/**
 * Native diagram building blocks: ready-made boxes ("stencils") and relation types, drawn with
 * PowerPoint preset shapes and glued connectors. Colors are theme tokens, so diagrams follow the
 * corporate palette of whatever master the deck uses. A shape names its stencil (`stencil:`), a
 * connector its relation (`relation:`); the element's own `style` overrides any default.
 */

export type DiagramCategory = 'generic' | 'c4' | 'archimate' | 'bpmn' | 'flowchart';

export interface StencilDef {
  id: string;
  category: DiagramCategory;
  /** Display name [fr, en]. */
  label: [string, string];
  shape: ShapeKind;
  /** Default size in inches. */
  w: number;
  h: number;
  style: ElementStyle;
  /** Stereotype written under the title (`«container»`), small and italic. */
  stereotype?: string;
  /** Group frame: title at the top left, other elements drawn inside it. */
  container?: boolean;
  /** Pictogram drawn in the box (an `ICONS` id). */
  icon: string;
}

export interface RelationDef {
  id: string;
  category: DiagramCategory;
  label: [string, string];
  style: ElementStyle;
  route?: 'straight' | 'elbow' | 'curved';
}

const DARK = 'theme.dk1';
const LIGHT = 'theme.lt1';
const FRAME: ElementStyle = { align: 'left', valign: 'top', fontSize: 12, bold: true, color: DARK, lineWidth: 1, margin: [0.06, 0.1, 0.06, 0.1] };
const LIGHT_BOX: ElementStyle = { fill: LIGHT, line: 'theme.accent1', color: DARK, lineWidth: 1.25 };

// Layer colors of ArchiMate, taken from the theme so they stay on brand.
const BUSINESS: ElementStyle = { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, lineWidth: 1 };
const APPLICATION: ElementStyle = { fill: 'theme.accent2.lighter60', line: 'theme.accent2', color: DARK, lineWidth: 1 };
const TECHNOLOGY: ElementStyle = { fill: 'theme.accent6.lighter80', line: 'theme.accent6', color: DARK, lineWidth: 1 };

export const STENCILS: StencilDef[] = [
  // Generic
  { id: 'box', icon: 'modules', category: 'generic', label: ['Boîte', 'Box'], shape: 'roundRect', w: 2, h: 0.9, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 14, radius: 0.08 } },
  { id: 'box.light', icon: 'modules', category: 'generic', label: ['Boîte claire', 'Light box'], shape: 'roundRect', w: 2, h: 0.9, style: { ...LIGHT_BOX, fontSize: 14, radius: 0.08 } },
  { id: 'container', icon: 'folder', category: 'generic', label: ['Conteneur', 'Container'], shape: 'rect', w: 4.5, h: 2.6, style: { ...FRAME, fill: 'theme.accent2.lighter80', line: 'theme.accent2', dash: 'dash' }, container: true },
  { id: 'database', icon: 'database', category: 'generic', label: ['Base de données', 'Database'], shape: 'can', w: 1.4, h: 1.1, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 13 } },
  { id: 'note', icon: 'note', category: 'generic', label: ['Note', 'Note'], shape: 'flowChartDocument', w: 2, h: 0.9, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 12, align: 'left' } },
  { id: 'actor', icon: 'person', category: 'generic', label: ['Acteur', 'Actor'], shape: 'ellipse', w: 1.4, h: 0.8, style: { fill: 'theme.accent1.darker25', color: LIGHT, fontSize: 13 } },

  // C4
  { id: 'c4.person', icon: 'person', category: 'c4', label: ['Personne', 'Person'], shape: 'roundRect', w: 1.8, h: 1, style: { fill: 'theme.accent1.darker25', color: LIGHT, fontSize: 14, radius: 0.3 }, stereotype: 'person' },
  { id: 'c4.system', icon: 'monitor', category: 'c4', label: ['Système', 'Software system'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'softwareSystem' },
  { id: 'c4.container', icon: 'server', category: 'c4', label: ['Conteneur C4', 'C4 container'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'container' },
  { id: 'c4.component', icon: 'component', category: 'c4', label: ['Composant', 'Component'], shape: 'roundRect', w: 2, h: 1, style: { fill: 'theme.accent2', color: LIGHT, fontSize: 13, radius: 0.08 }, stereotype: 'component' },
  { id: 'c4.database', icon: 'database', category: 'c4', label: ['Base C4', 'C4 database'], shape: 'can', w: 1.6, h: 1.2, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 13 }, stereotype: 'container' },
  { id: 'c4.external', icon: 'cloud', category: 'c4', label: ['Système externe', 'External system'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.dk1.lighter60', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'external' },
  { id: 'c4.boundary', icon: 'frame', category: 'c4', label: ['Frontière', 'Boundary'], shape: 'rect', w: 5, h: 3, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40', dash: 'dash' }, container: true },

  // ArchiMate
  { id: 'archimate.businessActor', icon: 'actor', category: 'archimate', label: ['Acteur métier', 'Business actor'], shape: 'rect', w: 1.8, h: 0.8, style: { ...BUSINESS, fontSize: 12 }, stereotype: 'businessActor' },
  { id: 'archimate.businessProcess', icon: 'process', category: 'archimate', label: ['Processus métier', 'Business process'], shape: 'homePlate', w: 2, h: 0.8, style: { ...BUSINESS, fontSize: 12 } },
  { id: 'archimate.businessService', icon: 'service', category: 'archimate', label: ['Service métier', 'Business service'], shape: 'flowChartTerminator', w: 2, h: 0.7, style: { ...BUSINESS, fontSize: 12 } },
  { id: 'archimate.businessObject', icon: 'object', category: 'archimate', label: ['Objet métier', 'Business object'], shape: 'rect', w: 1.8, h: 0.8, style: { ...BUSINESS, fontSize: 12 }, stereotype: 'businessObject' },
  { id: 'archimate.applicationComponent', icon: 'component', category: 'archimate', label: ['Composant applicatif', 'Application component'], shape: 'rect', w: 2, h: 0.8, style: { ...APPLICATION, fontSize: 12 }, stereotype: 'applicationComponent' },
  { id: 'archimate.applicationService', icon: 'service', category: 'archimate', label: ['Service applicatif', 'Application service'], shape: 'flowChartTerminator', w: 2, h: 0.7, style: { ...APPLICATION, fontSize: 12 } },
  { id: 'archimate.applicationInterface', icon: 'interface', category: 'archimate', label: ['Interface applicative', 'Application interface'], shape: 'ellipse', w: 1.8, h: 0.7, style: { ...APPLICATION, fontSize: 12 } },
  { id: 'archimate.dataObject', icon: 'object', category: 'archimate', label: ['Objet de données', 'Data object'], shape: 'rect', w: 1.8, h: 0.8, style: { ...APPLICATION, fontSize: 12 }, stereotype: 'dataObject' },
  { id: 'archimate.node', icon: 'node', category: 'archimate', label: ['Nœud technique', 'Technology node'], shape: 'cube', w: 2, h: 0.9, style: { ...TECHNOLOGY, fontSize: 12 } },
  { id: 'archimate.systemSoftware', icon: 'gear', category: 'archimate', label: ['Logiciel système', 'System software'], shape: 'rect', w: 1.8, h: 0.8, style: { ...TECHNOLOGY, fontSize: 12 }, stereotype: 'systemSoftware' },
  { id: 'archimate.artifact', icon: 'artifact', category: 'archimate', label: ['Artefact', 'Artifact'], shape: 'flowChartDocument', w: 1.6, h: 0.8, style: { ...TECHNOLOGY, fontSize: 12 } },
  { id: 'archimate.grouping', icon: 'frame', category: 'archimate', label: ['Regroupement', 'Grouping'], shape: 'rect', w: 5, h: 2.6, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40', dash: 'dash' }, container: true },
  { id: 'archimate.businessLayer', icon: 'layers', category: 'archimate', label: ['Couche métier', 'Business layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent5.lighter60', line: 'theme.accent3' }, container: true },
  { id: 'archimate.applicationLayer', icon: 'layers', category: 'archimate', label: ['Couche applicative', 'Application layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent2.lighter80', line: 'theme.accent2' }, container: true },
  { id: 'archimate.technologyLayer', icon: 'layers', category: 'archimate', label: ['Couche technique', 'Technology layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent6.lighter80', line: 'theme.accent6' }, container: true },

  // BPMN
  { id: 'bpmn.task', icon: 'check', category: 'bpmn', label: ['Tâche', 'Task'], shape: 'roundRect', w: 1.8, h: 0.9, style: { ...LIGHT_BOX, fontSize: 12, radius: 0.12 } },
  { id: 'bpmn.start', icon: 'play', category: 'bpmn', label: ['Événement de début', 'Start event'], shape: 'ellipse', w: 0.5, h: 0.5, style: { fill: LIGHT, line: 'theme.accent1', lineWidth: 1.5, color: DARK, fontSize: 9 } },
  { id: 'bpmn.end', icon: 'stop', category: 'bpmn', label: ['Événement de fin', 'End event'], shape: 'ellipse', w: 0.5, h: 0.5, style: { fill: LIGHT, line: DARK, lineWidth: 3.5, color: DARK, fontSize: 9 } },
  { id: 'bpmn.gateway', icon: 'cross', category: 'bpmn', label: ['Passerelle', 'Gateway'], shape: 'diamond', w: 0.8, h: 0.8, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 10 } },
  { id: 'bpmn.lane', icon: 'lanes', category: 'bpmn', label: ['Couloir', 'Lane'], shape: 'rect', w: 9, h: 1.5, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40' }, container: true },

  // Flowchart
  { id: 'flow.process', icon: 'gear', category: 'flowchart', label: ['Traitement', 'Process'], shape: 'rect', w: 1.8, h: 0.8, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 12 } },
  { id: 'flow.decision', icon: 'branch', category: 'flowchart', label: ['Décision', 'Decision'], shape: 'diamond', w: 1.6, h: 1, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 12 } },
  { id: 'flow.terminator', icon: 'flag', category: 'flowchart', label: ['Début / fin', 'Start / end'], shape: 'flowChartTerminator', w: 1.6, h: 0.6, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 12 } },
  { id: 'flow.io', icon: 'inout', category: 'flowchart', label: ['Entrée / sortie', 'Input / output'], shape: 'parallelogram', w: 1.8, h: 0.8, style: { fill: 'theme.accent2', color: LIGHT, fontSize: 12 } },
  { id: 'flow.document', icon: 'document', category: 'flowchart', label: ['Document', 'Document'], shape: 'flowChartDocument', w: 1.6, h: 0.9, style: { ...LIGHT_BOX, fontSize: 12 } },
];

const LINE = 'theme.dk1.lighter25';

export const RELATIONS: RelationDef[] = [
  { id: 'rel', category: 'generic', label: ['Flèche', 'Arrow'], style: { line: LINE, startArrow: 'none', endArrow: 'triangle' } },
  { id: 'association', category: 'generic', label: ['Association', 'Association'], style: { line: LINE, startArrow: 'none', endArrow: 'none' } },
  { id: 'bidirectional', category: 'generic', label: ['Double sens', 'Both ways'], style: { line: LINE, startArrow: 'triangle', endArrow: 'triangle' } },
  { id: 'dependency', category: 'generic', label: ['Dépendance', 'Dependency'], style: { line: LINE, dash: 'dash', startArrow: 'none', endArrow: 'arrow' } },
  // ArchiMate (PowerPoint has no hollow arrowheads: realization and specialization use filled ones)
  { id: 'serving', category: 'archimate', label: ['Sert', 'Serving'], style: { line: LINE, startArrow: 'none', endArrow: 'arrow' } },
  { id: 'realization', category: 'archimate', label: ['Réalise', 'Realization'], style: { line: LINE, dash: 'dash', startArrow: 'none', endArrow: 'triangle' } },
  { id: 'assignment', category: 'archimate', label: ['Affectation', 'Assignment'], style: { line: LINE, startArrow: 'oval', endArrow: 'triangle' } },
  { id: 'composition', category: 'archimate', label: ['Composition', 'Composition'], style: { line: LINE, startArrow: 'diamond', endArrow: 'none' } },
  { id: 'aggregation', category: 'archimate', label: ['Agrégation', 'Aggregation'], style: { line: LINE, startArrow: 'diamond', endArrow: 'none', lineWidth: 1 } },
  { id: 'access', category: 'archimate', label: ['Accès', 'Access'], style: { line: LINE, dash: 'dot', startArrow: 'none', endArrow: 'arrow' } },
  { id: 'influence', category: 'archimate', label: ['Influence', 'Influence'], style: { line: LINE, dash: 'dash', startArrow: 'none', endArrow: 'arrow' } },
  { id: 'triggering', category: 'archimate', label: ['Déclenche', 'Triggering'], style: { line: LINE, startArrow: 'none', endArrow: 'triangle' } },
  { id: 'flow', category: 'archimate', label: ['Flux', 'Flow'], style: { line: LINE, dash: 'dash', startArrow: 'none', endArrow: 'triangle' } },
  { id: 'specialization', category: 'archimate', label: ['Spécialisation', 'Specialization'], style: { line: LINE, startArrow: 'none', endArrow: 'triangle' } },
  // BPMN / flowchart
  { id: 'sequenceFlow', category: 'bpmn', label: ['Flux de séquence', 'Sequence flow'], style: { line: LINE, startArrow: 'none', endArrow: 'triangle' }, route: 'elbow' },
  { id: 'messageFlow', category: 'bpmn', label: ['Flux de message', 'Message flow'], style: { line: LINE, dash: 'dash', startArrow: 'oval', endArrow: 'arrow' } },
  { id: 'flowArrow', category: 'flowchart', label: ['Enchaînement', 'Flow arrow'], style: { line: LINE, startArrow: 'none', endArrow: 'triangle' }, route: 'elbow' },
];

/* ------------------------------------------------------------------ */
/* Pictograms                                                          */
/* ------------------------------------------------------------------ */

// Solid glyphs on a 24 × 24 grid, path commands M / L / C / Z only (exported as PowerPoint
// freeforms, `a:custGeom`). No holes: the pieces of a glyph never need an even-odd fill.
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const n2 = (v: number) => Math.round(v * 100) / 100;
const K = 0.5523;
const ellipse = (cx: number, cy: number, rx: number, ry: number) => {
  const kx = rx * K, ky = ry * K;
  const p = (x: number, y: number) => `${n2(x)} ${n2(y)}`;
  return `M${p(cx, cy - ry)} C${p(cx + kx, cy - ry)} ${p(cx + rx, cy - ky)} ${p(cx + rx, cy)} C${p(cx + rx, cy + ky)} ${p(cx + kx, cy + ry)} ${p(cx, cy + ry)} C${p(cx - kx, cy + ry)} ${p(cx - rx, cy + ky)} ${p(cx - rx, cy)} C${p(cx - rx, cy - ky)} ${p(cx - kx, cy - ry)} ${p(cx, cy - ry)} Z`;
};
const circle = (cx: number, cy: number, r: number) => ellipse(cx, cy, r, r);
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y} L${n2(x + w)} ${y} L${n2(x + w)} ${n2(y + h)} L${x} ${n2(y + h)} Z`;
const pill = (x: number, y: number, w: number, h: number) => {
  const r = h / 2, k = r * K;
  const p = (a: number, b: number) => `${n2(a)} ${n2(b)}`;
  return `M${p(x + r, y)} L${p(x + w - r, y)} C${p(x + w - r + k, y)} ${p(x + w, y + r - k)} ${p(x + w, y + r)} C${p(x + w, y + r + k)} ${p(x + w - r + k, y + h)} ${p(x + w - r, y + h)} L${p(x + r, y + h)} C${p(x + r - k, y + h)} ${p(x, y + r + k)} ${p(x, y + r)} C${p(x, y + r - k)} ${p(x + r - k, y)} ${p(x + r, y)} Z`;
};
const CORNERS = 'M3 3 L10 3 L10 5 L5 5 L5 10 L3 10 Z M14 3 L21 3 L21 10 L19 10 L19 5 L14 5 Z M3 14 L5 14 L5 19 L10 19 L10 21 L3 21 Z M19 14 L21 14 L21 21 L14 21 L14 19 L19 19 Z';
const GEAR = [circle(12, 12, 6.2), rect(10.4, 2, 3.2, 20), rect(2, 10.4, 20, 3.2), 'M4.6 6.9 L6.9 4.6 L19.4 17.1 L17.1 19.4 Z', 'M17.1 4.6 L19.4 6.9 L6.9 19.4 L4.6 17.1 Z'].join(' ');

/** Pictogram catalogue: id → name [fr, en] and SVG path data on a 24 × 24 grid. */
export const ICONS: Record<string, { label: [string, string]; d: string }> = {
  person: { label: ['Personne', 'Person'], d: `${circle(12, 7, 4.2)} M4 21.5 C4 15.8 7.6 13 12 13 C16.4 13 20 15.8 20 21.5 Z` },
  actor: { label: ['Acteur', 'Actor'], d: `${circle(12, 4.6, 2.8)} ${rect(11, 8.4, 2, 7)} ${rect(5.5, 10, 13, 2)} M11 14.8 L13 14.8 L9.2 22 L7.4 21 Z M11 14.8 L13 14.8 L16.6 21 L14.8 22 Z` },
  monitor: { label: ['Système', 'System'], d: `${rect(2.5, 3.5, 19, 12.5)} ${rect(10.5, 16.8, 3, 2.4)} ${rect(7, 19.6, 10, 1.9)}` },
  server: { label: ['Serveur', 'Server'], d: `${rect(3, 3.5, 18, 4.6)} ${rect(3, 9.7, 18, 4.6)} ${rect(3, 15.9, 18, 4.6)}` },
  component: { label: ['Composant', 'Component'], d: `${rect(8, 3, 13, 18)} ${rect(3.5, 6.5, 7, 3)} ${rect(3.5, 14.5, 7, 3)}` },
  database: { label: ['Base de données', 'Database'], d: `${ellipse(12, 5.2, 8, 2.8)} M4 8.6 C4 10.5 7.6 12 12 12 C16.4 12 20 10.5 20 8.6 L20 18.6 C20 20.6 16.4 22 12 22 C7.6 22 4 20.6 4 18.6 Z` },
  cloud: { label: ['Externe', 'External'], d: `${circle(8, 14.5, 4.6)} ${circle(13.5, 11.2, 5.8)} ${circle(18.2, 15.2, 3.8)} ${rect(8, 14.5, 10.2, 4.5)}` },
  frame: { label: ['Cadre', 'Frame'], d: CORNERS },
  modules: { label: ['Modules', 'Modules'], d: `${rect(3, 3, 8, 8)} ${rect(13, 3, 8, 8)} ${rect(3, 13, 8, 8)} ${rect(13, 13, 8, 8)}` },
  folder: { label: ['Dossier', 'Folder'], d: 'M2.5 5 L9.5 5 L11.8 7.5 L21.5 7.5 L21.5 19.5 L2.5 19.5 Z' },
  note: { label: ['Note', 'Note'], d: 'M4 3 L20 3 L20 14.5 L14.5 21 L4 21 Z' },
  process: { label: ['Processus', 'Process'], d: 'M2.5 9 L13.5 9 L13.5 4.5 L21.5 12 L13.5 19.5 L13.5 15 L2.5 15 Z' },
  service: { label: ['Service', 'Service'], d: pill(2, 7, 20, 10) },
  object: { label: ['Objet', 'Object'], d: `${rect(3, 4, 18, 4.2)} ${rect(3, 9.4, 18, 10.6)}` },
  interface: { label: ['Interface', 'Interface'], d: `${circle(16, 12, 5.2)} ${rect(2, 11, 9.5, 2)}` },
  node: { label: ['Nœud', 'Node'], d: `${rect(3, 8.5, 12.5, 12.5)} M3 7.3 L7.3 3 L21 3 L16.7 7.3 Z M16.7 8.5 L21 4.2 L21 16.7 L16.7 21 Z` },
  gear: { label: ['Logiciel', 'Software'], d: GEAR },
  artifact: { label: ['Artefact', 'Artifact'], d: 'M5 2.5 L13.5 2.5 L13.5 8.5 L19 8.5 L19 21.5 L5 21.5 Z M14.7 2.5 L19 7.3 L14.7 7.3 Z' },
  layers: { label: ['Couche', 'Layer'], d: 'M12 2.5 L21.5 7.5 L12 12.5 L2.5 7.5 Z M2.5 11.3 L4.5 10.3 L12 14.3 L19.5 10.3 L21.5 11.3 L12 16.3 Z M2.5 15.6 L4.5 14.6 L12 18.6 L19.5 14.6 L21.5 15.6 L12 20.6 Z' },
  check: { label: ['Tâche', 'Task'], d: 'M2.5 12.5 L5.6 9.4 L10 13.8 L18.4 5.4 L21.5 8.5 L10 20 Z' },
  play: { label: ['Début', 'Start'], d: 'M7 4 L20 12 L7 20 Z' },
  stop: { label: ['Fin', 'End'], d: rect(5.5, 5.5, 13, 13) },
  cross: { label: ['Exclusif', 'Exclusive'], d: 'M4.8 7.2 L7.2 4.8 L19.2 16.8 L16.8 19.2 Z M16.8 4.8 L19.2 7.2 L7.2 19.2 L4.8 16.8 Z' },
  lanes: { label: ['Couloirs', 'Lanes'], d: `${rect(2.5, 4, 4.5, 16)} ${rect(8.2, 4, 13.3, 7.4)} ${rect(8.2, 12.6, 13.3, 7.4)}` },
  branch: { label: ['Décision', 'Decision'], d: 'M11 22 L11 12.6 L5.6 7.2 L3.5 9.3 L3.5 3.5 L9.3 3.5 L7.2 5.6 L12 10.4 L16.8 5.6 L14.7 3.5 L20.5 3.5 L20.5 9.3 L18.4 7.2 L13 12.6 L13 22 Z' },
  flag: { label: ['Début / fin', 'Start / end'], d: `${rect(4.5, 2.5, 2.2, 19.5)} M6.7 3.5 L20 3.5 L16.6 8.5 L20 13.5 L6.7 13.5 Z` },
  inout: { label: ['Entrée / sortie', 'Input / output'], d: 'M10 2.5 L14 2.5 L14 9.5 L18 9.5 L12 15.5 L6 9.5 L10 9.5 Z M2.5 14.5 L4.7 14.5 L4.7 18.8 L19.3 18.8 L19.3 14.5 L21.5 14.5 L21.5 21 L2.5 21 Z' },
  document: { label: ['Document', 'Document'], d: 'M4.5 3 L19.5 3 L19.5 18.6 C16.4 16.6 13 22.4 4.5 20.2 Z' },
  cloudNet: { label: ['Réseau', 'Network'], d: `${circle(12, 5, 2.6)} ${circle(5, 18.5, 2.6)} ${circle(19, 18.5, 2.6)} ${rect(11, 7, 2, 7)} M4.2 16.6 L11 12.2 L13 12.2 L19.8 16.6 L18.8 18 L12 13.8 L5.2 18 Z` },
};

export const findIcon = (id: string | undefined | null) => (id ? ICONS[id] : undefined);

/** Pictogram of a shape: its own `icon` (`none` hides it), else its stencil's. */
export function shapeIcon(el: SlideElement): string | null {
  if (el.type !== 'shape') return null;
  if (el.icon === 'none') return null;
  const id = el.icon ?? findStencil(el.stencil)?.icon;
  return id && ICONS[id] ? id : null;
}

/**
 * Where the pictogram sits in a w × h box (inches, relative to the box): the top right corner of
 * rectangles, centred near the top of round or pointed outlines. Null when the box is too small.
 */
export function iconBox(shape: string, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const m = Math.min(w, h);
  if (m < 0.3) return null;
  if (/^(ellipse|diamond|can)$/.test(shape)) {
    const size = m * 0.3;
    const top = shape === 'can' ? h * 0.24 : shape === 'diamond' ? h * 0.17 : h * 0.12;
    return { x: r4((w - size) / 2), y: r4(top), w: r4(size), h: r4(size) };
  }
  const size = Math.min(0.26, m * 0.3);
  const inset = Math.min(0.07, m * 0.08);
  // Round ends, slanted or pointed sides, the cube's depth: keep the pictogram inside the outline.
  const right = shape === 'flowChartTerminator' ? h / 3 : shape === 'parallelogram' ? h * 0.3 : shape === 'homePlate' ? h * 0.55 : shape === 'cube' ? m * 0.25 : 0;
  const top = shape === 'cube' ? m * 0.25 : shape === 'flowChartTerminator' ? Math.max(inset, (h - size) / 2) : inset;
  return { x: r4(w - size - inset - right), y: r4(top), w: r4(size), h: r4(size) };
}

const STENCIL_BY_ID = new Map(STENCILS.map((s) => [s.id, s]));
const RELATION_BY_ID = new Map(RELATIONS.map((r) => [r.id, r]));

export const findStencil = (id: string | undefined): StencilDef | undefined => (id ? STENCIL_BY_ID.get(id) : undefined);
export const findRelation = (id: string | undefined): RelationDef | undefined => (id ? RELATION_BY_ID.get(id) : undefined);

export const diagramCategoryLabel = (c: DiagramCategory): string =>
  ({ generic: tr('Général', 'General'), c4: 'C4', archimate: 'ArchiMate', bpmn: 'BPMN', flowchart: tr('Logigramme', 'Flowchart') })[c];

/** Default style an element gets from its stencil or relation (empty when it names none). */
export function diagramStyle(el: SlideElement): ElementStyle {
  if (el.type === 'shape') return findStencil(el.stencil)?.style ?? {};
  if (el.type === 'connector') return findRelation(el.relation)?.style ?? {};
  return {};
}

/**
 * Text of a stencil box: the title in bold, the stereotype (`«container»`) small and italic, then an
 * optional description in a smaller size. A container stencil only shows its title (top left).
 */
export function stencilParagraphs(def: StencilDef, title: string, description?: string): Paragraph[] {
  const size = def.style.fontSize ?? 12;
  const out: Paragraph[] = [{ runs: [{ text: title, bold: true }] }];
  if (def.container) return out;
  if (def.stereotype) out.push({ runs: [{ text: `«${def.stereotype}»`, italic: true, size: Math.max(8, size - 3) }], spaceBefore: 0 });
  if (description) out.push({ runs: [{ text: description, size: Math.max(8, size - 2) }], spaceBefore: 2 });
  return out;
}

/** A ready-to-insert shape for a stencil, centered on (cx, cy). */
export function stencilElement(def: StencilDef, id: string, cx: number, cy: number, title = tr(def.label[0], def.label[1]), description?: string): SlideElement {
  return {
    id,
    type: 'shape',
    shape: def.shape,
    stencil: def.id,
    x: Math.round((cx - def.w / 2) * 1e4) / 1e4,
    y: Math.round((cy - def.h / 2) * 1e4) / 1e4,
    w: def.w,
    h: def.h,
    paragraphs: stencilParagraphs(def, title, description),
  };
}

/**
 * Stencil for a Graph Model Studio element type (`.gmc` → native slide shapes). Unknown types fall
 * back to a light box (or a container when the element has children).
 */
export function stencilForGmcType(type: string, hasChildren: boolean): StencilDef {
  const map: Record<string, string> = {
    person: 'c4.person', softwareSystem: 'c4.system', container: 'c4.container', component: 'c4.component', codeElement: 'c4.component',
    businessActor: 'archimate.businessActor', businessRole: 'archimate.businessActor', businessProcess: 'archimate.businessProcess', businessFunction: 'archimate.businessProcess',
    businessService: 'archimate.businessService', businessObject: 'archimate.businessObject', businessEvent: 'archimate.businessProcess',
    applicationComponent: 'archimate.applicationComponent', applicationService: 'archimate.applicationService', applicationInterface: 'archimate.applicationInterface',
    applicationProcess: 'archimate.applicationService', applicationFunction: 'archimate.applicationService', dataObject: 'archimate.dataObject',
    technologyNode: 'archimate.node', device: 'archimate.node', systemSoftware: 'archimate.systemSoftware', technologyService: 'archimate.applicationService',
    artifact: 'archimate.artifact', communicationNetwork: 'archimate.technologyLayer', grouping: 'archimate.grouping', plateau: 'archimate.grouping',
    task: 'bpmn.task', userTask: 'bpmn.task', serviceTask: 'bpmn.task', subProcess: 'bpmn.lane', startEvent: 'bpmn.start', endEvent: 'bpmn.end', intermediateEvent: 'bpmn.start',
    gateway: 'bpmn.gateway', exclusiveGateway: 'bpmn.gateway', parallelGateway: 'bpmn.gateway', pool: 'bpmn.lane', lane: 'bpmn.lane',
    process: 'flow.process', decision: 'flow.decision', start: 'flow.terminator', end: 'flow.terminator', inputOutput: 'flow.io',
    actor: 'actor', seqActor: 'actor', group: 'container', node: 'box', external: 'c4.external', systemBoundary: 'c4.boundary',
  };
  const hit = findStencil(map[type]);
  if (hit && (!hasChildren || hit.container)) return hit;
  if (!hasChildren) return hit ?? findStencil('box.light')!;
  const frame = ['person', 'softwareSystem', 'container', 'component'].includes(type) ? 'c4.boundary'
    : /^(business|application|technology|data|device|systemSoftware|artifact|communicationNetwork)/.test(type) ? 'archimate.grouping'
    : 'container';
  return findStencil(frame)!;
}

/** Relation for a Graph Model Studio relation type. */
export function relationForGmcType(type: string | undefined, direction?: 'directed' | 'undirected' | 'bidirectional'): RelationDef {
  if (direction === 'undirected') return findRelation('association')!;
  if (direction === 'bidirectional') return findRelation('bidirectional')!;
  const map: Record<string, string> = { generalization: 'specialization', dependsOn: 'rel', message: 'rel', asyncMessage: 'dependency', replyMessage: 'dependency', include: 'dependency', extend: 'dependency', dependency: 'dependency', branch: 'association' };
  return findRelation(type) ?? findRelation(map[type ?? ''] ?? 'rel')!;
}

/** A laid-out Graph Model Studio view (node boxes in flow pixels), as exported by its renderer. */
export interface GmcLayout {
  nodes: { id: string; name: string; type: string; description?: string; technology?: string; parentId?: string; container: boolean; depth: number; rect: { x: number; y: number; w: number; h: number } }[];
  edges: { id: string; source: string; target: string; type?: string; direction?: 'directed' | 'undirected' | 'bidirectional'; label?: string }[];
}

export interface GmcToSlideOptions {
  /** Slide area the diagram is fitted into (inches); the drawing keeps its proportions, centred. */
  box: { x: number; y: number; w: number; h: number };
  /** Prefix of the generated element ids (to place several diagrams on one slide). */
  prefix?: string;
  /** Connector routing (default `elbow`, like Graph Model Studio's orthogonal edges). */
  route?: 'straight' | 'elbow' | 'curved';
  /** Ids already used on the slide: generated ids avoid them. */
  taken?: Iterable<string>;
  /** Group path given to every generated element (they then move together, as one PowerPoint group). */
  group?: string;
}

const cleanId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 60) || 'n';
/**
 * Native slide elements for a laid-out Graph Model Studio view: one stencil shape per element
 * (containers first, so they sit behind their children) and one connector per relation, with its
 * relation type and label. Positions come from the diagram's own layout, scaled into `box`;
 * font sizes follow the scale so labels keep their size relative to the boxes.
 */
export function gmcLayoutToElements(layout: GmcLayout, opts: GmcToSlideOptions): SlideElement[] {
  const nodes = layout.nodes.filter((n) => n.rect.w > 0 && n.rect.h > 0);
  if (!nodes.length) return [];
  const minX = Math.min(...nodes.map((n) => n.rect.x)), minY = Math.min(...nodes.map((n) => n.rect.y));
  const bw = Math.max(...nodes.map((n) => n.rect.x + n.rect.w)) - minX, bh = Math.max(...nodes.map((n) => n.rect.y + n.rect.h)) - minY;
  const s = Math.min(opts.box.w / bw, opts.box.h / bh); // inches per flow pixel
  const ox = opts.box.x + (opts.box.w - bw * s) / 2, oy = opts.box.y + (opts.box.h - bh * s) / 2;
  const pt = (px: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(px * s * 72)));
  const idOf = new Map<string, string>();
  const used = new Set<string>(opts.taken ?? []);
  for (const n of nodes) {
    let id = (opts.prefix ?? '') + cleanId(n.id);
    for (let k = 2; used.has(id); k++) id = `${(opts.prefix ?? '') + cleanId(n.id)}-${k}`;
    used.add(id);
    idOf.set(n.id, id);
  }
  const ordered = [...nodes].sort((a, b) => Number(b.container) - Number(a.container) || a.depth - b.depth);
  const out: SlideElement[] = ordered.map((n) => {
    const def = stencilForGmcType(n.type, n.container);
    const body = pt(13, 6, 18); // GMC node labels are ~13 px
    const meta = [n.description, n.technology].filter(Boolean).join(' · ');
    const style: ElementStyle = def.container ? { fontSize: pt(11, 6, 14) } : { fontSize: body };
    const paragraphs = def.container
      ? [{ runs: [{ text: n.name, bold: true }] }]
      : [{ runs: [{ text: n.name, bold: true }] }, ...(meta ? [{ runs: [{ text: meta, size: Math.max(6, body - 3) }], spaceBefore: 0 }] : [])];
    return {
      id: idOf.get(n.id)!,
      type: 'shape',
      shape: def.shape,
      stencil: def.id,
      x: r4(ox + (n.rect.x - minX) * s),
      y: r4(oy + (n.rect.y - minY) * s),
      w: r4(n.rect.w * s),
      h: r4(n.rect.h * s),
      paragraphs,
      style,
      ...(opts.group ? { group: opts.group } : {}),
    } as SlideElement;
  });
  const seen = new Set<string>();
  for (const e of layout.edges) {
    const from = idOf.get(e.source), to = idOf.get(e.target);
    if (!from || !to || from === to) continue;
    let id = `${opts.prefix ?? ''}${cleanId(`${e.source}-${e.target}`)}`;
    for (let k = 2; seen.has(id) || used.has(id); k++) id = `${opts.prefix ?? ''}${cleanId(`${e.source}-${e.target}`)}-${k}`;
    seen.add(id);
    const rel = relationForGmcType(e.type, e.direction);
    out.push({
      id,
      type: 'connector',
      from,
      to,
      route: opts.route ?? rel.route ?? 'elbow',
      relation: rel.id,
      ...(opts.group ? { group: opts.group } : {}),
      ...(e.label ? { paragraphs: [{ runs: [{ text: e.label }] }], style: { fontSize: pt(10, 6, 12) } } : {}),
    } as SlideElement);
  }
  return out;
}
