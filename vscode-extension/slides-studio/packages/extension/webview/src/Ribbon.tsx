import { useEffect, useState, type ReactNode } from 'react';

/** Line spacing multiples offered by the ribbon (PowerPoint's list). */
const LINE_SPACINGS = [1, 1.15, 1.5, 2, 2.5, 3];
import { ICONS, diagramCategoryLabel, fmtNumber, findLayout, findPlaceholder, isDiagramSrc, paletteTokens, placeholderTable, RELATIONS, resolveSlide, round4, STENCILS, stencilElement, uniqueId, type DiagramCategory, type DiffBaseKind, type ElementStyle, type Paragraph, type RelationDef, type ShapeKind, type SlideElement, type StencilDef, tr } from '@corporate-slides/core';
import { Icon, type IconName } from './icons';
import { post } from './host';
import { currentSlide, useEditor, type RibbonTab } from './store';
import { AddSlideMenu } from './Panels';
import { Menu, PaletteMenu } from './ui';
import { alignMutations, connectMutation, groupMutations, groupState, FONT_SIZES, inlineEditor, keepFocus, ParagraphTools, ShapeGallery, stepFontSize, type AlignMode } from './Format';
import { copyFromRibbon, copyStyle, pasteFromRibbon } from './clipboard';
import { useAnchors, useDiff } from './Review';
import { MasterEditToggle, NewLayoutForm } from './MasterEdit';
import { addPlaceholder, LayoutsGallery, PLACEHOLDER_KINDS } from './LayoutDesigner';
import { startSlideShow } from './Presentation';

/* ------------------------------------------------------------------ */
/* Ribbon primitives                                                   */
/* ------------------------------------------------------------------ */

interface BtnProps {
  icon: IconName;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  testId?: string;
  title?: string;
  caret?: boolean;
}

/** Large ribbon command: 20px icon over a (two-line max) label. */
function Big({ icon, label, onClick, active, disabled, testId, title, caret }: BtnProps) {
  return (
    <button type="button" className={`rb-big${active ? ' is-active' : ''}`} onMouseDown={keepFocus} onClick={onClick} disabled={disabled} aria-pressed={active} aria-haspopup={caret ? 'menu' : undefined} data-testid={testId} title={title ?? label}>
      <Icon name={icon} size={20} />
      <span>
        {label.replace(/\S+$/, '')}
        {/* the caret stays glued to the last word, as in Office */}
        <span className="nowrap">{/\S+$/.exec(label)?.[0]}{caret && <Icon name="chevronDown" size={10} className="caret" />}</span>
      </span>
    </button>
  );
}

/** Small ribbon command: icon + optional inline label, stacked three per column. */
function Small({ icon, label, onClick, active, disabled, testId, title, iconOnly, caret }: BtnProps & { iconOnly?: boolean }) {
  return (
    <button type="button" className={`rb-small${active ? ' is-active' : ''}${iconOnly ? ' icon-only' : ''}`} onMouseDown={keepFocus} onClick={onClick} disabled={disabled} aria-pressed={active} aria-haspopup={caret ? 'menu' : undefined} aria-label={label} data-testid={testId} title={title ?? label}>
      <Icon name={icon} />
      {!iconOnly && <span>{label}</span>}
      {caret && <Icon name="chevronDown" size={10} className="caret" />}
    </button>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="rb-group" aria-label={label}>
      <div className="rb-group-body">{children}</div>
      <h3>{label}</h3>
    </section>
  );
}

const Col = ({ children }: { children: ReactNode }) => <div className="rb-col">{children}</div>;
const Row = ({ children }: { children: ReactNode }) => <div className="rb-row">{children}</div>;

/* ------------------------------------------------------------------ */
/* Shared actions                                                      */
/* ------------------------------------------------------------------ */

function useActions() {
  const master = useEditor((s) => s.master);
  const slide = useEditor(currentSlide);
  const { mutate, select } = useEditor.getState();
  const W = master?.dimensions.width ?? 13.33;
  const H = master?.dimensions.height ?? 7.5;
  const center = (w: number, h: number) => ({ x: round4((W - w) / 2), y: round4((H - h) / 2), w, h });
  const add = (el: Omit<SlideElement, 'id'> & { type: SlideElement['type'] }) => {
    if (!slide || !master) return;
    const id = uniqueId(el.type, slide.elements.map((e) => e.id));
    mutate([{ kind: 'addElement', slideId: slide.id, element: { ...el, id } as SlideElement }]);
    select(slide.id, [id]);
  };
  return {
    addText: () => add({ type: 'text', ...center(5, 1), paragraphs: [{ runs: [{ text: tr('Nouveau texte', 'New text') }] }] } as never),
    addShape: (shape: ShapeKind) => add({ type: 'shape', shape, ...(shape === 'line' ? center(3, 0) : SQUARE.has(shape) ? center(2, 2) : shape === 'can' ? center(1.6, 2) : center(3, 1.5)) } as never),
    addTable: () => {
      // An empty table placeholder of the layout takes the table, with its starting grid.
      const layout = slide && master && !useEditor.getState().design ? findLayout(master, slide.layout) : undefined;
      const ph = layout?.placeholders.find((p) => p.type === 'tbl' && !slide!.elements.some((e) => e.placeholder && findPlaceholder(layout, e.placeholder) === p));
      add(ph ? ({ type: 'table', placeholder: ph.key, ...placeholderTable(ph) } as never) : ({ type: 'table', ...center(8, 2), ...placeholderTable(undefined) } as never));
    },
  };
}

/** Shapes drawn square by default. */
const SQUARE = new Set<ShapeKind>(['ellipse', 'star5', 'pentagon', 'hexagon', 'octagon', 'plus', 'donut', 'cube', 'diamond']);

function ShapesMenu({ big, disabled }: { big?: boolean; disabled?: boolean }) {
  const { addShape } = useActions();
  return (
    <ShapeGallery
      onPick={addShape}
      trigger={(open) => (big ? <Big icon="shape" label={tr("Formes", "Shapes")} caret testId="add-shape" disabled={disabled} onClick={open} /> : <Small icon="shape" label={tr("Formes", "Shapes")} testId="add-shape" disabled={disabled} onClick={open} />)}
    />
  );
}

const DIAGRAM_CATEGORIES: DiagramCategory[] = ['generic', 'c4', 'archimate', 'bpmn', 'flowchart'];

