import React, { useCallback, useEffect, useRef, useState } from "react";
import { Node } from "@tiptap/core";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { ChevronDown, ChevronRight, FileOutput, ImageDown, Maximize2 } from "lucide-react";
import { gmcEmbedDirective, gmcViewNames, setFenceOption } from "../conversion-utils";
import { fenceMetaAttribute } from "./CodeBlockView";
import { vscodeApi } from "../vscode-api";
import { setImageOverride } from "./ImageView";
import { GraphEditorModal } from "./GraphEditorModal";
import { ResizeFrame } from "./ResizeFrame";
import { refreshEmbed } from "../studio/bridge";
import { notify } from "../studio/store";

/**
 * ```gmc / ```graphmodel fences rendered as Graph Model Studio diagrams.
 *
 * Rendering reuses the Graph Model Studio Markdown-preview runtime (built
 * into dist/markdown-preview): it turns every `.gmc-markdown-diagram`
 * figure in the document into a PNG. The host sends its webview URI in the
 * init message. Fence attributes (id=, view=, theme=, width=, height=) live in
 * the code block's `meta` and round-trip with the markdown.
 */

const GMC_LANGS = ["gmc", "graphmodel"];

export const GMC_STARTER = `model {
  user = person "User"
  app = softwareSystem "Application"
  user -> app "Uses"
}

views {
  view context {
    include *
    autolayout lr
  }
}`;

let runtimeUri = "";
/** For hosts without the editor's init message (the diff panel). */
export function setGmcRuntimeUri(uri: string): void {
  runtimeUri = uri;
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "init" && typeof e.data.gmcRuntimeUri === "string") runtimeUri = e.data.gmcRuntimeUri;
});

interface GmcRuntime {
  scheduleRender(): void;
  renderPng(options: { source: string; view?: string; theme?: string; width?: number; height?: number }): Promise<string>;
}

// Host asks this webview to rasterize a `.gmc` image embed (refresh from the
// rich editor) so the graph panel never has to open. Only show the new
// pixels after the host confirms the file was written for the current source.
const pendingImages = new Map<string, string>();
window.addEventListener("message", (e) => {
  if (e.data?.type === "gmcPngSaved" || e.data?.type === "gmcPngDiscarded") {
    const { requestId, src } = e.data;
    const dataUrl = pendingImages.get(requestId);
    pendingImages.delete(requestId);
    if (dataUrl && typeof src === "string") setImageOverride(src, dataUrl);
    return;
  }
  if (e.data?.type !== "gmcRenderPng") return;
  const { requestId, source, view, theme, width, height } = e.data;
  loadRuntime()
    .then((runtime) => runtime.renderPng({ source, view, theme, width, height }))
    .then(
      (dataUrl) => {
        pendingImages.set(requestId, dataUrl);
        setTimeout(() => pendingImages.delete(requestId), 60_000);
        vscodeApi.postMessage({ type: "gmcRenderPngResult", requestId, dataUrl });
      },
      (err) => vscodeApi.postMessage({ type: "gmcRenderPngResult", requestId, error: err instanceof Error ? err.message : String(err) }),
    );
});
/** PNG data URL of a GMC model (export re-renders dark diagrams light). */
export function renderGmcPng(options: { source: string; view?: string; theme?: string; width?: number; height?: number }): Promise<string> {
  return loadRuntime().then((runtime) => runtime.renderPng(options));
}

let runtimePromise: Promise<GmcRuntime> | null = null;

function loadRuntime(): Promise<GmcRuntime> {
  const existing = (window as any).GraphModelStudioMarkdownPreview;
  if (existing?.scheduleRender) return Promise.resolve(existing);
  if (!runtimePromise) {
    runtimePromise = new Promise((resolve, reject) => {
      if (!runtimeUri) {
        reject(new Error("Diagram rendering is available in VS Code only."));
        return;
      }
      const script = document.createElement("script");
      script.src = runtimeUri;
      script.async = true;
      script.onload = () => resolve((window as any).GraphModelStudioMarkdownPreview);
      script.onerror = () => reject(new Error("Could not load the Graph Model Studio renderer."));
      document.head.append(script);
    });
    runtimePromise.catch(() => (runtimePromise = null));
  }
  return runtimePromise;
}

