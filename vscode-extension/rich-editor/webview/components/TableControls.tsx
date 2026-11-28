import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { CellSelection } from "@tiptap/pm/tables";
import { Ellipsis, PanelRightOpen, PanelBottomOpen } from "lucide-react";
import { alignColumnsTr, fillTr, selectTableRange, tableSelection, type CellAlign } from "../extensions/TableFilter";
import { Menu, MenuItem, tr } from "../studio/ui";
import type { BetterMarkdownSettings } from "../settings";

/** Excel-like summary of a selected range. */
export function rangeStats(texts: string[]): { count: number; numeric: number; sum: number } {
  let numeric = 0;
  let sum = 0;
  for (const t of texts) {
    const cleaned = t.trim().replace(/[\s,\u00a0]/g, "").replace(/^[$€£¥]|[$€£¥%]$/g, "");
    if (cleaned && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(cleaned)) {
      numeric++;
      sum += parseFloat(cleaned);
    }
  }
  return { count: texts.length, numeric, sum };
}

function fmt(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

interface TableControlsProps {
  editor: Editor | null;
  containerRef: React.RefObject<HTMLElement | null>;
  verticalAlign: BetterMarkdownSettings["tableVerticalAlign"];
  onVerticalAlign: (v: BetterMarkdownSettings["tableVerticalAlign"]) => void;
}

interface Position {
  left: number;
  top: number;
  bottom: number;
  visibleTop: number;
  visibleBottom: number;
}

export function TableControls({ editor, containerRef, verticalAlign, onVerticalAlign }: TableControlsProps) {
  const [position, setPosition] = useState<Position | null>(null);
  const [range, setRange] = useState<ReturnType<typeof rangeStats> | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!editor) return;
    const container = containerRef.current;
    let frame = 0;
    let previousSelection: typeof editor.state.selection | undefined;
    let previousTable: typeof editor.state.doc | undefined;
    const update = () => {
      frame = 0;
      const current = editor.isEditable ? tableSelection(editor.state) : null;
      const table = current && (editor.view.nodeDOM(current.tablePos) as HTMLElement | null);
      const bounds = container?.getBoundingClientRect();
      const box = table?.getBoundingClientRect();
      if (!bounds || !box || box.bottom <= bounds.top || box.top >= bounds.bottom || box.right <= bounds.left || box.left >= bounds.right) {
        setPosition(null);
      } else {
        const visibleTop = Math.max(0, bounds.top);
        const visibleBottom = Math.min(window.innerHeight, bounds.bottom);
        const left = Math.max(bounds.left, box.left);
        setPosition((prev) => prev && prev.left === left && prev.top === box.top && prev.bottom === box.bottom
          && prev.visibleTop === visibleTop && prev.visibleBottom === visibleBottom ? prev : { left, top: box.top, bottom: box.bottom, visibleTop, visibleBottom });
      }
      const selection = editor.state.selection;
      if (selection instanceof CellSelection) {
        if (!previousSelection || !selection.eq(previousSelection) || current?.table !== previousTable) {
          const texts: string[] = [];
          selection.forEachCell((cell) => texts.push(cell.textContent));
          setRange(rangeStats(texts));
        }
      } else if (previousSelection instanceof CellSelection) setRange(null);
      previousSelection = selection;
      previousTable = current?.table;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const focus = () => {
      cancelAnimationFrame(frame);
      update();
      requestAnimationFrame(() => menuTrigger.current?.focus({ preventScroll: true }));
    };
    update();
    editor.on("transaction", schedule);
    container?.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    window.addEventListener("ms:focusTableControls", focus);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("transaction", schedule);
      container?.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("ms:focusTableControls", focus);
    };
  }, [editor, containerRef]);

  useLayoutEffect(() => {
    const el = toolbar.current;
    if (!el || !position) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(position.left, window.innerWidth - width - 8)) + "px";
    const above = position.top - height - 4;
    const below = position.bottom + 4;
    el.style.top = (above >= position.visibleTop ? above : below + height <= position.visibleBottom ? below : position.visibleTop + 4) + "px";
  }, [position, range]);

  if (!editor || !position) return null;

  const align: CellAlign = editor.getAttributes("tableCell").align ?? editor.getAttributes("tableHeader").align ?? null;
  const apply = (transaction: ReturnType<typeof fillTr>) => {
    if (transaction) editor.view.dispatch(transaction);
    editor.view.focus();
  };
  const select = (mode: "cell" | "row" | "column") => {
    const current = tableSelection(editor.state);
    if (!current) return;
    const { tablePos, map, rect } = current;
    const target = mode === "row" ? { ...rect, left: 0, right: map.width }
      : mode === "column" ? { ...rect, top: 0, bottom: map.height }
      : { ...rect, right: rect.left + 1, bottom: rect.top + 1 };
    apply(selectTableRange(editor.state.tr, tablePos, map, target));
  };
  const fill = (direction: "down" | "right") => {
    const current = tableSelection(editor.state);
    if (!current) return;
    const { tablePos, rect } = current;
    const source = direction === "down" ? { ...rect, bottom: rect.top + 1 } : { ...rect, right: rect.left + 1 };
    apply(fillTr(editor.state, tablePos, source, rect));
  };
  const { rect } = tableSelection(editor.state) ?? { rect: null };
  const hold = (e: React.MouseEvent) => e.preventDefault();
  const addRow = () => editor.chain().focus().addRowAfter().run();
  const addColumn = () => editor.chain().focus().addColumnAfter().run();

  return (
    <div className="table-controls" ref={toolbar} role="group" aria-label={tr("Commandes du tableau", "Table controls")}>
      <button type="button" className="table-ctrl-btn" title={tr("Ajouter une ligne dessous", "Add row below")} aria-label={tr("Ajouter une ligne dessous", "Add row below")} onMouseDown={hold} onClick={addRow}><PanelBottomOpen size={14} /></button>
      <button type="button" className="table-ctrl-btn" title={tr("Ajouter une colonne à droite", "Add column right")} aria-label={tr("Ajouter une colonne à droite", "Add column right")} onMouseDown={hold} onClick={addColumn}><PanelRightOpen size={14} /></button>
      {range && <span className="table-ctrl-stats" role="status">
        {tr(range.count + " cellule(s)", range.count + (range.count === 1 ? " cell" : " cells"))}
        {range.numeric > 0 && <span className="table-ctrl-summary"> · Σ {fmt(range.sum)} · {tr("moy.", "avg")} {fmt(range.sum / range.numeric)}</span>}
      </span>}
      <Menu className="table-ctrl-menu" trigger={(open) => (
        <button type="button" className="table-ctrl-btn" ref={menuTrigger} title={tr("Options du tableau (Alt+Maj+T)", "Table options (Alt+Shift+T)")} aria-label={tr("Options du tableau", "Table options")} aria-haspopup="menu" aria-keyshortcuts="Alt+Shift+T" onMouseDown={hold} onClick={open} onKeyDown={(e) => { if (e.key === "Escape") editor.view.focus(); }}><Ellipsis size={16} /></button>
      )}>
        {(close) => <>
          <MenuItem close={close} label={tr("Sélectionner la cellule", "Select cell")} onClick={() => select("cell")} />
          <MenuItem close={close} label={tr("Sélectionner les lignes", "Select rows")} onClick={() => select("row")} />
          <MenuItem close={close} label={tr("Sélectionner les colonnes", "Select columns")} onClick={() => select("column")} />
          <MenuItem close={close} label={tr("Recopier vers le bas", "Fill down")} disabled={!rect || rect.bottom - rect.top < 2} onClick={() => fill("down")} />
          <MenuItem close={close} label={tr("Recopier vers la droite", "Fill right")} disabled={!rect || rect.right - rect.left < 2} onClick={() => fill("right")} />
          <MenuItem close={close} label={tr("Trier et filtrer la colonne", "Sort and filter column")} onClick={() => window.dispatchEvent(new Event("ms:filterCurrentColumn"))} />
          <div className="table-ctrl-menu-divider" role="separator" />
          <MenuItem close={close} label={tr("Ajouter une ligne au-dessus", "Add row above")} onClick={() => editor.chain().focus().addRowBefore().run()} />
          <MenuItem close={close} label={tr("Ajouter une colonne à gauche", "Add column left")} onClick={() => editor.chain().focus().addColumnBefore().run()} />
          <MenuItem close={close} label={tr("Supprimer la ligne", "Delete row")} onClick={() => editor.chain().focus().deleteRow().run()} />
          <MenuItem close={close} label={tr("Supprimer la colonne", "Delete column")} onClick={() => editor.chain().focus().deleteColumn().run()} />
          <div className="table-ctrl-menu-divider" role="separator" />
          {([
            ["left", tr("Aligner la colonne à gauche", "Align column left")],
            ["center", tr("Centrer la colonne", "Center column")],
            ["right", tr("Aligner la colonne à droite", "Align column right")],
          ] as const).map(([value, label]) => <MenuItem key={value} close={close} label={label} current={value === align} onClick={() => apply(alignColumnsTr(editor.state, align === value ? null : value))} />)}
          {([
            ["top", tr("Cellules en haut · tous les tableaux", "Cells at top · all tables")],
            ["middle", tr("Cellules au milieu · tous les tableaux", "Cells in middle · all tables")],
            ["bottom", tr("Cellules en bas · tous les tableaux", "Cells at bottom · all tables")],
          ] as const).map(([value, label]) => <MenuItem key={value} close={close} label={label} current={value === verticalAlign} onClick={() => { onVerticalAlign(value); editor.view.focus(); }} />)}
          <div className="table-ctrl-menu-divider" role="separator" />
          <MenuItem close={close} label={tr("Vider les cellules sélectionnées", "Clear selected cells")} disabled={!range} onClick={() => editor.chain().focus().deleteSelection().run()} />
          <MenuItem close={close} label={tr("Supprimer le tableau", "Delete table")} onClick={() => editor.chain().focus().deleteTable().run()} />
        </>}
      </Menu>
    </div>
  );
}
