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
  { id: 'box', category: 'generic', label: ['Boîte', 'Box'], shape: 'roundRect', w: 2, h: 0.9, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 14, radius: 0.08 } },
  { id: 'box.light', category: 'generic', label: ['Boîte claire', 'Light box'], shape: 'roundRect', w: 2, h: 0.9, style: { ...LIGHT_BOX, fontSize: 14, radius: 0.08 } },
  { id: 'container', category: 'generic', label: ['Conteneur', 'Container'], shape: 'rect', w: 4.5, h: 2.6, style: { ...FRAME, fill: 'theme.accent2.lighter80', line: 'theme.accent2', dash: 'dash' }, container: true },
  { id: 'database', category: 'generic', label: ['Base de données', 'Database'], shape: 'can', w: 1.4, h: 1.1, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 13 } },
  { id: 'note', category: 'generic', label: ['Note', 'Note'], shape: 'flowChartDocument', w: 2, h: 0.9, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 12, align: 'left' } },
  { id: 'actor', category: 'generic', label: ['Acteur', 'Actor'], shape: 'ellipse', w: 1.4, h: 0.8, style: { fill: 'theme.accent1.darker25', color: LIGHT, fontSize: 13 } },

  // C4
  { id: 'c4.person', category: 'c4', label: ['Personne', 'Person'], shape: 'roundRect', w: 1.8, h: 1, style: { fill: 'theme.accent1.darker25', color: LIGHT, fontSize: 14, radius: 0.3 }, stereotype: 'person' },
  { id: 'c4.system', category: 'c4', label: ['Système', 'Software system'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'softwareSystem' },
  { id: 'c4.container', category: 'c4', label: ['Conteneur C4', 'C4 container'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'container' },
  { id: 'c4.component', category: 'c4', label: ['Composant', 'Component'], shape: 'roundRect', w: 2, h: 1, style: { fill: 'theme.accent2', color: LIGHT, fontSize: 13, radius: 0.08 }, stereotype: 'component' },
  { id: 'c4.database', category: 'c4', label: ['Base C4', 'C4 database'], shape: 'can', w: 1.6, h: 1.2, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 13 }, stereotype: 'container' },
  { id: 'c4.external', category: 'c4', label: ['Système externe', 'External system'], shape: 'roundRect', w: 2.2, h: 1.1, style: { fill: 'theme.dk1.lighter60', color: LIGHT, fontSize: 14, radius: 0.08 }, stereotype: 'external' },
  { id: 'c4.boundary', category: 'c4', label: ['Frontière', 'Boundary'], shape: 'rect', w: 5, h: 3, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40', dash: 'dash' }, container: true },

  // ArchiMate
  { id: 'archimate.businessActor', category: 'archimate', label: ['Acteur métier', 'Business actor'], shape: 'rect', w: 1.8, h: 0.8, style: { ...BUSINESS, fontSize: 12 }, stereotype: 'businessActor' },
  { id: 'archimate.businessProcess', category: 'archimate', label: ['Processus métier', 'Business process'], shape: 'homePlate', w: 2, h: 0.8, style: { ...BUSINESS, fontSize: 12 } },
  { id: 'archimate.businessService', category: 'archimate', label: ['Service métier', 'Business service'], shape: 'flowChartTerminator', w: 2, h: 0.7, style: { ...BUSINESS, fontSize: 12 } },
  { id: 'archimate.businessObject', category: 'archimate', label: ['Objet métier', 'Business object'], shape: 'rect', w: 1.8, h: 0.8, style: { ...BUSINESS, fontSize: 12 }, stereotype: 'businessObject' },
  { id: 'archimate.applicationComponent', category: 'archimate', label: ['Composant applicatif', 'Application component'], shape: 'rect', w: 2, h: 0.8, style: { ...APPLICATION, fontSize: 12 }, stereotype: 'applicationComponent' },
  { id: 'archimate.applicationService', category: 'archimate', label: ['Service applicatif', 'Application service'], shape: 'flowChartTerminator', w: 2, h: 0.7, style: { ...APPLICATION, fontSize: 12 } },
  { id: 'archimate.applicationInterface', category: 'archimate', label: ['Interface applicative', 'Application interface'], shape: 'ellipse', w: 1.8, h: 0.7, style: { ...APPLICATION, fontSize: 12 } },
  { id: 'archimate.dataObject', category: 'archimate', label: ['Objet de données', 'Data object'], shape: 'rect', w: 1.8, h: 0.8, style: { ...APPLICATION, fontSize: 12 }, stereotype: 'dataObject' },
  { id: 'archimate.node', category: 'archimate', label: ['Nœud technique', 'Technology node'], shape: 'cube', w: 2, h: 0.9, style: { ...TECHNOLOGY, fontSize: 12 } },
  { id: 'archimate.systemSoftware', category: 'archimate', label: ['Logiciel système', 'System software'], shape: 'rect', w: 1.8, h: 0.8, style: { ...TECHNOLOGY, fontSize: 12 }, stereotype: 'systemSoftware' },
  { id: 'archimate.artifact', category: 'archimate', label: ['Artefact', 'Artifact'], shape: 'flowChartDocument', w: 1.6, h: 0.8, style: { ...TECHNOLOGY, fontSize: 12 } },
  { id: 'archimate.grouping', category: 'archimate', label: ['Regroupement', 'Grouping'], shape: 'rect', w: 5, h: 2.6, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40', dash: 'dash' }, container: true },
  { id: 'archimate.businessLayer', category: 'archimate', label: ['Couche métier', 'Business layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent5.lighter60', line: 'theme.accent3' }, container: true },
  { id: 'archimate.applicationLayer', category: 'archimate', label: ['Couche applicative', 'Application layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent2.lighter80', line: 'theme.accent2' }, container: true },
  { id: 'archimate.technologyLayer', category: 'archimate', label: ['Couche technique', 'Technology layer'], shape: 'rect', w: 8, h: 1.6, style: { ...FRAME, fill: 'theme.accent6.lighter80', line: 'theme.accent6' }, container: true },

  // BPMN
  { id: 'bpmn.task', category: 'bpmn', label: ['Tâche', 'Task'], shape: 'roundRect', w: 1.8, h: 0.9, style: { ...LIGHT_BOX, fontSize: 12, radius: 0.12 } },
  { id: 'bpmn.start', category: 'bpmn', label: ['Événement de début', 'Start event'], shape: 'ellipse', w: 0.5, h: 0.5, style: { fill: LIGHT, line: 'theme.accent1', lineWidth: 1.5, color: DARK, fontSize: 9 } },
  { id: 'bpmn.end', category: 'bpmn', label: ['Événement de fin', 'End event'], shape: 'ellipse', w: 0.5, h: 0.5, style: { fill: LIGHT, line: DARK, lineWidth: 3.5, color: DARK, fontSize: 9 } },
  { id: 'bpmn.gateway', category: 'bpmn', label: ['Passerelle', 'Gateway'], shape: 'diamond', w: 0.8, h: 0.8, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 10 } },
  { id: 'bpmn.lane', category: 'bpmn', label: ['Couloir', 'Lane'], shape: 'rect', w: 9, h: 1.5, style: { ...FRAME, fill: 'none', line: 'theme.dk1.lighter40' }, container: true },

  // Flowchart
  { id: 'flow.process', category: 'flowchart', label: ['Traitement', 'Process'], shape: 'rect', w: 1.8, h: 0.8, style: { fill: 'theme.accent1', color: LIGHT, fontSize: 12 } },
  { id: 'flow.decision', category: 'flowchart', label: ['Décision', 'Decision'], shape: 'diamond', w: 1.6, h: 1, style: { fill: 'theme.accent5', line: 'theme.accent3', color: DARK, fontSize: 12 } },
  { id: 'flow.terminator', category: 'flowchart', label: ['Début / fin', 'Start / end'], shape: 'flowChartTerminator', w: 1.6, h: 0.6, style: { fill: 'theme.accent6', color: LIGHT, fontSize: 12 } },
  { id: 'flow.io', category: 'flowchart', label: ['Entrée / sortie', 'Input / output'], shape: 'parallelogram', w: 1.8, h: 0.8, style: { fill: 'theme.accent2', color: LIGHT, fontSize: 12 } },
  { id: 'flow.document', category: 'flowchart', label: ['Document', 'Document'], shape: 'flowChartDocument', w: 1.6, h: 0.9, style: { ...LIGHT_BOX, fontSize: 12 } },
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
  return hasChildren ? findStencil(type.startsWith('business') || type.startsWith('application') || type.startsWith('technology') ? 'archimate.grouping' : 'container')! : hit ?? findStencil('box.light')!;
}

/** Relation for a Graph Model Studio relation type. */
export function relationForGmcType(type: string | undefined, direction?: 'directed' | 'undirected' | 'bidirectional'): RelationDef {
  if (direction === 'undirected') return findRelation('association')!;
  if (direction === 'bidirectional') return findRelation('bidirectional')!;
  const map: Record<string, string> = { generalization: 'specialization', dependsOn: 'rel', message: 'rel', asyncMessage: 'dependency', replyMessage: 'dependency', include: 'dependency', extend: 'dependency', dependency: 'dependency', branch: 'association' };
  return findRelation(type) ?? findRelation(map[type ?? ''] ?? 'rel')!;
}