/** `id=a view="b c"` → { id: "a", view: "b c" } (same rules as the host). */
export function parseFenceOptions(meta: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const m of meta.matchAll(/([a-zA-Z_][\w-]*)=("[^"]*"|'[^']*'|\S+)/g)) {
    values[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return values;
}

export function detectTheme(): "light" | "dark" {
  const body = document.body;
  const theme = body.dataset.theme;
  if (theme) return theme.includes("dark") ? "dark" : "light";
  return body.classList.contains("vscode-light") ||
    body.classList.contains("vscode-high-contrast-light")
    ? "light"
    : "dark";
}

function toBase64(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Fence options as fields (like the embed card): id, view (the model's
 * views), theme, width, height. Unknown options in the meta are kept.
 */
export function GmcOptions({ meta, views, editable, onChange }: {
  meta: string;
  views: string[];
  editable: boolean;
  onChange(meta: string): void;
}) {
  const options = parseFenceOptions(meta);
  const set = (key: string, value: string) => onChange(setFenceOption(meta, key, value.trim() || null));
  const viewList = options.view && !views.includes(options.view) ? [...views, options.view] : views;
  const text = (key: string, placeholder: string, width: number) => (
    <label className="directive-param">
      {key}
      <input
        className="directive-file directive-param-input"
        style={{ minWidth: width }}
        value={options[key] ?? ""}
        placeholder={placeholder}
        spellCheck={false}
        readOnly={!editable}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  return (
    <>
      {text("id", "diagram", 70)}
      <label className="directive-param">
        view
        <select
          className="directive-param-select"
          value={options.view ?? ""}
          disabled={!editable}
          onChange={(e) => set("view", e.target.value)}
        >
          <option value="">default</option>
          {viewList.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="directive-param">
        theme
        <select
          className="directive-param-select"
          value={options.theme ?? ""}
          disabled={!editable}
          onChange={(e) => set("theme", e.target.value)}
        >
          <option value="">auto</option>
          <option value="light">light</option>
          <option value="dark">dark</option>
        </select>
      </label>
      {text("width", "auto", 44)}
      {text("height", "auto", 44)}
    </>
  );
}

function GmcBlockView({ node, editor, getPos, updateAttributes, selected }: any) {
  const source = node.textContent as string;
  const meta = (node.attrs.meta as string) || "";
  const options = parseFenceOptions(meta);
  const previewRef = useRef<HTMLDivElement>(null);
  const [sourceOpen, setSourceOpen] = useState(!source.trim());
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [liveSize, setLiveSize] = useState<{ width: number; height: number } | null>(null);
  const sized = Number(options.width) > 0;

  useEffect(() => {
    const host = previewRef.current;
    if (!host || !source.trim()) return;
    const timer = setTimeout(() => {
      const figure = document.createElement("figure");
      figure.className = "gmc-markdown-diagram";
      figure.dataset.gmcSource = toBase64(source);
      figure.dataset.gmcId = options.id || "diagram";
      figure.dataset.gmcView = options.view || "";
      figure.dataset.gmcTheme =
        options.theme === "light" || options.theme === "dark" ? options.theme : detectTheme();
      figure.dataset.gmcWidth = options.width || "";
      figure.dataset.gmcHeight = options.height || "";
      figure.innerHTML = '<div class="gmc-markdown-loading">Rendering diagram…</div>';
      host.replaceChildren(figure);
      loadRuntime()
        .then((runtime) => {
          setError("");
          // A new render pass cancels the in-flight one, which leaves its
          // figure marked rendered but still loading — re-queue those.
          document
            .querySelectorAll<HTMLElement>('.gmc-markdown-diagram[data-gmc-rendered="true"]')
            .forEach((f) => {
              if (f.querySelector(".gmc-markdown-loading")) delete f.dataset.gmcRendered;
            });
          runtime.scheduleRender();
        })
        .catch((err) => setError(err instanceof Error ? err.message : String(err)));
    }, 400);
    return () => clearTimeout(timer);
  }, [source, meta]);

  // Index among GMC fences in document order — matches the host's
  // scanGmcMarkdownBlocks so commands target the right fence.
  const blockIndex = (): number => {
    const pos = typeof getPos === "function" ? getPos() : -1;
    let index = 0;
    let found = -1;
    editor.state.doc.descendants((n: any, p: number) => {
      if (n.type.name !== "gmcBlock") return true;
      if (p === pos) found = index;
      index++;
      return false;
    });
    return found;
  };

  const closeModal = useCallback(() => setModalOpen(false), []);
  const replaceSource = (next: string) => {
    const pos = typeof getPos === "function" ? getPos() : undefined;
    const current = pos === undefined ? null : editor.state.doc.nodeAt(pos);
    if (pos === undefined || !current || current.type.name !== "gmcBlock" || current.textContent === next) return;
    const content = next ? editor.schema.text(next) : [];
    editor.view.dispatch(editor.state.tr.replaceWith(pos + 1, pos + current.nodeSize - 1, content));
  };

  // Move the source to a new .gmc file (host save dialog) and replace this
  // block with an embed directive for it, keeping view= / theme=.
  const extractToFile = () => {
    const requestId = `gmc-extract-${Date.now()}`;
    const receive = (e: MessageEvent) => {
      if (e.data?.type !== "gmcExtractResult" || e.data.requestId !== requestId) return;
      window.removeEventListener("message", receive);
      if (typeof e.data.file !== "string") return;
      const pos = typeof getPos === "function" ? getPos() : undefined;
      const current = pos === undefined ? null : editor.state.doc.nodeAt(pos);
      if (pos === undefined || !current || current.type.name !== "gmcBlock") return;
      const directive = editor.schema.nodes.directiveBlock.create({
        open: gmcEmbedDirective(e.data.file, options.view, options.theme),
        close: "",
      });
      editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + current.nodeSize, directive));
      void refreshEmbed(() => editor.state.doc.nodeAt(pos)?.attrs.open === directive.attrs.open ? pos : undefined)
        .catch((error: Error) => notify("error", error.message));
    };
    window.addEventListener("message", receive);
    vscodeApi.postMessage({ type: "gmcExtract", requestId, source, name: `${options.id || "diagram"}.gmc` });
  };

  const run = (command: string) => {
    const index = blockIndex();
    if (index >= 0) vscodeApi.postMessage({ type: "runCommand", command, blockIndex: index });
  };

  return (
    <NodeViewWrapper className="mermaid-block-wrapper gmc-block-wrapper">
      <div className="mermaid-block-toolbar gmc-block-toolbar" contentEditable={false}>
        <span className="gmc-block-label">GMC</span>
        <GmcOptions
          meta={meta}
          views={gmcViewNames(source)}
          editable={editor.isEditable}
          onChange={(next) => updateAttributes({ meta: next })}
        />
        <span className="directive-spacer" />
        {editor.isEditable && (
          <button
            type="button"
            className="mermaid-block-toggle"
            onClick={() => setModalOpen(true)}
            title="Open the interactive graph editor (changes sync back)"
          >
            <Maximize2 size={12} />
            <span>interactive</span>
          </button>
        )}
        {editor.isEditable && (
          <button
            type="button"
            className="mermaid-block-toggle"
            onClick={extractToFile}
            title="Move this diagram to a new .gmc file and embed it here (view and theme kept)"
          >
            <FileOutput size={12} />
            <span>to file</span>
          </button>
        )}
        <button
          type="button"
          className="mermaid-block-toggle"
          onClick={() => run("gmc.exportMarkdownDiagram")}
          title="Export this diagram as PNG"
        >
          <ImageDown size={12} />
          <span>png</span>
        </button>
        <button
          type="button"
          className="mermaid-block-toggle"
          onClick={() => setSourceOpen((v) => !v)}
          aria-expanded={sourceOpen}
          title={sourceOpen ? "Hide source" : "Show source"}
        >
          {sourceOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>source</span>
        </button>
      </div>
      <pre className={`mermaid-block-source${sourceOpen ? "" : " collapsed"}`}>
        <NodeViewContent<"code"> as="code" className={`language-${node.attrs.language}`} />
      </pre>
      <div
        className="mermaid-block-preview gmc-block-preview"
        contentEditable={false}
        onMouseDown={(e) => e.button === 0 && (e.preventDefault(), selectBlockNode(editor, getPos))}
        // Same as Slides Studio: double-click the diagram to edit it interactively.
        onDoubleClick={() => editor.isEditable && source.trim() && setModalOpen(true)}
        data-testid="gmc-fence-preview"
      >
        {!source.trim() ? (
          <div className="mermaid-block-empty">Enter a GMC model above</div>
        ) : error ? (
          <div className="mermaid-block-error">{error}</div>
        ) : null}
        <ResizeFrame
          active={!!selected && editor.isEditable && !!source.trim() && !error}
          minWidth={160}
          className={"gmc-resize" + (sized ? " is-sized" : "")}
          style={liveSize ? { width: liveSize.width, height: liveSize.height } : sized ? { width: Number(options.width) } : undefined}
          onResize={setLiveSize}
          // The diagram is laid out again for the new box (fence width= / height=, px).
          onCommit={(s) => {
            setLiveSize(null);
            updateAttributes({ meta: setFenceOption(setFenceOption(meta, "width", String(s.width)), "height", String(s.height)) });
          }}
        >
          <div ref={previewRef} className="gmc-block-rendered" hidden={!source.trim() || !!error} />
        </ResizeFrame>
      </div>
      {modalOpen && (
        <GraphEditorModal
          source={source}
          name={options.id || "diagram"}
          view={options.view}
          theme={options.theme === "light" || options.theme === "dark" ? options.theme : detectTheme()}
          onChange={replaceSource}
          onClose={closeModal}
          onOpenBeside={() => {
            setModalOpen(false);
            run("gmc.openPreview");
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

/** First free diagram id (`diagram`, `diagram-2`…): fences sharing an id would export one picture. */
function freeGmcId(editor: any): string {
  const ids = new Set<string>();
  editor.state.doc.descendants((n: any) => {
    if (n.type.name === "gmcBlock") ids.add(parseFenceOptions(n.attrs.meta || "").id || "diagram");
    return true;
  });
  let id = "diagram";
  for (let i = 2; ids.has(id); i++) id = `diagram-${i}`;
  return id;
}

/** A GMC block's JSON with its own id (duplicate). */
export function withUniqueGmcId(editor: any, json: any): any {
  return { ...json, attrs: { ...json.attrs, meta: setFenceOption(json.attrs?.meta || "", "id", freeGmcId(editor)) } };
}

/** Insert a starter diagram with a unique id (slash menu and ribbon share it). */
export function insertGmcBlock(editor: any): boolean {
  return editor.chain().focus().insertContent({ type: "gmcBlock", attrs: { meta: `id=${freeGmcId(editor)}` }, content: [{ type: "text", text: GMC_STARTER }] }).run();
}

/** A click on a rendered diagram selects the whole block (inspector, menus, floating). */
export function selectBlockNode(editor: any, getPos: unknown): void {
  const pos = typeof getPos === "function" ? getPos() : undefined;
  if (typeof pos === "number" && editor.isEditable) editor.commands.setNodeSelection(pos);
}

export const GmcBlock = Node.create({
  name: "gmcBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  // Above CodeBlockLowlight (100) so gmc fences are claimed here.
  priority: 1000,

  addAttributes() {
    return {
      language: {
        default: "gmc",
        parseHTML: (el: HTMLElement) =>
          el.querySelector("code")?.className.match(/language-(gmc|graphmodel)\b/)?.[1] ?? "gmc",
        renderHTML: () => ({}),
      },
      meta: fenceMetaAttribute,
    };
  },

  parseHTML() {
    return [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (el: any) => {
          const code = el instanceof HTMLElement ? el.querySelector("code") : null;
          return code && GMC_LANGS.some((l) => code.classList.contains(`language-${l}`))
            ? null
            : false;
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["pre", HTMLAttributes, ["code", { class: `language-${node.attrs.language}` }, 0]];
  },

  addNodeView() {
    return ReactNodeViewRenderer(GmcBlockView);
  },
});
