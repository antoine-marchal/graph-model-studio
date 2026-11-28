import * as vscode from 'vscode';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { renderedImageSrc, tr } from '@corporate-slides/core';
import { log } from './log';

/** Graph Model Studio commands (same extension). */
const RENDER = 'gmc.renderFilePng';
const PREVIEW = 'gmc.openPreview';
const LAYOUT = 'gmc.renderFileLayout';

/** New diagrams start empty: the user models from scratch in the inline editor. */
const blank = (title: string) => `model {
}

views {
  view main ${JSON.stringify(title)} {
    include *
    autolayout lr
  }
}
`;

/** Graph Model Studio's interactive editor bundle, shipped by this same extension. */
export function gmsEditorBundle(extension: vscode.Extension<unknown>): { dir: vscode.Uri; js: vscode.Uri; css: vscode.Uri; version: string } {
  const dir = vscode.Uri.joinPath(extension.extensionUri, 'dist', 'webview');
  return { dir, js: vscode.Uri.joinPath(dir, 'assets', 'webview.js'), css: vscode.Uri.joinPath(dir, 'assets', 'webview.css'), version: String(extension.packageJSON.version ?? '') };
}

export async function createGmc(file: string, title: string): Promise<void> {
  if (existsSync(file)) return;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, blank(title), 'utf8');
}

/** Render `x.gmc` to `x.png` with the Graph Model Studio renderer (light theme: slides are printed on white). */
export async function renderGmc(file: string): Promise<void> {
  try {
    await vscode.commands.executeCommand(RENDER, vscode.Uri.file(file), vscode.Uri.file(renderedImageSrc(file)), undefined, 'light');
  } catch (e) {
    log.error(`GMC render failed: ${file}`, e);
    throw new Error(tr(`Rendu du diagramme impossible : ${(e as Error).message}`, `Diagram rendering failed: ${(e as Error).message}`));
  }
}

/** The diagram's first view as laid out by Graph Model Studio: boxes (px), names, types, relations. */
export async function layoutGmc(file: string): Promise<unknown> {
  try {
    return await vscode.commands.executeCommand(LAYOUT, vscode.Uri.file(file));
  } catch (e) {
    log.error(`GMC layout failed: ${file}`, e);
    throw new Error(tr(`Mise en page du diagramme impossible : ${(e as Error).message}`, `Diagram layout failed: ${(e as Error).message}`));
  }
}

/** Open the diagram source beside the deck with the Graph Model Studio canvas. */
export async function openGmc(file: string): Promise<void> {
  await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.Beside, preview: false });
  await vscode.commands.executeCommand(PREVIEW);
}
