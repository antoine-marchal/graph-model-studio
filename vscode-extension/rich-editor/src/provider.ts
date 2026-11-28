import * as vscode from "vscode";
import * as path from "path";
import { SETTING_KEYS } from "../webview/settings";
import { onCustomCssChange, readCustomCss } from "./customCss";
import { gmcViewNames } from "../webview/conversion-utils";
import { linkMrRevision, sendReview } from "./review";
import { BetterMarkdownDiffPanel, diffTitle, closeNativeDiffTab } from "./diffPanel";
import { PanelSync, enqueue } from "./panelSync";
import { MasterLibrary } from "./masterLibrary";
import { preflight, reportMarkdown, type ExportHost } from "./exportDocx";
import type { ExportReport } from "./docx/compile";

const loc = (fr: string, en: string) => (vscode.env.language.toLowerCase().startsWith("fr") ? fr : en);

const CONFIG_NAMESPACE = "markdownStudio";
const CURSORS_KEY = "betterMarkdown.cursors";
const CONSENT_SHOWN_KEY = "betterMarkdown.consentShown";

/** Commands the rich editor may run against its document (see "runCommand"). */
const TOOLKIT_COMMANDS = new Set([
  "gmc.openPreview",
  "markdownStudio.newMaster",
  "gmc.exportMarkdownDiagram",
  "gmc.exportAllMarkdownDiagrams",
  "markdown-embed.update",
  "markdown-embed.updateWorkspace",
  "markdownToolkit.export",
  "betterMarkdown.insertEmbed",
  "betterMarkdown.insertLink",
  "betterMarkdown.insertToc",
  "markdownToolkit.exportHtml",
  "markdownToolkit.exportPdf",
  "markdownToolkit.exportPng",
  "markdownToolkit.exportDocx",
  "corporateSlides.openVisualEditor",
  "corporateSlides.exportPptx",
  "markdownStudio.createPaper",
]);

/**
 * Read every known setting from VS Code config into a plain object the
 * webview can fold into `mergeSettings()`. Reading per-key (instead of
 * `config.get` on the whole namespace) keeps the payload limited to keys
 * we actually own — drive-by entries from other extensions or stale
 * configs don't leak through.
 */
