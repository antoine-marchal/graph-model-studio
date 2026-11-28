import { gmcLayoutToElements, resolveSlide, tr, uniqueId, type GmcLayout, type Mutation } from '@corporate-slides/core';
import { onHostMessage, post } from './host';
import { currentSlide, useEditor } from './store';

/*
 * "Transform into shapes": a Graph Model Studio diagram (picture whose source is a `.gmc`) is
 * replaced by native, editable shapes — one ready-made box per element, one typed connector per
 * relation — laid out as Graph Model Studio draws it and fitted into the picture's box. The new
 * shapes form one group named after the picture; undo brings the picture back.
 */

let seq = 0;

function requestLayout(src: string): Promise<GmcLayout> {
  const requestId = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => (stop(), reject(new Error(tr('Graph Model Studio n’a pas répondu.', 'Graph Model Studio did not answer.')))), 75_000);
    const stop = onHostMessage((m) => {
      if (m.type !== 'gmcLayout' || m.requestId !== requestId) return;
      clearTimeout(timer);
      stop();
      if (m.error || !m.layout) reject(new Error(m.error ?? tr('Diagramme vide.', 'Empty diagram.')));
      else resolve(m.layout as GmcLayout);
    });
    post({ type: 'gmcLayout', src, requestId });
  });
}

export async function transformGmcToShapes(elementId: string): Promise<void> {
  const st = useEditor.getState();
  const slide = currentSlide(st);
  if (!slide || !st.master || st.readOnly) return;
  const r = resolveSlide(slide, st.master).elements.find((x) => x.element.id === elementId);
  const el = r?.element;
  if (!r || el?.type !== 'image') return;
  st.notify('info', tr('Conversion du diagramme en formes…', 'Converting the diagram into shapes…'));
  try {
    const layout = await requestLayout(el.src);
    // The slide may have changed while Graph Model Studio laid the diagram out.
    const now = currentSlide(useEditor.getState());
    if (!now || now.id !== slide.id || !now.elements.some((e) => e.id === elementId)) return;
    const taken = now.elements.map((e) => e.id).filter((id) => id !== elementId);
    const group = uniqueId(elementId, [...taken, ...now.elements.map((e) => e.group ?? '').flatMap((g) => g.split('/'))]);
    const elements = gmcLayoutToElements(layout, { box: r.box, taken: [...taken, group], group: el.group ? `${el.group}/${group}` : group });
    if (!elements.length) throw new Error(tr('Le diagramme ne contient aucun élément visible.', 'The diagram has no visible element.'));
    const ms: Mutation[] = [{ kind: 'deleteElement', slideId: slide.id, elementId }, ...elements.map((element) => ({ kind: 'addElement' as const, slideId: slide.id, element }))];
    useEditor.getState().mutate(ms);
    useEditor.getState().select(slide.id, elements.map((e) => e.id));
  } catch (e) {
    useEditor.getState().notify('error', (e as Error).message);
  }
}
