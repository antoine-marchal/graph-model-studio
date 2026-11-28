import React, { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { fillTr, selectTableRange, tableSelection, type CellRect } from "../extensions/TableFilter";
import { tr } from "../studio/ui";

/** The range corner extends values by pointer. Table options offer the keyboard equivalent. */
export function TableFillHandle({ editor, containerRef }: { editor: Editor | null; containerRef: React.RefObject<HTMLElement | null> }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const cancelDrag = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!editor) return;
    const container = containerRef.current;
    let frame = 0;
    const update = () => {
      frame = 0;
      const current = editor.isEditable ? tableSelection(editor.state) : null;
      if (!current || !container) return setPos(null);
      const { tablePos, map, rect } = current;
      const cellPos = tablePos + 1 + map.map[(rect.bottom - 1) * map.width + rect.right - 1];
      const cell = editor.view.nodeDOM(cellPos) as HTMLElement | null;
      if (!cell?.getClientRects().length) return setPos(null);
      const bounds = container.getBoundingClientRect();
      const { right: x, bottom: y } = cell.getBoundingClientRect();
      if (x < Math.max(0, bounds.left) || x > Math.min(window.innerWidth, bounds.right)
        || y < Math.max(0, bounds.top) || y > Math.min(window.innerHeight, bounds.bottom)) return setPos(null);
      setPos((prev) => prev?.x === x && prev.y === y ? prev : { x, y });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    editor.on("transaction", schedule);
    window.addEventListener("resize", schedule);
    container?.addEventListener("scroll", schedule, true);
    return () => {
      cancelDrag.current?.();
      cancelAnimationFrame(frame);
      editor.off("transaction", schedule);
      window.removeEventListener("resize", schedule);
      container?.removeEventListener("scroll", schedule, true);
    };
  }, [editor, containerRef]);

  if (!editor || !pos) return null;
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || cancelDrag.current) return;
    const start = tableSelection(editor.state);
    if (!start) return;
    event.preventDefault();
    event.stopPropagation();
    const { view } = editor;
    const { tablePos, map, rect: source } = start;
    const initialSelection = view.state.selection;
    const initialDoc = view.state.doc;
    const pointer = event.pointerId;
    const handle = event.currentTarget;
    let destination: CellRect = source;
    view.dom.classList.add("fill-dragging");

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (view.state.doc !== initialDoc) return finish(false);
      const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest("td, th");
      if (!cell || !view.dom.contains(cell)) return;
      const $cell = view.state.doc.resolve(view.posAtDOM(cell, 0));
      for (let depth = $cell.depth; depth >= 3; depth--) {
        const role = $cell.node(depth).type.spec.tableRole;
        if (role !== "cell" && role !== "header_cell") continue;
        if ($cell.before(depth - 2) !== tablePos) return;
        const { top: row, left: col } = map.findCell($cell.before(depth) - tablePos - 1);
        const dy = Math.max(source.top - row, row - source.bottom + 1, 0);
        const dx = Math.max(source.left - col, col - source.right + 1, 0);
        destination = dy === 0 && dx === 0 ? source : dy >= dx
          ? { ...source, top: Math.min(source.top, row), bottom: Math.max(source.bottom, row + 1) }
          : { ...source, left: Math.min(source.left, col), right: Math.max(source.right, col + 1) };
        view.dispatch(selectTableRange(view.state.tr, tablePos, map, destination));
        return;
      }
    };
    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", key);
      handle.removeEventListener("lostpointercapture", cancel);
      if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
      view.dom.classList.remove("fill-dragging");
      cancelDrag.current = null;
      if (view.state.doc !== initialDoc || view.isDestroyed) return;
      if (!commit || destination === source) {
        if (!view.state.selection.eq(initialSelection)) view.dispatch(view.state.tr.setSelection(initialSelection));
      } else {
        const transaction = fillTr(view.state, tablePos, source, destination);
        if (transaction) view.dispatch(transaction);
      }
    };
    const up = (e: PointerEvent) => { if (e.pointerId === pointer) finish(true); };
    const cancel = (e: PointerEvent) => { if (e.pointerId === pointer) finish(false); };
    const blur = () => finish(false);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") finish(false); };
    cancelDrag.current = blur;
    if (event.nativeEvent.isTrusted) handle.setPointerCapture(pointer);
    handle.addEventListener("lostpointercapture", cancel);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", key);
  };

  return <div className="table-fill-handle" style={{ left: pos.x, top: pos.y }} title={tr("Glisser pour recopier", "Drag to fill")} onPointerDown={onPointerDown} />;
}