function readSettings(): Record<string, unknown> {
  const config = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
  const out: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) {
    const value = config.get(key);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Persist a settings payload from the webview's in-app panel by writing
 * each changed key to User scope. We diff against the current effective
 * value to avoid kicking off 16 `onDidChangeConfiguration` events when
 * only one toggle moved.
 */
async function writeSettings(next: Record<string, unknown>): Promise<void> {
  const config = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
  for (const key of SETTING_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
    const incoming = next[key];
    if (config.get(key) === incoming) continue;
    await config.update(key, incoming, vscode.ConfigurationTarget.Global);
  }
}

/** Folder for assets (new .gmc files, pasted/dropped images) of `document` (markdownStudio.assetsFolder). */
function assetsFolder(document: vscode.TextDocument): vscode.Uri {
  const docDir = path.dirname(document.uri.fsPath);
  const config = vscode.workspace.getConfiguration(CONFIG_NAMESPACE, document.uri);
  // gmcFolder: former name of the setting.
  const setting = (config.get<string>("assetsFolder", "") || config.get<string>("gmcFolder", "")).trim();
  if (!setting) return vscode.Uri.file(docDir);
  const root = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? docDir;
  const expanded = setting.replace(/\$\{workspaceFolder\}/g, root);
  return vscode.Uri.file(path.resolve(docDir, expanded));
}

export class BetterMarkdownProvider implements vscode.CustomTextEditorProvider, ExportHost {
  readonly library = new MasterLibrary();
  /** Per document: flush hooks of its open panels (pending edits sent and acknowledged). */
  private flushers = new Map<string, Set<() => Promise<void>>>();
  private requestSequence = 0;
  private pendingReplies = new Map<string, (msg: any) => void>();

  /** Ask one panel something and wait for its reply (`requestId`), with a timeout. */
  private ask<T = any>(webview: vscode.Webview, msg: Record<string, unknown>, timeoutMs: number): Promise<T | undefined> {
    const requestId = `host-${++this.requestSequence}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => (this.pendingReplies.delete(requestId), resolve(undefined)), timeoutMs);
      this.pendingReplies.set(requestId, (reply) => (clearTimeout(timer), resolve(reply)));
      void webview.postMessage({ ...msg, requestId });
    });
  }

  async flush(uri: vscode.Uri): Promise<void> {
    await Promise.all([...(this.flushers.get(uri.toString()) ?? [])].map((f) => f()));
    await enqueue(uri, async () => undefined);
  }

  async renderMermaid(uri: vscode.Uri, code: string): Promise<Uint8Array | undefined> {
    const webview = this.webviewByUri.get(uri.toString());
    if (!webview) return undefined;
    const reply = await this.ask(webview, { type: "renderMermaidPng", code }, 20_000);
    const dataUrl = typeof reply?.dataUrl === "string" ? reply.dataUrl : undefined;
    return dataUrl ? Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64") : undefined;
  }

  async showReport(uri: vscode.Uri, report: ExportReport, target?: vscode.Uri): Promise<boolean> {
    const webview = this.webviewByUri.get(uri.toString());
    if (webview) {
      await webview.postMessage({ type: "exportReport", report, target: target ? path.basename(target.fsPath) : undefined });
      return true;
    }
    const doc = await vscode.workspace.openTextDocument({ language: "markdown", content: reportMarkdown(report, target) });
    await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
    return true;
  }

  /** Masters for the editor: library + starters, and webview URIs of master folders (assets). */
  private async mastersPayload(document: vscode.TextDocument, webview: vscode.Webview) {
    const { entries, masters } = await this.library.list(document.uri);
    const assetBases: Record<string, string> = {};
    for (const e of entries) if (e.folder) assetBases[e.id] = webview.asWebviewUri(vscode.Uri.file(e.folder)).toString();
    return { entries, masters, assetBases };
  }

  private async masterAction(document: vscode.TextDocument, msg: any, webview?: vscode.Webview): Promise<unknown> {
    const uri = document.uri;
    switch (msg.action) {
      case "import":
        return this.library.importDocx(uri);
      case "create":
        return this.library.create(uri, String(msg.name || "New master"), msg.from ? String(msg.from) : undefined);
      case "duplicate":
        return this.library.create(uri, String(msg.name || `${msg.id} copy`), String(msg.id));
      case "rename":
        return this.library.rename(uri, String(msg.id), String(msg.name));
      case "delete":
        return this.library.delete(uri, String(msg.id));
      case "reimport":
        return this.library.reimport(uri, String(msg.id));
      case "importDocument": {
        const target = await this.library.importDocument(uri);
        if (target) await vscode.commands.executeCommand("vscode.openWith", target, "betterMarkdown.editor");
        return target?.toString();
      }
      // Master browser actions that need a name or a confirmation (webviews have no prompt()).
      case "renamePrompt": {
        const name = await vscode.window.showInputBox({ prompt: loc("Nouveau nom affiché (l’identifiant ne change pas)", "New display name (the id stays)"), value: String(msg.name ?? "") });
        return name ? this.library.rename(uri, String(msg.id), name) : undefined;
      }
      case "duplicatePrompt": {
        const name = await vscode.window.showInputBox({ prompt: loc("Nom de la copie", "Name of the copy"), value: `${msg.name ?? msg.id} copy` });
        return name ? this.library.create(uri, name, String(msg.id)) : undefined;
      }
      case "createPrompt": {
        const name = await vscode.window.showInputBox({ prompt: loc("Nom du masque", "Master name") });
        return name ? this.library.create(uri, name) : undefined;
      }
      case "deleteConfirm": {
        const yes = loc("Supprimer", "Delete");
        const pick = await vscode.window.showWarningMessage(loc(`Supprimer le masque « ${msg.name ?? msg.id} » ?`, `Delete master "${msg.name ?? msg.id}"?`), { modal: true }, yes);
        return pick === yes ? this.library.delete(uri, String(msg.id)) : undefined;
      }
      case "save":
        return this.library.save(uri, msg.master);
      // Picture for the master being edited: dropped / pasted bytes, else picked from disk.
      case "addPicture": {
        const id = String(msg.id);
        let bytes: Uint8Array;
        let name: string;
        if (typeof msg.data === "string") {
          bytes = Buffer.from(msg.data, "base64");
          name = String(msg.name || "picture.png");
        } else {
          const picked = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { [loc("Images", "Pictures")]: ["png", "jpg", "jpeg", "gif", "bmp", "svg", "webp"] }, openLabel: loc("Insérer dans le masque", "Insert into the master") }))?.[0];
          if (!picked) return undefined;
          bytes = await vscode.workspace.fs.readFile(picked);
          name = path.basename(picked.fsPath);
        }
        const pic = await this.library.addPicture(uri, id, bytes, name);
        return { ...pic, alt: path.basename(name, path.extname(name)), base: webview?.asWebviewUri(this.library.folderOf(uri, id)).toString() };
      }
      case "usage": {
        const u = await this.library.usage(uri, String(msg.id));
        return { documents: u.documents.map((d) => vscode.workspace.asRelativePath(d)), masters: u.masters };
      }
      case "openSource": {
        const file = vscode.Uri.joinPath(this.library.folderOf(uri, String(msg.id)), "master.json");
        await vscode.window.showTextDocument(file, { viewColumn: vscode.ViewColumn.Beside });
        return true;
      }
      default:
        throw new Error(`Unknown master action ${msg.action}`);
    }
  }

  async revealReviewComment(uri: vscode.Uri, focus: { noteId: number; line: number }): Promise<boolean> {
    if (uri.scheme !== "pi-mr" || !uri.path.toLowerCase().endsWith(".md")) return false;
    let panels = [...(this.reviewPanels.get(uri.toString()) ?? [])].filter((panel) => panel.visible);
    if (!panels.length) {
      await vscode.commands.executeCommand("vscode.openWith", uri, "betterMarkdown.editor");
      panels = [...(this.reviewPanels.get(uri.toString()) ?? [])].filter((panel) => panel.visible);
    }
    for (const panel of panels) void panel.webview.postMessage({ type: "revealReviewComment", focus });
    return panels.length > 0;
  }
  constructor(readonly context: vscode.ExtensionContext) {
    this.context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration(CONFIG_NAMESPACE)) return;
        const settings = readSettings();
        for (const wv of this.openWebviews) {
          wv.postMessage({ type: "settingsUpdated", settings });
        }
      }),
      // Deck thumbnails are rewritten in place: deck blocks reload their image.
      (() => {
        const watcher = vscode.workspace.createFileSystemWatcher("**/*.deck.png");
        const notify = () => { for (const wv of this.openWebviews) void wv.postMessage({ type: "deckThumbnailChanged" }); };
        watcher.onDidCreate(notify);
        watcher.onDidChange(notify);
        return watcher;
      })(),
      (() => {
        const watcher = vscode.workspace.createFileSystemWatcher("**/.markdown-studio/masters/**");
        const notify = () => {
          this.library.invalidate();
          for (const wv of this.openWebviews) void wv.postMessage({ type: "mastersChanged" });
          for (const fire of this.mastersListeners) fire();
        };
        watcher.onDidCreate(notify);
        watcher.onDidChange(notify);
        watcher.onDidDelete(notify);
        return watcher;
      })(),
      onCustomCssChange(async () => {
        const css = await readCustomCss();
        for (const wv of this.openWebviews) {
          wv.postMessage({ type: "customCss", css });
        }
      }),
    );
  }

  private activeWebview: vscode.Webview | null = null;
  private mastersListeners = new Set<() => void>();

  /** Called when the workspace master library changes on disk. */
  onMastersChanged(fire: () => void): void {
    this.mastersListeners.add(fire);
  }

  /** Message to the focused (else last focused) Markdown Studio editor; false when none is open. */
  postToStudio(msg: Record<string, unknown>): boolean {
    const webview = this.activeWebview ?? [...this.openWebviews].pop();
    if (!webview) return false;
    void webview.postMessage(msg);
    return true;
  }
  private recentPanes: DiffPane[] = [];
  private openWebviews = new Set<vscode.Webview>();
  /** Most recently focused rich editor webview per document URI. */
  private webviewByUri = new Map<string, vscode.Webview>();
  private reviewPanels = new Map<string, Set<vscode.WebviewPanel>>();
  private snapshotSequence = 0;
  private readonly pendingSnapshots = new Map<string, (html: string | undefined) => void>();

  /**
   * The rendered document of an open rich editor for `uri` as standalone
   * HTML (see webview/exportSnapshot.ts), or undefined when none is open.
   */
  async exportSnapshot(uri: vscode.Uri): Promise<string | undefined> {
    const webview = this.webviewByUri.get(uri.toString());
    if (!webview) return undefined;
    const requestId = `snapshot-${++this.snapshotSequence}`;
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingSnapshots.delete(requestId);
        resolve(undefined);
      }, 30_000);
      this.pendingSnapshots.set(requestId, (html) => {
        clearTimeout(timeout);
        resolve(html);
      });
      const theme = vscode.workspace.getConfiguration(CONFIG_NAMESPACE).get<string>("exportTheme", "light");
      void webview.postMessage({ type: "exportSnapshot", requestId, theme });
    });
  }

  openSearch() {
    this.activeWebview?.postMessage({ type: "openSearch" });
  }

  toggleZen() {
    this.activeWebview?.postMessage({ type: "toggleZen" });
  }

  private activeDocUri: vscode.Uri | undefined;

  /** Document of the focused rich editor tab, if the active tab is one. */
  activeUri(): vscode.Uri | undefined {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    if (
      input instanceof vscode.TabInputCustom &&
      input.viewType === "betterMarkdown.editor" &&
      input.uri.toString() === this.activeDocUri?.toString()
    ) {
      return input.uri;
    }
    return undefined;
  }

  /** Refresh embeds of the focused rich editor's document (no graph panel). */
  async refreshActiveEmbeds(): Promise<boolean> {
    const uri = this.activeUri();
    const document = uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    if (!document || !this.activeWebview) return false;
    try {
      await this.flush(document.uri);
      await this.refreshEmbeds(document, this.activeWebview);
    } catch (error) {
      vscode.window.showErrorMessage(`Markdown Studio: ${String(error)}`);
    }
    return true;
  }

  /** Insert a raw HTML block (toolkit directive) at the rich editor caret. */
  insertDirective(text: string): boolean {
    if (!this.activeWebview) return false;
    void this.activeWebview.postMessage({ type: "insertDirective", text });
    return true;
  }

  private loadCursor(filePath: string): number | undefined {
    const all =
      this.context.globalState.get<Record<string, number>>(CURSORS_KEY, {}) ??
      {};
    return all[filePath];
  }

  private async saveCursor(filePath: string, position: number): Promise<void> {
    const all =
      this.context.globalState.get<Record<string, number>>(CURSORS_KEY, {}) ??
      {};
    all[filePath] = position;
    await this.context.globalState.update(CURSORS_KEY, all);
  }

  /**
   * Setup prompt fired the first time the rich editor opens any file
   * post-install, and re-runnable via the `Markdown Studio: Open Setup
   * Prompt` command. The actual UI is rendered inside the webview (see
   * `SetupPrompt.tsx`); this method just routes the trigger to the right
   * webview. The webview posts `setupPromptChoice` back, which is
   * handled by `applySetupChoice` below.
   */
  showFirstRunConsent(webview?: vscode.Webview): void {
    const target = webview ?? this.activeWebview;
    if (target) {
      target.postMessage({ type: "showSetupPrompt" });
      return;
    }
    // Manual command path with no markdown file open — the in-webview
    // prompt has nowhere to render. Tell the user to open a file and
    // re-run, since the on-open path will fire automatically next time.
    vscode.window.showInformationMessage(
      "Open a markdown file in the rich editor to access Markdown Studio setup.",
    );
  }

  /**
   * Apply the user's setup-prompt choice. Called from the webview
   * message handler when `setupPromptChoice` arrives. Records consent so
   * the on-open prompt doesn't re-fire. The webview opens its own
   * settings panel for `review` directly, so no host action needed.
   */
  async applySetupChoice(_choice: string): Promise<void> {
    await this.context.globalState.update(CONSENT_SHOWN_KEY, true);
  }

  /**
   * Wipe all Markdown Studio user settings + the first-run consent flag,
   * so settings revert to defaults and the welcome modal fires again on
   * the next file open. Confirms before nuking so a stray click in the
   * command palette doesn't cost the user their configuration. Clears
   * every key from User scope; workspace overrides (if any) are left
   * alone so per-repo settings still apply.
   */
  async factoryReset(): Promise<void> {
    const RESET = "Reset";
    const choice = await vscode.window.showWarningMessage(
      "Factory reset Markdown Studio? All settings revert to defaults.",
      { modal: true },
      RESET,
    );
    if (choice !== RESET) return;

    const config = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
    for (const key of SETTING_KEYS) {
      await config.update(key, undefined, vscode.ConfigurationTarget.Global);
    }
    await this.context.globalState.update(CONSENT_SHOWN_KEY, undefined);

    // The onDidChangeConfiguration listener above will broadcast the
    // post-reset values to every open webview.

    vscode.window.showInformationMessage(
      "Markdown Studio: factory reset complete. Open any markdown file to see the welcome prompt.",
    );
  }

  /**
   * Fetch the HEAD version of a file via VSCode's built-in git extension.
   * Returns null if git isn't available, the file isn't tracked, or the ref
   * doesn't exist (e.g. new file).
   */
  private async getHeadContent(fileUri: vscode.Uri): Promise<string | null> {
    try {
      const gitExt = vscode.extensions.getExtension("vscode.git");
      if (!gitExt) return null;
      if (!gitExt.isActive) await gitExt.activate();
      // The git extension API is un-typed in @types/vscode — loose typing.
      const gitApi = (gitExt.exports as any).getAPI(1);
      if (!gitApi) return null;
      const repo = gitApi.repositories.find((r: any) =>
        fileUri.fsPath.startsWith(r.rootUri.fsPath),
      );
      if (!repo) return null;
      // Empty ref ('') = staged, 'HEAD' = committed. We want HEAD.
      const head = await repo.show("HEAD", fileUri.fsPath);
      return typeof head === "string" ? head : null;
    } catch {
      return null;
    }
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;

    // Non-file schemes (git:, conflictResolution:, vscode-scm:, ...) are read-
    // only. We still render them — e.g. git diff side panes get the rich
    // Tiptap view — but we suppress edit sync so we never try to write back.
    const isReadonly = document.uri.scheme !== "file";

    // Allow loading resources from the document's folder (for images)
    const docFolder = vscode.Uri.joinPath(document.uri, "..");
    // Graph Model Studio renderer used for ```gmc diagrams in the editor.
    const gmcRuntimeDir = vscode.Uri.joinPath(this.context.extensionUri, "dist", "markdown-preview");
    // Interactive graph editor, shown in an in-editor modal (iframe).
    const gmcEditorDir = vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview");
    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "dist"),
        gmcRuntimeDir,
        gmcEditorDir,
        docFolder,
        ...(vscode.workspace.workspaceFolders?.map((f) => f.uri) || []),
      ],
    };

    // Base URI for resolving relative image paths in webview
    const baseUri = webview.asWebviewUri(docFolder).toString();
    // Raw filesystem path of the document's folder (for restoring relative paths on save)
    const docFolderPath = docFolder.fsPath;

    const sync = new PanelSync(document, (m) => void webview.postMessage(m), isReadonly);
    // Export / save / source switch first collect this panel's pending edit.
    const flusher = async () => {
      await this.ask(webview, { type: "flushRequest" }, 3000);
    };
    const flushSet = this.flushers.get(document.uri.toString()) ?? new Set();
    flushSet.add(flusher);
    this.flushers.set(document.uri.toString(), flushSet);

    // The webview sends no edit on open (no normalization rewrite); edits
    // follow VS Code's save behavior, or `saveOnEdit`.
    let saveTimer: ReturnType<typeof setTimeout> | undefined;

    // First-run setup prompt, shown once post-install.
    const consentShownAtStart =
      this.context.globalState.get<boolean>(CONSENT_SHOWN_KEY) === true;

    this.openWebviews.add(webview);
    const pane: DiffPane = { document, webview, opened: Date.now(), ready: false, key: diffKey(document.uri) };
    this.pairDiffPane(pane);

    const msgDisposable = webview.onDidReceiveMessage(async (msg) => {
      if (typeof msg?.requestId === "string" && msg.requestId.startsWith("host-")) {
        this.pendingReplies.get(msg.requestId)?.(msg);
        this.pendingReplies.delete(msg.requestId);
        return;
      }
      try {
        if (msg.type === "undo" || msg.type === "redo") {
          // One history: VS Code's, for typing, layout and source edits alike.
          await enqueue(document.uri, async () => undefined);
          webviewPanel.reveal(undefined, false);
          await vscode.commands.executeCommand(msg.type);
          return;
        }
        if (msg.type === "save") {
          await enqueue(document.uri, async () => undefined);
          if (!isReadonly && document.isDirty) await document.save();
          return;
        }
        if (msg.type === "masters") {
          webview.postMessage({ type: "mastersResult", requestId: msg.requestId, ...(await this.mastersPayload(document, webview)) });
          return;
        }
        if (msg.type === "masterAction") {
          const result = await this.masterAction(document, msg, webview);
          webview.postMessage({ type: "masterActionResult", requestId: msg.requestId, result: result ?? null, ...(await this.mastersPayload(document, webview)) });
          return;
        }
        if (msg.type === "preflight") {
          await enqueue(document.uri, async () => undefined);
          webview.postMessage({ type: "preflightResult", requestId: msg.requestId, report: await preflight(this, document.uri) });
          return;
        }
        if (msg.type === "exportDocx") {
          await vscode.commands.executeCommand("markdownStudio.exportDocx", document.uri);
          return;
        }
        if (msg.type === "revealSource" && typeof msg.line === "number") {
          const editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false });
          const pos = new vscode.Position(Math.max(0, msg.line - 1), 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
          return;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (msg.requestId) webview.postMessage({ type: `${msg.type}Result`, requestId: msg.requestId, error: message });
        vscode.window.showErrorMessage(`Markdown Studio: ${message}`);
        return;
      }
      if (msg.type === "diffScroll") {
        pane.peer?.webview.postMessage({ ...msg, type: "diffScrollTo" });
        return;
      }
      if (msg.type === "review") {
        // Refresh: follow the merge request's latest head (a push moves it).
        if (msg.action === "load" && document.uri.scheme === "file") {
          const linked = await linkMrRevision(document).catch((err) => (console.warn("merge request lookup failed", err), false));
          if (!linked) {
            webview.postMessage({ type: "reviewResult", requestId: msg.requestId, action: "load", error: "No open merge request of the current branch changes this file." });
            return;
          }
        }
        await sendReview(document, webview, msg);
        return;
      }
      if (msg.type === "ready") {
        webview.postMessage({
          type: "init",
          ...sync.snapshot(),
          baseUri,
          docFolderPath,
          filePath: document.uri.fsPath,
          isReadonly,
          reviewEnabled: document.uri.scheme === "pi-mr",
          settings: readSettings(),
          cursorPosition: this.loadCursor(document.uri.fsPath),
          gmcRuntimeUri: webview
            .asWebviewUri(vscode.Uri.joinPath(gmcRuntimeDir, "runtime.js"))
            .toString(),
          gmcEditorUri: webview.asWebviewUri(vscode.Uri.joinPath(gmcEditorDir, "assets", "webview.js")).toString(),
          gmcEditorCssUri: webview.asWebviewUri(vscode.Uri.joinPath(gmcEditorDir, "assets", "webview.css")).toString(),
          gmcVersion: String(this.context.extension.packageJSON.version ?? ""),
        });
        webview.postMessage({ type: "customCss", css: await readCustomCss() });
        void this.mastersPayload(document, webview).then((payload) => webview.postMessage({ type: "mastersResult", ...payload }));
        pane.ready = true;
        sendDiff(pane);
        if (document.uri.scheme === "pi-mr") void sendReview(document, webview, { action: "load" });
        // A local file shows the discussions of its branch's open merge request.
        else
          void linkMrRevision(document).then(
            async (linked) => {
              if (!linked) return;
              await webview.postMessage({ type: "reviewEnabled" });
              await sendReview(document, webview, { action: "load" });
            },
            (err) => console.warn("merge request lookup failed", err),
          );
        // Fire the first-run setup prompt only after the webview has
        // signalled `ready` — posting earlier would land before the
        // message listener is attached and the message would be lost.
        if (!consentShownAtStart) {
          this.showFirstRunConsent(webview);
        }
      } else if (msg.type === "saveCursor") {
        if (
          typeof msg.position === "number" &&
          document.uri.scheme === "file"
        ) {
          await this.saveCursor(document.uri.fsPath, msg.position);
        }
      } else if (msg.type === "saveSettings") {
        await writeSettings(msg.settings as Record<string, unknown>);
      } else if (msg.type === "setupPromptChoice") {
        await this.applySetupChoice(msg.choice as string);
      } else if (msg.type === "requestGitDiff") {
        let headContent: string | null = null;
        if (document.uri.scheme === "file") {
          headContent = await this.getHeadContent(document.uri);
        }
        webview.postMessage({
          type: "gitDiffResponse",
          headContent,
          fileName: path.basename(document.uri.fsPath),
        });
      } else if (msg.type === "gmcViews") {
        try {
          const toolkit = path.join(this.context.extensionPath, "integrations", "markdown-code-embedder");
          const { readSource } = require(path.join(toolkit, "utils.js"));
          const { gmcSourceHash } = require(path.join(toolkit, "embedder.js"));
          const { content, resolvedPath } = await readSource(document, String(msg.file));
          const stale = typeof msg.hash === "string" && msg.hash !== gmcSourceHash(content, msg.view, msg.theme);
          void webview.postMessage({ type: "gmcViewsResult", requestId: msg.requestId, views: gmcViewNames(content), stale, uri: vscode.Uri.file(resolvedPath).toString() });
        } catch (error) {
          void webview.postMessage({ type: "gmcViewsResult", requestId: msg.requestId, error: error instanceof Error ? error.message : String(error) });
        }
      } else if (msg.type === "gmcReadFile") {
        // Embed card → interactive graph editor on the embedded .gmc file.
        let source: string | undefined;
        try {
          const file = vscode.Uri.file(path.resolve(path.dirname(document.uri.fsPath), String(msg.file)));
          source = (await vscode.workspace.openTextDocument(file)).getText();
        } catch (err) {
          vscode.window.showErrorMessage(`Markdown Studio: could not open ${msg.file}: ${err instanceof Error ? err.message : String(err)}`);
        }
        webview.postMessage({ type: "gmcReadFileResult", requestId: msg.requestId, source });
      } else if (msg.type === "gmcWriteFile") {
        // Saved from that editor: write the .gmc, then regenerate the embeds
        // (re-renders the PNG when the source hash changed).
        try {
          const file = vscode.Uri.file(path.resolve(path.dirname(document.uri.fsPath), String(msg.file)));
          const target = await vscode.workspace.openTextDocument(file);
          const source = String(msg.source);
          if (target.getText() === source && !target.isDirty) return;
          if (target.getText() !== source) {
            const edit = new vscode.WorkspaceEdit();
            edit.replace(file, new vscode.Range(0, 0, target.lineCount, 0), source);
            await vscode.workspace.applyEdit(edit);
          }
          await target.save();
          await this.refreshEmbeds(document, webview);
        } catch (err) {
          vscode.window.showErrorMessage(`Markdown Studio: could not save ${msg.file}: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else if (msg.type === "gmcExtract") {
        // GMC block → new .gmc file next to the document; reply with its
        // relative path for the embed directive.
        let file: string | undefined;
        try {
          const folder = assetsFolder(document);
          await vscode.workspace.fs.createDirectory(folder);
          const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.joinPath(folder, path.basename(String(msg.name || "diagram.gmc"))),
            filters: { "Graph Model": ["gmc"] },
            saveLabel: "Create and embed",
          });
          if (target) {
            const source = String(msg.source ?? "");
            await vscode.workspace.fs.writeFile(target, Buffer.from(source.endsWith("\n") ? source : `${source}\n`, "utf8"));
            const rel = path.relative(path.dirname(document.uri.fsPath), target.fsPath).replace(/\\/g, "/");
            file = rel.startsWith(".") ? rel : `./${rel}`;
          }
        } catch (err) {
          vscode.window.showErrorMessage(`Markdown Studio: could not create the .gmc file: ${err instanceof Error ? err.message : String(err)}`);
        }
        webview.postMessage({ type: "gmcExtractResult", requestId: msg.requestId, file });
      } else if (msg.type === "gmcSave") {
        // Save requests from the in-editor graph modal (export PNG/SVG/GMC…).
        const options = (msg.options ?? {}) as { defaultName?: string; filters?: { name: string; extensions: string[] }[] };
        let saved = false;
        let error: string | undefined;
        try {
          const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.joinPath(document.uri, "..", options.defaultName || "graph"),
            filters: options.filters
              ? Object.fromEntries(options.filters.map((f) => [f.name, f.extensions]))
              : undefined,
          });
          if (target) {
            const bytes = msg.kind === "saveText"
              ? Buffer.from(String(msg.content), "utf8")
              : Uint8Array.from(msg.content as number[]);
            await vscode.workspace.fs.writeFile(target, bytes);
            saved = true;
          }
        } catch (err) {
          error = err instanceof Error ? err.message : String(err);
        }
        webview.postMessage({ type: "gmcSaveResult", requestId: msg.requestId, saved, error });
      } else if (msg.type === "refreshEmbed") {
        try {
          if (isReadonly) throw new Error("This revision is read-only.");
          if (!Number.isInteger(msg.version) || msg.version !== document.version) throw new Error("The source changed. Retry after it syncs.");
          const offset = msg.offset;
          if (offset !== undefined && (!Number.isInteger(offset) || offset < 0 || typeof msg.open !== "string" || !/^<!--\s*(?:embed|link):/i.test(msg.open) || !document.getText().startsWith(msg.open, offset))) {
            throw new Error("Could not find this embed in the source.");
          }
          await this.refreshEmbeds(document, webview, offset, msg.version);
          void webview.postMessage({ type: "refreshEmbedResult", requestId: msg.requestId });
        } catch (error) {
          void webview.postMessage({ type: "refreshEmbedResult", requestId: msg.requestId, error: error instanceof Error ? error.message : String(error) });
        }
      } else if (msg.type === "runCommand") {
        // Graph Model Studio / toolkit commands that act on this document.
        // The rich editor has no active text editor, so pass the URI (and
        // GMC fence index where relevant) explicitly.
        const command = String(msg.command);
        if (!TOOLKIT_COMMANDS.has(command)) return;
        if (command === "markdown-embed.update") {
          // Run the bundled embedder directly: another extension may own the
          // command id (e.g. a standalone Graph Model Studio that needs a text
          // editor), and this document is open in a custom editor.
          await this.refreshEmbeds(document, webview);
          return;
        }
        const args: unknown[] = [document.uri];
        if (typeof msg.blockIndex === "number") args.push(msg.blockIndex);
        try {
          await vscode.commands.executeCommand(command, ...args);
        } catch (err) {
          vscode.window.showErrorMessage(
            `Markdown Studio: ${command} failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } else if (msg.type === "exportSnapshotResult") {
        const pending = this.pendingSnapshots.get(String(msg.requestId));
        if (!pending) return;
        this.pendingSnapshots.delete(String(msg.requestId));
        if (typeof msg.html !== "string" && msg.error) {
          vscode.window.showWarningMessage(`Markdown Studio: rendered export unavailable (${msg.error}); using the Markdown renderer.`);
        }
        pending(typeof msg.html === "string" ? msg.html : undefined);
      } else if (msg.type === "gmcRenderPngResult") {
        const pending = this.pendingPngs.get(String(msg.requestId));
        if (!pending) return;
        this.pendingPngs.delete(String(msg.requestId));
        if (typeof msg.dataUrl === "string") pending.resolve(msg.dataUrl);
        else pending.reject(new Error(String(msg.error ?? "render failed")));
      } else if (msg.type === "toggleEditor") {
        vscode.commands.executeCommand(
          "vscode.openWith",
          document.uri,
          "default",
        );
      } else if (msg.type === "openLink") {
        const href = msg.href as string;
        if (href.startsWith("http://") || href.startsWith("https://")) {
          vscode.env.openExternal(vscode.Uri.parse(href));
        } else {
          // Relative link — resolve against the document's folder
          const docDir = path.dirname(document.uri.fsPath);
          const targetPath = path.resolve(docDir, href);
          const targetUri = vscode.Uri.file(targetPath);
          try {
            await vscode.commands.executeCommand("vscode.open", targetUri);
          } catch {
            // If file doesn't exist, ignore
          }
        }
      } else if (msg.type === "openDeck") {
        // Deck block: always the Slides Studio editor (not the .deck text view).
        const target = vscode.Uri.file(path.resolve(path.dirname(document.uri.fsPath), String(msg.href)));
        try {
          await vscode.commands.executeCommand("vscode.openWith", target, "corporateSlides.editor");
        } catch (err) {
          vscode.window.showErrorMessage(`Markdown Studio: could not open ${msg.href}: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else if (msg.type === "pickDeck") {
        // Slash menu "Slide Deck": pick a .deck; its thumbnail is `<deck>.png`.
        const picked = await vscode.window.showOpenDialog({
          defaultUri: vscode.Uri.file(docFolderPath),
          canSelectMany: false,
          filters: { "Slide decks": ["deck"] },
          openLabel: "Insert deck",
        });
        const deck = picked?.[0];
        let reply: Record<string, unknown> = {};
        if (deck) {
          const rel = path.relative(docFolderPath, deck.fsPath).replace(/\\/g, "/");
          const href = rel.startsWith(".") ? rel : `./${rel}`;
          let title = path.basename(deck.fsPath, ".deck");
          try {
            const head = Buffer.from(await vscode.workspace.fs.readFile(deck)).toString("utf8").slice(0, 4000);
            title = /^---\r?\n[\s\S]*?^title:\s*["']?(.+?)["']?\s*$/m.exec(head)?.[1] ?? title;
          } catch {
            // Unreadable deck: keep the file name.
          }
          reply = { href, title, src: `${baseUri}/${rel}.png` };
          // No thumbnail yet: Slides Studio writes it when it opens the deck.
          try {
            await vscode.workspace.fs.stat(vscode.Uri.file(`${deck.fsPath}.png`));
          } catch {
            void vscode.commands.executeCommand("vscode.openWith", deck, "corporateSlides.editor", { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
          }
        }
        webview.postMessage({ type: "pickDeckResult", requestId: msg.requestId, ...reply });
      } else if (msg.type === "promptImageUrl") {
        const url = await vscode.window.showInputBox({
          prompt: "Image URL",
          placeHolder: "https://example.com/image.png",
        });
        webview.postMessage({ type: "imageUrlResult", url: url || null });
      } else if (msg.type === "uploadImage") {
        try {
          const data = Buffer.from(msg.data as string, "base64");
          const requested = path.basename(msg.filename as string);
          const folder = assetsFolder(document).fsPath;
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(folder));
          // Find unique filename
          let finalName = requested;
          let counter = 1;
          while (true) {
            const dest = vscode.Uri.file(path.join(folder, finalName));
            try {
              await vscode.workspace.fs.stat(dest);
              const ext = path.extname(requested);
              const base = path.basename(requested, ext);
              finalName = `${base}-${counter}${ext}`;
              counter++;
            } catch {
              break; // doesn't exist, use this name
            }
          }
          const destUri = vscode.Uri.file(path.join(folder, finalName));
          await vscode.workspace.fs.writeFile(destUri, data);
          const rel = path.relative(docFolderPath, destUri.fsPath).replace(/\\/g, "/");
          webview.postMessage({
            type: "imageUploaded",
            src: `${baseUri}/${rel}`,
          });
        } catch (err: any) {
          webview.postMessage({ type: "imageUploaded", src: null });
        }
      } else if (msg.type === "edit") {
        // Versioned replacements (panelSync.ts); only changed spans are written, so cursors,
        // folding and scroll of a source editor on the same file stay put.
        await sync.edit(msg);
        if (
          vscode.workspace.getConfiguration(CONFIG_NAMESPACE).get<boolean>("saveOnEdit", false)
        ) {
          // Save shortly after the last change (typing stays smooth).
          clearTimeout(saveTimer);
          saveTimer = setTimeout(() => {
            if (document.isDirty) document.save().then(undefined, () => {});
          }, 800);
        }
      }
    });

    webview.html = this.getHtmlForWebview(webview, isPaperDocument(document.uri));

    // Track active webview for search command
    const uriKey = document.uri.toString();
    if (document.uri.scheme === "pi-mr") {
      const panels = this.reviewPanels.get(uriKey) ?? new Set<vscode.WebviewPanel>();
      panels.add(webviewPanel);
      this.reviewPanels.set(uriKey, panels);
    }
    this.webviewByUri.set(uriKey, webview);
    if (webviewPanel.active) {
      this.activeWebview = webview;
      this.activeDocUri = document.uri;
    }
    webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active) {
        this.activeWebview = webview;
        this.activeDocUri = document.uri;
        this.webviewByUri.set(uriKey, webview);
      }
    });

    const docChangeDisposable = vscode.workspace.onDidChangeTextDocument(
      (e) => {
        if (e.document.uri.toString() !== document.uri.toString()) return;
        if (e.contentChanges.length === 0) return;
        sendDiff(pane);
        if (pane.peer) sendDiff(pane.peer);
        sync.onDidChange();
      },
    );
    const modelSaveDisposable = vscode.workspace.onDidSaveTextDocument((saved) => {
      if (/\.(?:gmc|graphmodel)$/i.test(saved.uri.path)) void webview.postMessage({ type: "gmcModelSaved", uri: saved.uri.toString() });
    });

    webviewPanel.onDidDispose(() => {
      const reviewPanels = this.reviewPanels.get(uriKey);
      reviewPanels?.delete(webviewPanel);
      if (reviewPanels?.size === 0) this.reviewPanels.delete(uriKey);
      pane.disposed = true;
      if (pane.peer) pane.peer.peer = undefined;
      msgDisposable.dispose();
      docChangeDisposable.dispose();
      modelSaveDisposable.dispose();
      flushSet.delete(flusher);
      if (!flushSet.size) this.flushers.delete(document.uri.toString());
      this.openWebviews.delete(webview);
      if (this.webviewByUri.get(uriKey) === webview) this.webviewByUri.delete(uriKey);
    });
  }

  /**
   * VS Code's diff editor on a .md opens this editor on both sides, with no
   * API telling either side about the other. Pair two panes of the same file
   * resolved within a few seconds, at least one of them not `file:` (git:,
   * …): the non-file / earlier one is the original. Each then gets the other
   * side's text (`diffPeer`, for change marks) and scroll positions.
   */
  private pairDiffPane(pane: DiffPane): void {
    const now = Date.now();
    this.recentPanes = this.recentPanes.filter((p) => now - p.opened < 3000 && !p.peer && !p.disposed);
    const partner = this.recentPanes.find(
      (p) =>
        p.key === pane.key &&
        p.document.uri.toString() !== pane.document.uri.toString() &&
        (p.document.uri.scheme !== "file" || pane.document.uri.scheme !== "file"),
    );
    if (!partner) {
      this.recentPanes.push(pane);
      return;
    }
    partner.peer = pane;
    pane.peer = partner;
    // Resolution order is NOT reliable: each side resolves once its content
    // is loaded, so two remote sides (merge request base / head) race. Ask the
    // URIs and the diff tab first, resolution order only as a last resort.
    const paneIsOriginal = isOriginalSide(pane.document.uri, partner.document.uri);
    pane.side = paneIsOriginal ? "original" : "modified";
    partner.side = paneIsOriginal ? "modified" : "original";
    const original = paneIsOriginal ? pane : partner;
    const modified = paneIsOriginal ? partner : pane;
    const fallback = () => {
      sendDiff(pane);
      sendDiff(partner);
    };
    if (!this.redirectToRichDiff(original.document.uri, modified.document.uri, fallback)) fallback();
  }

  /**
   * A diff VS Code opened with this editor on both sides (Source Control,
   * Git history, merge request) becomes the rich diff panel: one diff viewer
   * whatever opened it. Diffs from other tools (their own URI schemes, e.g.
   * an AI assistant's proposed edit) keep VS Code's diff.
   */
  private redirectToRichDiff(left: vscode.Uri, right: vscode.Uri, fallback: () => void): boolean {
    const known = (u: vscode.Uri) => ["file", "git", "gitlens", "pi-mr"].includes(u.scheme);
    if (!known(left) || !known(right)) return false;
    if (!vscode.workspace.getConfiguration(CONFIG_NAMESPACE).get<boolean>("openDiffAsRich", true)) return false;
    setTimeout(async () => {
      // Two editors opened together without a diff tab (e.g. a file and its HEAD copy): not a diff.
      if (!(await closeNativeDiffTab(left, right))) return fallback();
      await BetterMarkdownDiffPanel.createOrShow(this.context, left, right, diffTitle(left, right));
    }, 0);
    return true;
  }

  private pngSequence = 0;
  private readonly pendingPngs = new Map<string, { resolve(dataUrl: string): void; reject(error: Error): void }>();

  /**
   * Render a `.gmc` image embed in this rich editor's own (visible) webview
   * with the Markdown runtime, then write the PNG. Unlike `gmc.renderFilePng`
   * this never opens the graph panel.
   */
  private async renderPngInWebview(
    webview: vscode.Webview,
    pngUri: vscode.Uri,
    source: string,
    view: string | undefined,
    theme: string | undefined,
    assertCurrent: () => void,
  ): Promise<void> {
    assertCurrent();
    const config = vscode.workspace.getConfiguration("gmc.export");
    const requested = theme ?? config.get<string>("theme", "auto");
    const kind = vscode.window.activeColorTheme.kind;
    const resolvedTheme = requested === "light" || requested === "dark"
      ? requested
      : kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight ? "light" : "dark";
    const requestId = `png-${++this.pngSequence}`;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingPngs.delete(requestId);
        reject(new Error("the rich editor did not return the diagram within 60 s"));
      }, 60_000);
      this.pendingPngs.set(requestId, {
        resolve: (value) => { clearTimeout(timeout); resolve(value); },
        reject: (error) => { clearTimeout(timeout); reject(error); },
      });
      void webview.postMessage({
        type: "gmcRenderPng",
        requestId,
        source,
        view,
        theme: resolvedTheme,
        width: config.get<number>("width", 1600),
        height: config.get<number>("height", 1000),
      });
    });
    try {
      assertCurrent();
      await vscode.workspace.fs.writeFile(pngUri, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
      assertCurrent();
      void webview.postMessage({ type: "gmcPngSaved", requestId, src: webview.asWebviewUri(pngUri).toString() });
    } catch (error) {
      void webview.postMessage({ type: "gmcPngDiscarded", requestId });
      throw error;
    }
  }

  /**
   * Regenerate embeds / TOCs of `document` with the bundled toolkit embedder. Without a webview
   * (no editor open yet), `.gmc` pictures are rendered the embedder's own way.
   */
  async refreshEmbeds(document: vscode.TextDocument, webview?: vscode.Webview, offset?: number, version?: number): Promise<void> {
    const snapshotVersion = version ?? document.version;
    const assertCurrent = () => {
      if (document.version !== snapshotVersion) throw new Error("The source changed while refreshing. Retry after it syncs.");
    };
    try {
      const { MarkdownEmbedder } = require(
        path.join(this.context.extensionPath, "integrations", "markdown-code-embedder", "embedder.js"),
      );
      const embedder = new MarkdownEmbedder();
      embedder.forceGmcRender = offset !== undefined;
      if (webview) {
        embedder.renderGmcPng = (_sourceUri: vscode.Uri, pngUri: vscode.Uri, view: string | undefined, theme: string | undefined, source: string) =>
          this.renderPngInWebview(webview, pngUri, source, view, theme, assertCurrent);
      }
      const edits: vscode.TextEdit[] = await embedder.generateEdits(document, offset);
      const errors: { file: string; message: string }[] = embedder.errors;
      if (errors.length) {
        const message = `Could not update ${errors.map((e) => `${e.file} (${e.message})`).join(", ")}`;
        if (offset !== undefined) throw new Error(message);
        vscode.window.showErrorMessage(`Markdown Studio: ${message}`);
      }
      await enqueue(document.uri, async () => {
        assertCurrent();
        if (!edits.length) return;
        const edit = new vscode.WorkspaceEdit();
        edit.set(document.uri, edits.sort((a, b) => b.range.start.compareTo(a.range.start)));
        if (!(await vscode.workspace.applyEdit(edit))) throw new Error("VS Code refused the embed changes.");
      });
      if (edits.length === 0) {
        if (errors.length) return;
        vscode.window.setStatusBarMessage("Markdown Studio: embeds are up to date", 3000);
        return;
      }
      vscode.window.setStatusBarMessage(`Markdown Studio: updated ${edits.length} embed(s)`, 3000);
    } catch (err) {
      if (version !== undefined) throw err;
      vscode.window.showErrorMessage(
        `Markdown Studio: updating embeds failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private getHtmlForWebview(webview: vscode.Webview, paper = false): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "dist", "rich-editor", "webview.js"),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "dist", "rich-editor", "editor.css"),
    );
    const nonce = getNonce();

    return `<!DOCTYPE html>
<html lang="${vscode.env.language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}' ${webview.cspSource} 'wasm-unsafe-eval'; frame-src 'self' ${webview.cspSource} blob: data:; connect-src ${webview.cspSource}; font-src ${webview.cspSource} data:; img-src ${webview.cspSource} data: blob: https:;">
  <link href="${styleUri}" rel="stylesheet">
  <title>Markdown Studio</title>
</head>
<body${paper ? ' data-studio="paper"' : ""}>
  <div id="root"></div>
  <script nonce="${nonce}" type="module" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

/** `.paper` = Markdown laid out as a paginated document (Word-like studio); `.md` stays a continuous editor. */
export function isPaperDocument(uri: vscode.Uri): boolean {
  return /\.paper$/i.test(uri.path);
}

interface DiffPane {
  document: vscode.TextDocument;
  webview: vscode.Webview;
  opened: number;
  ready: boolean;
  /** Lower-cased file path (git: URIs carry it in their query). */
  key: string;
  peer?: DiffPane;
  side?: "original" | "modified";
  disposed?: boolean;
}

/** Side a URI declares itself: a working file is modified, a merge request URI carries `m.side`. */
function declaredSide(uri: vscode.Uri): "original" | "modified" | undefined {
  if (uri.scheme === "file") return "modified";
  if (uri.scheme === "pi-mr") {
    try {
      const side = (JSON.parse(uri.query) as { m?: { side?: string } }).m?.side;
      if (side === "old") return "original";
      if (side === "new") return "modified";
    } catch {
      // Malformed query: fall through.
    }
  }
  return undefined;
}

/**
 * Whether `uri` is the original side of the diff it forms with `other`
 * (`other` resolved first). Order of evidence: what either URI declares, an
 * open diff tab of the pair, then resolution order (the earlier one is original).
 */
function isOriginalSide(uri: vscode.Uri, other: vscode.Uri): boolean {
  const mine = declaredSide(uri);
  const theirs = declaredSide(other);
  if (mine && mine !== theirs) return mine === "original";
  if (theirs && theirs !== mine) return theirs === "modified";
  const same = (a: vscode.Uri, b: vscode.Uri) => a.toString() === b.toString();
  for (const tab of vscode.window.tabGroups.all.flatMap((g) => g.tabs)) {
    const input = tab.input;
    if (!(input instanceof vscode.TabInputTextDiff)) continue;
    if (same(input.original, uri) && same(input.modified, other)) return true;
    if (same(input.original, other) && same(input.modified, uri)) return false;
  }
  return false;
}

function diffKey(uri: vscode.Uri): string {
  let file = uri.fsPath;
  if (uri.scheme !== "file") {
    try {
      file = JSON.parse(uri.query).path ?? file;
    } catch {
      // Not a git-style query: use the path.
    }
  }
  return path.normalize(file).toLowerCase();
}

function sendDiff(pane: DiffPane): void {
  if (!pane.ready || !pane.peer) return;
  void pane.webview.postMessage({
    type: "diffPeer",
    side: pane.side,
    own: pane.document.getText(),
    other: pane.peer.document.getText(),
  });
}

function getNonce(): string {
  let text = "";
  const possible =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