/** Ready-made diagram boxes (stencils), grouped by notation; inserted at the centre of the slide. */
function StencilsMenu({ disabled }: { disabled?: boolean }) {
  const slide = useEditor(currentSlide);
  const master = useEditor((s) => s.master);
  const { mutate, select } = useEditor.getState();
  const insert = (def: StencilDef) => {
    if (!slide || !master) return;
    const id = uniqueId(def.id.split('.').pop()!, slide.elements.map((e) => e.id));
    const el = stencilElement(def, id, master.dimensions.width / 2, master.dimensions.height / 2);
    // A frame goes behind what is already on the slide, so it can hold existing boxes.
    mutate([{ kind: 'addElement', slideId: slide.id, element: el }, ...(def.container ? [{ kind: 'reorderElement' as const, slideId: slide.id, elementId: id, direction: 'back' as const }] : [])]);
    select(slide.id, [id]);
  };
  return (
    <Menu testId="stencils-menu" trigger={(open) => <Big icon="shape" label={tr('Boîtes de diagramme', 'Diagram boxes')} caret testId="add-stencil" disabled={disabled} onClick={open} />}>
      {(close) => (
        <div className="stencil-menu">
          {DIAGRAM_CATEGORIES.map((c) => (
            <div key={c} className="stencil-cat">
              <h4>{diagramCategoryLabel(c)}</h4>
              {STENCILS.filter((s) => s.category === c).map((s) => (
                <button key={s.id} type="button" role="menuitem" className="menu-item stencil-item" data-testid={`stencil-${s.id}`} onClick={() => (close(), insert(s))}>
                  <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true"><path d={ICONS[s.icon]?.d ?? ''} fill="currentColor" /></svg>
                  {tr(s.label[0], s.label[1])}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </Menu>
  );
}

/**
 * Relation type: sets it on the selected connectors, or links the two selected elements with it.
 */
function RelationMenu({ disabled }: { disabled?: boolean }) {
  const slide = useEditor(currentSlide);
  const selected = useEditor((s) => s.selected);
  const { mutate, select } = useEditor.getState();
  const els = slide ? slide.elements.filter((e) => selected.includes(e.id)) : [];
  const connectors = els.filter((e) => e.type === 'connector');
  const pair = els.filter((e) => e.type !== 'connector');
  const can = connectors.length > 0 || pair.length === 2;
  const apply = (rel: RelationDef) => {
    if (!slide) return;
    if (connectors.length) {
      mutate(connectors.map((c) => ({ kind: 'updateElement' as const, slideId: slide.id, elementId: c.id, patch: { relation: rel.id, ...(rel.route ? { route: rel.route } : {}) } })));
      return;
    }
    const { m, id } = connectMutation(slide, pair[0]!.id, pair[1]!.id, rel.route ?? 'straight');
    mutate([m, { kind: 'updateElement', slideId: slide.id, elementId: id, patch: { relation: rel.id } }]);
    select(slide.id, [id]);
  };
  return (
    <Menu testId="relations-menu" trigger={(open) => <Big icon="connector" label={tr('Type de relation', 'Relation type')} caret testId="relation-type" disabled={disabled || !can} title={can ? undefined : tr('Sélectionnez un connecteur, ou deux éléments à relier', 'Select a connector, or two elements to connect')} onClick={open} />}>
      {(close) => (
        <div className="stencil-menu">
          {(['generic', 'archimate', 'bpmn', 'flowchart'] as DiagramCategory[]).map((c) => (
            <div key={c} className="stencil-cat">
              <h4>{diagramCategoryLabel(c)}</h4>
              {RELATIONS.filter((r) => r.category === c).map((r) => (
                <button key={r.id} type="button" role="menuitem" className={`menu-item${connectors.length && connectors.every((x) => x.type === 'connector' && x.relation === r.id) ? ' is-current' : ''}`} data-testid={`relation-${r.id}`} onClick={() => (close(), apply(r))}>
                  {tr(r.label[0], r.label[1])}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </Menu>
  );
}

/** Connector tool: links the two selected elements, or starts the click-source-then-target mode. */
function ConnectButton({ disabled }: { disabled?: boolean }) {
  const slide = useEditor(currentSlide);
  const selected = useEditor((s) => s.selected);
  const connectFrom = useEditor((s) => s.connectFrom);
  const { mutate, select, set } = useEditor.getState();
  const pair = slide ? selected.filter((id) => slide.elements.some((e) => e.id === id && e.type !== 'connector')) : [];
  return (
    <Big
      icon="connector"
      label={tr("Relier", "Connect")}
      testId="connect"
      active={connectFrom !== null}
      disabled={disabled}
      title={pair.length === 2 ? tr('Relier les deux éléments sélectionnés', 'Connect the two selected elements') : tr("Relier deux formes : cliquez sur la forme de départ puis sur celle d'arrivée (Échap pour annuler)", "Connect two shapes: click the start shape, then the end shape (Esc to cancel)")}
      onClick={() => {
        if (!slide) return;
        if (connectFrom !== null) return set({ connectFrom: null });
        if (pair.length === 2) {
          const { m, id } = connectMutation(slide, pair[0]!, pair[1]!);
          mutate([m]);
          select(slide.id, [id]);
        } else set({ connectFrom: '' });
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Title bar (quick access toolbar)                                    */
/* ------------------------------------------------------------------ */

function TitleBar() {
  const fileName = useEditor((s) => s.fileName);
  const doc = useEditor((s) => s.doc);
  const pending = useEditor((s) => s.pending.size);
  const readOnly = useEditor((s) => s.readOnly);
  const review = useEditor((s) => s.review);
  return (
    <header className="titlebar" role="toolbar" aria-label={tr("Accès rapide", "Quick access")}>
      <div className="qat">
        <button type="button" className="ibtn" aria-label={tr("Enregistrer (Ctrl+S)", "Save (Ctrl+S)")} title={tr("Enregistrer (Ctrl+S)", "Save (Ctrl+S)")} disabled={readOnly} onClick={() => post({ type: 'save' })}><Icon name="save" /></button>
        <button type="button" className="ibtn" aria-label={tr("Annuler (Ctrl+Z)", "Undo (Ctrl+Z)")} title={tr("Annuler (Ctrl+Z)", "Undo (Ctrl+Z)")} data-testid="undo" disabled={readOnly} onClick={() => (useEditor.getState().design ? useEditor.getState().designUndo() : post({ type: 'undo' }))}><Icon name="undo" /></button>
        <button type="button" className="ibtn" aria-label={tr("Rétablir (Ctrl+Y)", "Redo (Ctrl+Y)")} title={tr("Rétablir (Ctrl+Y)", "Redo (Ctrl+Y)")} data-testid="redo" disabled={readOnly} onClick={() => (useEditor.getState().design ? useEditor.getState().designUndo(true) : post({ type: 'redo' }))}><Icon name="redo" /></button>
      </div>
      <div className="title">
        <span className="file-name" title={fileName}>{fileName}</span>
        {review && <span className={`chip chip-${review.side}`} title={tr("Révision ouverte depuis la merge request", "Revision opened from the merge request")}>{review.mr} · {review.side === 'new' ? tr('version modifiée', 'changed version') : tr('version de base', 'base version')}</span>}
        {readOnly && <span className="chip">{tr('Lecture seule', 'Read-only')}</span>}
      </div>
      <div className="title-actions">
        <div className="seg" role="group" aria-label={tr("Mode d'édition", "Editing mode")}>
          <button type="button" className="ibtn is-active" aria-pressed>{tr('Visuel', 'Visual')}</button>
          <button type="button" className="ibtn" title={tr("Ouvrir la source dans l'éditeur de texte", "Open the source in the text editor")} data-testid="open-source" onClick={() => post({ type: 'openSource' })}>Source</button>
        </div>
        <div className="split" role="group" aria-label={tr('Diaporama', 'Slide show')}>
          <button type="button" className="ibtn has-label" data-testid="start-slideshow" disabled={!doc} title={tr('Diaporama depuis le début (F5)', 'Slide show from the beginning (F5)')} onClick={() => startSlideShow(false)}>
            <Icon name="play" /> {tr('Diaporama', 'Slide show')}
          </button>
          <Menu
            testId="slideshow-menu"
            trigger={(open) => (
              <button type="button" className="ibtn split-caret" disabled={!doc} aria-haspopup="menu" aria-label={tr('Options du diaporama', 'Slide show options')} title={tr('Options du diaporama', 'Slide show options')} data-testid="slideshow-options" onClick={open}>
                <Icon name="chevronDown" size={10} />
              </button>
            )}
          >
            {(close) => (
              <>
                <button type="button" role="menuitem" className="menu-item" data-testid="slideshow-start" onClick={() => (close(), startSlideShow(false))}>
                  <Icon name="play" /> {tr('À partir du début', 'From beginning')} <kbd>F5</kbd>
                </button>
                <button type="button" role="menuitem" className="menu-item" data-testid="slideshow-current" onClick={() => (close(), startSlideShow(true))}>
                  <Icon name="slideshow" /> {tr('À partir de la diapositive actuelle', 'From current slide')} <kbd>{tr('Maj+F5', 'Shift+F5')}</kbd>
                </button>
                <p className="menu-note">{tr('→ / Espace : suivante · ← : précédente · B : écran noir · Échap : quitter', '→ / Space: next · ←: previous · B: black screen · Esc: exit')}</p>
              </>
            )}
          </Menu>
        </div>
        <button type="button" className="ibtn is-primary has-label" data-testid="export" disabled={!doc || pending > 0} onClick={() => post({ type: 'export' })}>
          <Icon name="download" /> {tr('Exporter .pptx', 'Export .pptx')}
        </button>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

function HomeTab() {
  const slide = useEditor(currentSlide);
  const doc = useEditor((s) => s.doc);
  const selected = useEditor((s) => s.selected);
  const readOnly = useEditor((s) => s.readOnly);
  const painter = useEditor((s) => s.painter);
  const { mutate } = useEditor.getState();
  const els = slide?.elements.filter((e) => selected.includes(e.id)) ?? [];
  return (
    <>
      <Group label={tr('Presse-papiers', 'Clipboard')}>
        <Big icon="paste" label={tr("Coller", "Paste")} testId="paste" disabled={!slide || readOnly} title={tr("Coller (Ctrl+V) : éléments, objets PowerPoint, texte, image ou tableau Excel", "Paste (Ctrl+V): elements, PowerPoint objects, text, picture or Excel table")} onClick={() => void pasteFromRibbon()} />
        <Col>
          <Small icon="cut" label={tr("Couper", "Cut")} testId="cut" disabled={!els.length || readOnly} title={tr("Couper (Ctrl+X)", "Cut (Ctrl+X)")} onClick={() => copyFromRibbon(true)} />
          <Small icon="copy" label={tr("Copier", "Copy")} testId="copy" disabled={!els.length} title={tr("Copier (Ctrl+C)", "Copy (Ctrl+C)")} onClick={() => copyFromRibbon(false)} />
          <Small
            icon="brush"
            label={tr("Reproduire la mise en forme", "Format painter")}
            testId="format-painter"
            active={!!painter}
            disabled={(els.length !== 1 && !painter) || readOnly}
            title={tr("Copier la mise en forme de l’élément sélectionné puis cliquer l’élément cible (Ctrl+Maj+C / Ctrl+Maj+V)", "Copy the formatting of the selected element, then click the target element (Ctrl+Shift+C / Ctrl+Shift+V)")}
            onClick={() => useEditor.getState().set({ painter: painter ? null : copyStyle() })}
          />
        </Col>
      </Group>
      <Group label={tr("Diapositives", "Slides")}>
        <AddSlideMenu trigger={(open) => <Big icon="plus" label={tr("Nouvelle diapositive", "New slide")} caret testId="add-slide" disabled={readOnly} onClick={open} />} />
        <Col>
          <Small icon="duplicate" label={tr("Dupliquer", "Duplicate")} disabled={!slide || readOnly} onClick={() => slide && doc && mutate([{ kind: 'duplicateSlide', slideId: slide.id, newSlideId: uniqueId(slide.id.replace(/-\d+$/, '') || 'slide', doc.slides.map((x) => x.id)) }])} />
          <Small icon="trash" label={tr("Supprimer", "Delete")} disabled={!slide || readOnly || (doc?.slides.length ?? 0) <= 1} onClick={() => slide && mutate([{ kind: 'deleteSlide', slideId: slide.id }])} />
        </Col>
      </Group>
      <Group label={tr("Police", "Font")}>
        <FontTools />
      </Group>
      <Group label={tr("Paragraphe", "Paragraph")}>
        <ParagraphTools disabled={readOnly} />
        <AlignTools />
      </Group>
      <Group label={tr("Organiser", "Arrange")}>
        <ArrangeTools />
      </Group>
    </>
  );
}

/** Text-capable elements of the selection (and the one being edited). */
function useTextTargets() {
  const slide = useEditor(currentSlide);
  const selected = useEditor((s) => s.selected);
  const editingId = useEditor((s) => s.editingId);
  const ids = editingId ? [editingId] : selected;
  const els = slide?.elements.filter((e) => ids.includes(e.id) && (e.type === 'text' || (e.type === 'shape' && e.shape !== 'line') || e.type === 'table')) ?? [];
  const style = (patch: Partial<Record<keyof ElementStyle, unknown>>) => slide && els.length && useEditor.getState().mutate(els.map((e) => ({ kind: 'updateElement' as const, slideId: slide.id, elementId: e.id, patch: { style: patch } })));
  return { slide, els, style, editing: !!editingId };
}

/** Re-render when the text selection moves (font size / marks shown for the selection). */
function useSelectionTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    document.addEventListener('selectionchange', on);
    return () => document.removeEventListener('selectionchange', on);
  }, []);
}

/**
 * Font group. While editing, size / color / clear apply to the selected characters (runs); with
 * a caret only, or on selected elements, they set the element style.
 */
function FontTools() {
  useSelectionTick();
  const master = useEditor((s) => s.master);
  const readOnly = useEditor((s) => s.readOnly);
  const { slide, els, style, editing } = useTextTargets();
  const ed = editing ? inlineEditor.current : null;
  // While a text is edited, every format goes to the selected characters (or the word at the caret),
  // never to the whole box; a table with no characters selected formats its selected cells.
  const runs = !!ed && (!ed.formatCells || ed.hasSelection());
  const resolved = slide && master ? new Map(resolveSlide(slide, master).elements.map((r) => [r.element.id, r.style])) : new Map();
  const first = els[0] ? resolved.get(els[0].id) : undefined;
  const size = (ed?.formatCells && !ed.hasSelection() ? ed.cellStyle?.()?.size : undefined) ?? (runs || editing ? ed?.selectionSize() : null) ?? (els.length && els.every((e) => resolved.get(e.id)?.fontSize === first?.fontSize) ? first?.fontSize : undefined);
  const off = readOnly || !els.length;
  // In a table: selected characters → runs; otherwise the selected cells (never the whole table).
  const cells = !runs && ed?.formatCells ? ed : null;
  const cellLook = cells?.cellStyle?.() ?? null;
  const setSize = (v: number) => (runs ? ed!.format({ size: v }) : cells ? cells.formatCells!({ size: v }) : style({ fontSize: v }));
  const setColor = (v: string | null) => (runs ? ed!.format({ color: v }) : cells ? cells.formatCells!({ color: v }) : style({ color: v }));
  const toggle = (k: 'bold' | 'italic' | 'underline') => {
    if (cells) return cells.formatCells!({ [k]: cellLook?.[k] ? null : true });
    if (runs) return void ed!.format({ [k]: true });
    else style({ [k]: els.every((e) => !!e.style?.[k]) ? null : true });
  };
  const on = (k: 'bold' | 'italic' | 'underline') => {
    if (cells) return !!cellLook?.[k];
    if (editing) {
      try {
        return document.queryCommandState(k);
      } catch {
        return false;
      }
    }
    return els.length > 0 && els.every((e) => !!e.style?.[k]);
  };
  // Small caps / all caps: selected characters while editing, else the whole text of the elements.
  const selCaps = () => {
    const n = window.getSelection()?.anchorNode;
    const el = n ? (n.nodeType === Node.TEXT_NODE ? n.parentElement : (n as HTMLElement)) : null;
    return el?.closest<HTMLElement>('[data-caps]')?.dataset.caps;
  };
  const capsOn = (v: 'small' | 'all') => (runs ? (selCaps() ?? first?.caps) === v : cells ? cellLook?.caps === v : els.length > 0 && els.every((e) => resolved.get(e.id)?.caps === v));
  const setCaps = (v: 'small' | 'all') => {
    if (runs) return void ed!.format({ caps: capsOn(v) ? (first?.caps === v ? 'none' : null) : v });
    // Table being edited, no characters selected: the selected cells.
    if (cells) return void cells.formatCells!({ caps: cellLook?.caps === v ? null : v });
    style({ caps: els.every((e) => e.style?.caps === v) ? null : v });
  };
  const capsOff = off;
  const fonts = master ? [...new Set([master.theme.fonts.heading, master.theme.fonts.body, ...master.constraints.allowedFonts])] : [];
  const setFace = (v: string | null) => (runs ? ed!.format({ font: v }) : style({ fontFace: v }));
  const selFace = runs ? (() => {
    const n = window.getSelection()?.anchorNode;
    const el = n ? (n.nodeType === Node.TEXT_NODE ? n.parentElement : (n as HTMLElement)) : null;
    return el?.closest<HTMLElement>('[data-font]')?.dataset.font;
  })() : undefined;
  const face = selFace ?? els[0]?.style?.fontFace;
  const faceLabel = face === 'theme.heading' ? master?.theme.fonts.heading : face === 'theme.body' ? master?.theme.fonts.body : face ?? first?.fontFace ?? '—';
  const color = els[0]?.style?.color;
  const colorHex = master && color ? (color.startsWith('theme.') ? paletteTokens(master).find((t) => t.token === color)?.hex : color.replace('#', '')) : undefined;
  return (
    <div className="rb-col">
      <div className="rb-row">
        <Menu testId="font-face-menu" trigger={(open) => (
          <button type="button" className="rb-small rb-field rb-face" disabled={off} onMouseDown={keepFocus} onClick={open} title={tr('Police', 'Font')} data-testid="font-face">
            <span>{faceLabel}</span> <Icon name="chevronDown" size={10} />
          </button>
        )}>
          {(close) => (
            <>
              <button type="button" role="menuitem" className="menu-item" onMouseDown={keepFocus} onClick={() => (close(), setFace(null))}>{tr('Police de la disposition', 'Layout font')}</button>
              {master && <button type="button" role="menuitem" className="menu-item" style={{ fontFamily: master.theme.fonts.heading }} onMouseDown={keepFocus} onClick={() => (close(), setFace('theme.heading'))}>{tr('Titres', 'Headings')} — {master.theme.fonts.heading}</button>}
              {master && <button type="button" role="menuitem" className="menu-item" style={{ fontFamily: master.theme.fonts.body }} onMouseDown={keepFocus} onClick={() => (close(), setFace('theme.body'))}>{tr('Corps', 'Body')} — {master.theme.fonts.body}</button>}
              {fonts.map((f) => <button key={f} type="button" role="menuitem" className="menu-item" style={{ fontFamily: f }} onMouseDown={keepFocus} onClick={() => (close(), setFace(f))}>{f}</button>)}
            </>
          )}
        </Menu>
        <Menu testId="font-size-menu" trigger={(open) => (
          <button type="button" className="rb-small rb-field rb-size" disabled={off} onMouseDown={keepFocus} onClick={open} title={tr('Taille de police', 'Font size')} data-testid="font-size">
            <span>{size !== undefined && size !== null ? `${size} pt` : '—'}</span> <Icon name="chevronDown" size={10} />
          </button>
        )}>
          {(close) => FONT_SIZES.map((v) => (
            <button key={v} type="button" role="menuitem" className={`menu-item${v === size ? ' is-current' : ''}`} onMouseDown={keepFocus} onClick={() => (close(), setSize(v))}>{v} pt</button>
          ))}
        </Menu>
        <Small iconOnly icon="fontGrow" label={tr("Augmenter la taille de police", "Increase font size")} disabled={off} testId="font-grow" onClick={() => setSize(stepFontSize(size ?? 18, 1))} />
        <Small iconOnly icon="fontShrink" label={tr("Réduire la taille de police", "Decrease font size")} disabled={off} testId="font-shrink" onClick={() => setSize(stepFontSize(size ?? 18, -1))} />
      </div>
      <div className="rb-row">
        <Small iconOnly icon="bold" label={tr("Gras (Ctrl+B)", "Bold (Ctrl+B)")} active={on('bold')} disabled={off} testId="bold" onClick={() => toggle('bold')} />
        <Small iconOnly icon="italic" label={tr("Italique (Ctrl+I)", "Italic (Ctrl+I)")} active={on('italic')} disabled={off} testId="italic" onClick={() => toggle('italic')} />
        <Small iconOnly icon="underline" label={tr("Souligné (Ctrl+U)", "Underline (Ctrl+U)")} active={on('underline')} disabled={off} testId="underline" onClick={() => toggle('underline')} />
        <Small iconOnly icon="smallCaps" label={tr("Petites majuscules", "Small caps")} title={tr("Petites majuscules : texte sélectionné, sinon tout le texte de l’objet", "Small caps: the selected text, else the whole text of the object")} active={!capsOff && capsOn('small')} disabled={capsOff} testId="small-caps" onClick={() => setCaps('small')} />
        <Small iconOnly icon="allCaps" label={tr("Tout en majuscules", "All caps")} title={tr("Tout en majuscules : texte sélectionné, sinon tout le texte de l’objet", "All caps: the selected text, else the whole text of the object")} active={!capsOff && capsOn('all')} disabled={capsOff} testId="all-caps" onClick={() => setCaps('all')} />
        <PaletteMenu
          testId="color-text-menu"
          value={runs ? undefined : cells ? (cellLook?.color ?? undefined) : color}
          onChange={setColor}
          trigger={(open) => (
            <button type="button" className="rb-small icon-only rb-swatch" disabled={off} onMouseDown={keepFocus} onClick={open} title={runs ? tr('Couleur du texte sélectionné', 'Color of the selected text') : tr('Couleur du texte', 'Text color')} aria-label={tr('Couleur du texte', 'Text color')} data-testid="color-text">
              <Icon name="text" />
              <span className="rb-swatch-bar" style={{ background: colorHex ? `#${colorHex}` : 'var(--fg)' }} />
            </button>
          )}
        />
        <Small iconOnly icon="clearFormat" label={tr("Effacer la mise en forme", "Clear formatting")} disabled={off} testId="clear-format" onClick={() => (runs ? ed!.format('clear') : ed?.formatCells ? ed.formatCells('clear') : style({ bold: null, italic: null, underline: null, caps: null, color: null, fontSize: null, fontFace: null }))} />
      </div>
    </div>
  );
}

/** Horizontal and vertical text alignment of the text elements. */
function AlignTools() {
  const readOnly = useEditor((s) => s.readOnly);
  const master = useEditor((s) => s.master);
  useSelectionTick();
  const { slide, els, style: elStyle, editing } = useTextTargets();
  const ed = editing ? inlineEditor.current : null;
  const resolved = slide && master ? new Map(resolveSlide(slide, master).elements.map((r) => [r.element.id, r.style])) : new Map();
  const look = ed?.formatCells ? ed.cellStyle?.() : undefined;
  const style = (p: { align?: string; valign?: string }) => {
    if (ed?.formatCells) return ed.formatCells(p);
    // Editing a text: the alignment belongs to the paragraphs under the caret / selection only.
    if (ed && p.align) {
      const { paragraphs, from, to } = ed.read();
      return ed.replace(paragraphs.map((x, i) => (i < from || i > to ? x : { ...x, align: p.align as Paragraph['align'] })));
    }
    elStyle(p);
  };
  const caretAlign = ed && !ed.formatCells ? (() => {
    const { paragraphs, from } = ed.read();
    return paragraphs[from]?.align;
  })() : undefined;
  const all = (k: 'align' | 'valign', v: string) => (k === 'align' && caretAlign ? caretAlign === v : look !== undefined ? (look?.[k] ?? (k === 'valign' ? 'middle' : 'left')) === v : els.length > 0 && els.every((e) => resolved.get(e.id)?.[k] === v));
  const off = readOnly || !els.length;
  // Line spacing: the paragraphs under the caret / selection while editing, else the elements' text.
  const inText = ed && !ed.formatCells ? ed.read() : null;
  const spacing = inText ? (inText.paragraphs[inText.from]?.lineSpacing ?? resolved.get(els[0]?.id)?.lineSpacing) : els.length && els.every((e) => resolved.get(e.id)?.lineSpacing === resolved.get(els[0]!.id)?.lineSpacing) ? resolved.get(els[0]!.id)?.lineSpacing : undefined;
  const setSpacing = (v: number) => {
    if (inText) {
      const own = resolved.get(els[0]?.id)?.lineSpacing ?? 1;
      return ed!.replace(inText.paragraphs.map((x, i) => {
        if (i < inText.from || i > inText.to) return x;
        const { lineSpacing: _l, ...rest } = x;
        return v === own ? rest : { ...rest, lineSpacing: v };
      }));
    }
    elStyle({ lineSpacing: v === 1 ? null : v } as never);
  };
  return (
    <div className="rb-col">
      <div className="rb-row">
        {(['left', 'center', 'right', 'justify'] as const).map((a) => (
          <Small key={a} iconOnly icon={a === 'left' ? 'alignLeft' : a === 'center' ? 'alignCenter' : a === 'right' ? 'alignRight' : 'alignJustify'} label={{ left: tr('Aligner à gauche', 'Align left'), center: tr('Centrer', 'Center'), right: tr('Aligner à droite', 'Align right'), justify: tr('Justifier', 'Justify') }[a]} active={all('align', a)} disabled={off} testId={`text-align-${a}`} onClick={() => style({ align: a })} />
        ))}
      </div>
      <div className="rb-row">
        {(['top', 'middle', 'bottom'] as const).map((a) => (
          <Small key={a} iconOnly icon={a === 'top' ? 'vTop' : a === 'middle' ? 'vMiddle' : 'vBottom'} label={{ top: tr('Texte en haut', 'Text at top'), middle: tr('Texte au milieu', 'Text in the middle'), bottom: tr('Texte en bas', 'Text at bottom') }[a]} active={all('valign', a)} disabled={off} testId={`text-valign-${a}`} onClick={() => style({ valign: a })} />
        ))}
        <Menu testId="line-spacing-menu" trigger={(open) => <Small iconOnly icon="lineSpacing" label={tr('Interligne', 'Line spacing')} title={tr('Interligne : paragraphes sous le curseur ou la sélection pendant la saisie, sinon tout le texte de l’objet', 'Line spacing: the paragraphs under the caret or selection while typing, else the whole text of the object')} disabled={off || els.every((e) => e.type === 'table')} testId="line-spacing" onClick={open} />}>
          {(close) => LINE_SPACINGS.map((v) => (
            <button key={v} type="button" role="menuitem" className={`menu-item${v === spacing ? ' is-current' : ''}`} onMouseDown={keepFocus} onClick={() => (close(), setSpacing(v))} data-testid={`line-spacing-${v}`}>
              {fmtNumber(v, 2)}
            </button>
          ))}
        </Menu>
      </div>
    </div>
  );
}

/** Stacking order and alignment of the selection (single element: against the slide). */
function ArrangeTools() {
  const slide = useEditor(currentSlide);
  const master = useEditor((s) => s.master);
  const selected = useEditor((s) => s.selected);
  const readOnly = useEditor((s) => s.readOnly);
  const { mutate } = useEditor.getState();
  const rs = slide && master ? resolveSlide(slide, master).elements.filter((r) => selected.includes(r.element.id)) : [];
  const off = readOnly || !rs.length || !slide || !master;
  const order = (direction: 'front' | 'forward' | 'backward' | 'back') => slide && mutate(rs.map((r) => ({ kind: 'reorderElement' as const, slideId: slide.id, elementId: r.element.id, direction })));
  const align = (mode: AlignMode) => slide && master && mutate(alignMutations(slide.id, rs, mode, { w: master.dimensions.width, h: master.dimensions.height }));
  const item = (icon: IconName, label: string, run: () => void, close: () => void, testId?: string) => (
    <button key={label} type="button" role="menuitem" className="menu-item" data-testid={testId} onMouseDown={keepFocus} onClick={() => (close(), run())}>
      <Icon name={icon} /> {label}
    </button>
  );
  return (
    <Col>
      <Menu testId="order-menu" trigger={(open) => <Small icon="layers" label={tr('Ordre', 'Order')} caret disabled={off} testId="order" onClick={open} />}>
        {(close) => (
          <>
            {item('front', tr('Mettre au premier plan', 'Bring to front'), () => order('front'), close, 'order-front')}
            {item('forward', tr('Avancer', 'Bring forward'), () => order('forward'), close)}
            {item('backward', tr('Reculer', 'Send backward'), () => order('backward'), close)}
            {item('back', tr('Mettre à l’arrière-plan', 'Send to back'), () => order('back'), close, 'order-back')}
          </>
        )}
      </Menu>
      <Menu testId="group-menu" trigger={(open) => <Small icon="group" label={tr('Grouper', 'Group')} caret disabled={off} testId="group" onClick={open} />}>
        {(close) => (
          <>
            {groupState(rs, useEditor.getState().groupScope).canGroup && item('group', tr('Grouper (Ctrl+G)', 'Group (Ctrl+G)'), () => slide && mutate(groupMutations(slide, rs.map((r) => r.element.id), true, useEditor.getState().groupScope)), close, 'group-on')}
            {groupState(rs, useEditor.getState().groupScope).canUngroup && item('ungroup', tr('Dissocier (Ctrl+Maj+G)', 'Ungroup (Ctrl+Shift+G)'), () => slide && mutate(groupMutations(slide, rs.map((r) => r.element.id), false, useEditor.getState().groupScope)), close, 'group-off')}
          </>
        )}
      </Menu>
      <Menu testId="align-menu" trigger={(open) => <Small icon="alignCenter" label={rs.length > 1 ? tr('Aligner', 'Align') : tr('Aligner sur la diapositive', 'Align to slide')} caret disabled={off} testId="align" onClick={open} />}>
        {(close) => (
          <>
            {item('alignLeft', tr('Aligner à gauche', 'Align left'), () => align('left'), close, 'align-left')}
            {item('alignCenter', tr('Centrer horizontalement', 'Center horizontally'), () => align('hcenter'), close)}
            {item('alignRight', tr('Aligner à droite', 'Align right'), () => align('right'), close)}
            {item('vTop', tr('Aligner en haut', 'Align top'), () => align('top'), close)}
            {item('vMiddle', tr('Centrer verticalement', 'Center vertically'), () => align('vcenter'), close)}
            {item('vBottom', tr('Aligner en bas', 'Align bottom'), () => align('bottom'), close)}
            {rs.length >= 3 && item('alignJustify', tr('Répartir horizontalement', 'Distribute horizontally'), () => align('hdistribute'), close)}
            {rs.length >= 3 && item('alignJustify', tr('Répartir verticalement', 'Distribute vertically'), () => align('vdistribute'), close)}
          </>
        )}
      </Menu>
    </Col>
  );
}

function InsertTab() {
  const slide = useEditor(currentSlide);
  const readOnly = useEditor((s) => s.readOnly);
  const { addText, addTable } = useActions();
  const design = useEditor((s) => !!s.design);
  const off = !slide || readOnly;
  return (
    <>
      {design && (
        <Group label={tr('Disposition', 'Layout')}>
          <Menu testId="placeholder-menu" trigger={(open) => <Big icon="layoutAdd" label={tr('Espace réservé', 'Placeholder')} caret testId="add-placeholder" onClick={open} />}>
            {(close) =>
              PLACEHOLDER_KINDS.map((k) => (
                <button key={k.type} type="button" role="menuitem" className="menu-item" data-testid={`placeholder-${k.type}`} onClick={() => (close(), addPlaceholder(k.type))}>
                  {k.label}
                </button>
              ))
            }
          </Menu>
        </Group>
      )}
      <Group label={tr("Éléments", "Elements")}>
        <Big icon="text" label={tr("Zone de texte", "Text box")} testId="add-text" disabled={off} onClick={addText} />
        <ShapesMenu big disabled={off} />
        <ConnectButton disabled={off} />
        <Big icon="image" label="Image" disabled={off} onClick={() => slide && post({ type: 'pickImage', slideId: slide.id })} />
        <Big icon="table" label={tr("Tableau", "Table")} disabled={off} onClick={addTable} />
      </Group>
      <Group label={tr("Diagrammes", "Diagrams")}>
        <StencilsMenu disabled={off} />
        <RelationMenu disabled={off} />
        <Big icon="diagram" label={tr("Diagramme GMC", "GMC diagram")} testId="insert-gmc" disabled={off} title={tr("Créer ou insérer un diagramme Graph Model Studio (.gmc)", "Create or insert a Graph Model Studio diagram (.gmc)")} onClick={() => useEditor.getState().set({ gmcDialog: true })} />
      </Group>
    </>
  );
}

/** Design: master editing (this slide / every slide) and new layouts. */
function DesignTab() {
  const slide = useEditor(currentSlide);
  const readOnly = useEditor((s) => s.readOnly);
  const masterEdit = useEditor((s) => s.masterEdit);
  const { set, select, mutate } = useEditor.getState();
  const overrides = Object.keys(slide?.masterOverrides ?? {});
  const off = !slide || readOnly;
  return (
    <>
      <Group label={tr('Masque', 'Master')}>
        <Big
          icon="masterEdit"
          label={tr('Modifier le masque', 'Edit master')}
          testId="toggle-master-edit"
          active={!!masterEdit}
          disabled={off}
          title={tr('Concevoir la disposition de la diapositive comme une diapositive (formes, textes, images, espaces réservés…)', 'Design the slide’s layout like a slide (shapes, texts, pictures, placeholders…)')}
          onClick={() => {
            const st = useEditor.getState();
            if (st.design) return st.exitDesign();
            if (masterEdit) return set({ masterEdit: null, masterSel: null });
            if (slide) select(slide.id, []);
            st.enterDesign();
          }}
        />
        <Col>
          {masterEdit && <MasterEditToggle disabled={off} />}
          <Small
            icon="refresh"
            label={`${tr('Rétablir le masque', 'Reset to master')}${overrides.length ? ` (${overrides.length})` : ''}`}
            testId="reset-master-overrides"
            disabled={off || !overrides.length}
            title={tr('Retirer toutes les modifications du masque propres à cette diapositive', 'Remove every master change specific to this slide')}
            onClick={() => slide && mutate(overrides.map((k) => ({ kind: 'setMasterOverride' as const, slideId: slide.id, index: Number(k), override: null })))}
          />
        </Col>
      </Group>
      <Group label={tr('Dispositions', 'Layouts')}>
        <Menu testId="layouts-gallery" trigger={(open) => <Big icon="layout" label={tr('Toutes les dispositions', 'All layouts')} caret testId="all-layouts" disabled={!slide} onClick={open} />}>
          {(close) => <LayoutsGallery close={close} />}
        </Menu>
        <Menu testId="new-layout-menu" trigger={(open) => <Big icon="layoutAdd" label={tr('Nouvelle disposition', 'New layout')} caret testId="new-layout" disabled={off || masterEdit === 'all'} onClick={open} />}>
          {(close) => <NewLayoutForm close={close} />}
        </Menu>
      </Group>
    </>
  );
}


const BASES: { id: DiffBaseKind; label: string }[] = [
  { id: 'none', label: tr('Aucune', 'None') },
  { id: 'head', label: 'HEAD' },
  { id: 'mr', label: tr('Base MR', 'MR base') },
  { id: 'diff', label: tr('Autre côté', 'Other side') },
];

function ReviewTab() {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const diffState = useEditor((s) => s.diff);
  const showDiff = useEditor((s) => s.showDiff);
  const showBase = useEditor((s) => s.showBase);
  const reviewData = useEditor((s) => s.reviewData);
  const focus = useEditor((s) => s.focusThread);
  const { set, select } = useEditor.getState();
  const diff = useDiff();
  const anchors = useAnchors();
  const changed = doc?.slides.filter((s) => diff?.slides.has(s.id)).map((s) => s.id) ?? [];
  const index = doc?.slides.findIndex((s) => s.id === slideId) ?? -1;
  const step = (dir: 1 | -1) => {
    const ids = doc?.slides.map((s) => s.id) ?? [];
    const next = dir > 0 ? ids.slice(index + 1).find((id) => changed.includes(id)) : ids.slice(0, Math.max(0, index)).reverse().find((id) => changed.includes(id));
    if (next) (select(next, []), set({ showDiff: true }));
  };
  const stepComment = (dir: 1 | -1) => {
    if (!anchors.length) return;
    const i = anchors.findIndex((a) => a.thread.id === focus);
    const a = anchors[(i + dir + anchors.length) % anchors.length]!;
    if (a.slideId) select(a.slideId, a.elementId ? [a.elementId] : []);
    set({ focusThread: a.thread.id, pane: 'comments' });
  };
  const baseLoaded = !!diffState.doc;
  return (
    <>
      <Group label={tr("Comparer", "Compare")}>
        <Big icon="diff" label={tr("Modifications", "Changes")} active={showDiff} disabled={!baseLoaded} testId="toggle-diff" title={baseLoaded ? tr(`Comparer avec ${diffState.label} — ${diff?.count ?? 0} modification(s)`, `Compare with ${diffState.label} — ${diff?.count ?? 0} change(s)`) : diffState.error ?? tr('Choisissez une version de référence', 'Choose a reference version')} onClick={() => set({ showDiff: !showDiff })} />
        <Big icon="history" label={tr("Version de référence", "Reference version")} active={showBase} disabled={!baseLoaded} testId="toggle-base" onClick={() => set({ showBase: !showBase })} />
        <Col>
          <div className="seg seg-compact" role="radiogroup" aria-label={tr("Version de référence", "Reference version")}>
            {BASES.filter((b) => diffState.available.includes(b.id)).map((b) => (
              <button key={b.id} type="button" role="radio" aria-checked={diffState.base === b.id} className={`ibtn${diffState.base === b.id ? ' is-active' : ''}`} data-testid={`diff-base-${b.id}`} title={b.id === 'diff' && diffState.base === 'diff' ? diffState.label : undefined} onClick={() => post({ type: 'setDiffBase', base: b.id })}>
                {b.label}
              </button>
            ))}
          </div>
          {diffState.layout && (
            <div className="seg seg-compact" role="radiogroup" aria-label={tr("Affichage de la comparaison", "Comparison layout")}>
              {([
                ['side-by-side', tr('Côte à côte', 'Side by side'), tr('Les deux versions côte à côte, sur la même diapositive', 'Both versions side by side, on the same slide')],
                ['new-only', tr('Nouvelle version', 'New version'), tr('La nouvelle version seule, ses modifications signalées', 'The new version alone, its changes marked')],
              ] as const).map(([id, label, title]) => (
                <button key={id} type="button" role="radio" aria-checked={diffState.layout === id} className={`ibtn${diffState.layout === id ? ' is-active' : ''}`} data-testid={`diff-layout-${id}`} title={title} onClick={() => diffState.layout !== id && post({ type: 'diffLayout', layout: id })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <Row>
            <Small iconOnly icon="prev" label={tr("Modification précédente", "Previous change")} disabled={!changed.length} onClick={() => step(-1)} />
            <Small iconOnly icon="next" label={tr("Modification suivante", "Next change")} disabled={!changed.length} onClick={() => step(1)} />
            <span className="rb-count" data-testid="diff-count">{diff ? `${diff.count} ${tr('modif.', 'changes')}` : '—'}</span>
          </Row>
        </Col>
      </Group>
      <Group label={tr("Commentaires", "Comments")}>
        <Big icon="commentPlus" label={tr("Nouveau commentaire", "New comment")} disabled={!reviewData?.canCreate} title={reviewData ? undefined : tr('Disponible sur une révision ouverte depuis une merge request GitLab', 'Available on a revision opened from a GitLab merge request')} onClick={() => set({ pane: 'comments' })} />
        <Col>
          <Row>
            <Small iconOnly icon="prev" label={tr("Commentaire précédent", "Previous comment")} disabled={!anchors.length} onClick={() => stepComment(-1)} />
            <Small iconOnly icon="next" label={tr("Commentaire suivant", "Next comment")} disabled={!anchors.length} onClick={() => stepComment(1)} />
            <span className="rb-count">{anchors.length} {anchors.length > 1 ? tr('fils', 'threads') : tr('fil', 'thread')}</span>
          </Row>
        </Col>
      </Group>
      <Group label={tr("Vérification", "Check")}>
        <Big icon="check" label={tr("Valider la charte", "Validate brand")} onClick={() => post({ type: 'validate' })} />
      </Group>
    </>
  );
}

function ViewTab() {
  const slide = useEditor(currentSlide);
  const showGrid = useEditor((s) => s.showGrid);
  const snap = useEditor((s) => s.snap);
  const showHidden = useEditor((s) => s.showHidden);
  const showWarnings = useEditor((s) => s.showWarnings);
  const hiddenCount = useEditor((s) => currentSlide(s)?.elements.filter((e) => e.hidden).length ?? 0);
  const doc = useEditor((s) => s.doc);
  const { toggleGrid, toggleSnap, set } = useEditor.getState();
  const index = doc?.slides.findIndex((s) => s.id === slide?.id) ?? -1;
  return (
    <>
      <Group label={tr("Afficher", "Show")}>
        <Col>
          <Small icon="grid" label={tr("Grille", "Grid")} active={showGrid} onClick={toggleGrid} />
          <Small icon="magnet" label={tr("Magnétisme", "Snap")} active={snap} title={tr("Magnétisme (Alt pour ignorer)", "Snap (Alt to ignore)")} onClick={toggleSnap} />
          <Small
            icon={showHidden ? 'eye' : 'eyeOff'}
            label={`${tr('Objets masqués', 'Hidden objects')}${hiddenCount ? ` (${hiddenCount})` : ''}`}
            active={showHidden}
            testId="toggle-hidden"
            title={tr('Afficher en transparence les éléments masqués de la diapositive pour les sélectionner et les réafficher', 'Show the slide’s hidden elements ghosted, to select and unhide them')}
            onClick={() => set({ showHidden: !showHidden })}
          />
        </Col>
        <Col>
          <Small icon="warn" label={tr('Avertissements', 'Warnings')} active={showWarnings} testId="ribbon-toggle-warnings" title={tr('Afficher les avertissements de la charte : badges des miniatures, débordements, conformité', 'Show brand warnings: thumbnail badges, overflows, compliance')} onClick={() => set({ showWarnings: !showWarnings })} />
        </Col>
      </Group>
      <Group label="Source">
        <Big icon="code" label={tr("Ouvrir la source", "Open source")} onClick={() => post({ type: 'openSource' })} />
        <Col>
          <Small icon="external" label={tr("Source côte à côte", "Source side by side")} disabled={!slide} onClick={() => slide && post({ type: 'reveal', slideId: slide.id })} />
          <Small icon="render" label={tr("Rendu PowerPoint", "PowerPoint rendering")} title={tr("Rendu de référence par PowerPoint (fait foi ; l'aperçu navigateur est approximatif)", "Reference rendering by PowerPoint (authoritative; the browser preview is approximate)")} onClick={() => post({ type: 'renderReference', slideIndex: Math.max(0, index) })} />
        </Col>
      </Group>
    </>
  );
}

/** Contextual "Diagram" tab: actions of a Graph Model Studio diagram (its properties stay in the inspector). */
function FormatTab() {
  const slide = useEditor(currentSlide);
  const selected = useEditor((s) => s.selected);
  const els = slide?.elements.filter((e) => selected.includes(e.id)) ?? [];
  const one = els.length === 1 ? els[0]! : null;
  const diagram = one?.type === 'image' && isDiagramSrc(one.src) ? one : null;
  if (!diagram) return null;
  return (
    <Group label="Graph Model Studio">
      <Big icon="diagram" label={tr("Modifier le diagramme", "Edit diagram")} testId="edit-gmc" title={tr("Éditeur interactif Graph Model Studio (double-clic sur le diagramme)", "Interactive Graph Model Studio editor (double-click the diagram)")} onClick={() => useEditor.getState().set({ gmcEdit: diagram.src })} />
      <Col>
        <Small icon="refresh" label={tr("Actualiser le rendu", "Refresh rendering")} onClick={() => post({ type: 'refreshGmc', src: diagram.src })} />
        <Small icon="external" label={tr("Ouvrir à côté", "Open to the side")} onClick={() => post({ type: 'editGmc', src: diagram.src })} />
        <span className="rb-note"><code>{diagram.src}</code></span>
      </Col>
    </Group>
  );
}

/* ------------------------------------------------------------------ */

export function Ribbon() {
  const tab = useEditor((s) => s.tab);
  const collapsed = useEditor((s) => s.ribbonCollapsed);
  const slide = useEditor(currentSlide);
  const selected = useEditor((s) => s.selected);
  const diff = useDiff();
  const anchors = useAnchors();
  const { set } = useEditor.getState();
  const els = slide?.elements.filter((e) => selected.includes(e.id)) ?? [];
  const isDiagram = els.length === 1 && els[0]!.type === 'image' && isDiagramSrc(els[0]!.src);
  const contextual = isDiagram;
  const active: RibbonTab = (tab === 'format' && !contextual) || tab === 'slideshow' ? 'home' : tab;
  const open = anchors.filter((a) => !a.thread.resolved).length;

  const tabs: { id: RibbonTab; label: string; badge?: number }[] = [
    { id: 'home', label: tr('Accueil', 'Home') },
    { id: 'insert', label: tr('Insertion', 'Insert') },
    { id: 'design', label: tr('Conception', 'Design') },
    { id: 'review', label: tr('Révision', 'Review'), badge: open || diff?.count || undefined },
    { id: 'view', label: tr('Affichage', 'View') },
  ];

  return (
    <div className="ribbon-wrap">
      <TitleBar />
      <nav className="tabs" role="tablist" aria-label={tr("Ruban", "Ribbon")}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active === t.id}
            className={`tab${active === t.id ? ' is-active' : ''}`}
            data-testid={`tab-${t.id}`}
            onClick={() => set({ tab: t.id, ribbonCollapsed: collapsed && active === t.id ? false : collapsed })}
            onDoubleClick={() => set({ ribbonCollapsed: !collapsed })}
          >
            {t.label}
            {t.badge ? <span className="tab-badge">{t.badge}</span> : null}
          </button>
        ))}
        {contextual && (
          <button type="button" role="tab" aria-selected={active === 'format'} className={`tab tab-contextual${active === 'format' ? ' is-active' : ''}`} data-testid="tab-format" onClick={() => set({ tab: 'format' })} onDoubleClick={() => set({ ribbonCollapsed: !collapsed })}>
            {tr('Diagramme', 'Diagram')}
          </button>
        )}
        <span className="grow" />
        <button type="button" className="ibtn tabs-collapse" aria-label={collapsed ? tr('Afficher le ruban', 'Show the ribbon') : tr('Réduire le ruban', 'Collapse the ribbon')} title={collapsed ? tr('Afficher le ruban', 'Show the ribbon') : tr('Réduire le ruban', 'Collapse the ribbon')} onClick={() => set({ ribbonCollapsed: !collapsed })}>
          <Icon name="chevronDown" style={{ transform: collapsed ? undefined : 'rotate(180deg)' }} />
        </button>
      </nav>
      {!collapsed && (
        <div className="ribbon" role="tabpanel" aria-label={tabs.find((t) => t.id === active)?.label ?? 'Format'}>
          {active === 'home' && <HomeTab />}
          {active === 'insert' && <InsertTab />}
          {active === 'design' && <DesignTab />}
          {active === 'review' && <ReviewTab />}
          {active === 'view' && <ViewTab />}
          {active === 'format' && <FormatTab />}
        </div>
      )}
    </div>
  );
}
