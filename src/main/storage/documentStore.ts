import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DocumentBinding, SaveFileDataInput } from '../../types/ipc-schemas.js';
import type { SaveFileResult } from '../../types/electron.js';
import { convertMarkdownToText } from '../../utils/textConverter.js';
import { isMarkdownFile } from '../markitdown.js';
import { atomicWrite, atDestination, inspectDestination, missing, protectsSource, readMarkdown } from './documentFiles.js';

interface WriteGrant {
  selected: string;
  resolved: string;
  active: boolean;
}

type Owner = object;
export type ConflictChoice = 'cancel' | 'reload' | 'saveAs' | 'overwrite';
export interface SaveContext {
  owner: Owner;
  current: () => boolean;
  choosePath: (suggestion: string) => Promise<string | undefined>;
  conflict: (name: string) => Promise<ConflictChoice>;
  renderPdf: (content: string) => Promise<Buffer>;
  saved: (selected: string, resolved: string) => void;
}

function suggestedName(data: SaveFileDataInput): string {
  const source = data.filePath || path.basename(data.filename);
  if (isMarkdownFile(source)) return source;
  return (data.filePath ? source.slice(0, source.length - path.extname(source).length) : source) + '.md';
}

function outputFormat(selected: string) {
  if (isMarkdownFile(selected)) return 'md';
  const ext = path.extname(selected).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.txt') return 'txt';
  throw new Error('Choose a Markdown, PDF or text file.');
}

export function createDocumentStore() {
  // A read grant, paste or drag alone never issues a write token. The receiving
  // tab activates the token after React has committed the document.
  const windows = new WeakMap<Owner, Map<string, WriteGrant>>();

  function issue(owner: Owner, selected: string, resolved: string, revision: string): DocumentBinding {
    const token = randomUUID();
    const documents = windows.get(owner) ?? new Map<string, WriteGrant>();
    documents.set(token, { selected, resolved, active: false });
    windows.set(owner, documents);
    return { token, revision };
  }

  function setActive(owner: Owner, token: string, active: boolean) {
    const documents = windows.get(owner);
    const grant = documents?.get(token);
    if (!grant) return;
    if (active) grant.active = true;
    else documents?.delete(token);
  }

  function lookup(owner: Owner, selected: string, binding?: DocumentBinding) {
    const grant = binding && windows.get(owner)?.get(binding.token);
    if (grant?.active && grant.selected === selected &&
        isMarkdownFile(selected) && isMarkdownFile(grant.resolved)) return grant;
    return undefined;
  }

  function transfer(from: Owner, to: Owner, selected: string, resolved: string, binding?: DocumentBinding) {
    if (binding && lookup(from, selected, binding)?.resolved === resolved) {
      return issue(to, selected, resolved, binding.revision);
    }
    return undefined;
  }

  async function direct(data: SaveFileDataInput, ctx: SaveContext): Promise<SaveFileResult | undefined> {
    const { binding, filePath, content } = data;
    if (!filePath || !binding || data.saveAs) return;
    const grant = lookup(ctx.owner, filePath, binding);
    if (!grant) return;
    const live = () => ctx.current() && lookup(ctx.owner, filePath, binding) === grant;

    return atDestination(grant.resolved, async () => {
      if (!live()) throw new Error('Cancelled');
      // Missing, retargeted or ambiguous paths need a new native selection.
      const target = await inspectDestination(filePath).catch(() => undefined);
      if (!target?.stats || target.stats.nlink !== 1n || target.resolved !== grant.resolved) return;
      const disk = await readMarkdown(target.resolved).catch(error => {
        if (missing(error)) return undefined;
        throw error;
      });
      if (!disk) return;
      if (!live()) throw new Error('Cancelled');
      if (binding.revision !== disk.revision) {
        const choice = await ctx.conflict(path.basename(filePath));
        if (!live() || choice === 'cancel') throw new Error('Cancelled');
        if (choice === 'saveAs') return;
        if (choice === 'reload') {
          const latest = await readMarkdown(target.resolved);
          return { kind: 'reloaded', content: latest.content, filePath, binding: { ...binding, revision: latest.revision } };
        }
        if (choice !== 'overwrite') throw new Error('Cancelled');
      }
      if (content === disk.content) {
        return { kind: 'saved', filePath, binding: { ...binding, revision: disk.revision } };
      }
      const revision = await atomicWrite(target, Buffer.from(content), live).catch(error => {
        if (missing(error)) return undefined;
        throw error;
      });
      if (!revision) return;
      return { kind: 'saved', filePath, binding: { ...binding, revision } };
    });
  }

  async function save(data: SaveFileDataInput, ctx: SaveContext, pdfOnly = false): Promise<SaveFileResult> {
    if (!ctx.current()) throw new Error('Cancelled');
    const original = data.filePath && lookup(ctx.owner, data.filePath, data.binding);
    const live = () => ctx.current() && (!original || lookup(ctx.owner, original.selected, data.binding) === original);
    const result = await direct(data, ctx);
    if (result) return result;
    if (!live()) throw new Error('Cancelled');
    const selected = await ctx.choosePath(suggestedName(data));
    if (!selected || !live()) throw new Error('Cancelled');
    const format = outputFormat(selected);
    if (pdfOnly && format !== 'pdf') throw new Error('Choose a PDF file.');
    const target = await inspectDestination(selected);
    if (outputFormat(target.resolved) !== format) throw new Error('Choose a different file.');
    if (data.filePath && !isMarkdownFile(data.filePath) && await protectsSource(data.filePath, target)) {
      throw new Error('Choose a new filename to preserve the converted source.');
    }
    return atDestination(target.resolved, async () => {
      const bytes = format === 'pdf' ? await ctx.renderPdf(data.content)
        : Buffer.from(format === 'txt' ? convertMarkdownToText(data.content) : data.content);
      const revision = await atomicWrite(target, bytes, live);
      if (format !== 'md') return { kind: 'exported', filePath: selected, format };

      if (data.binding) setActive(ctx.owner, data.binding.token, false);
      const binding = issue(ctx.owner, selected, target.resolved, revision);
      // The bytes have been published. Never report the save as failed because
      // a menu refresh or a now-closed window failed after the rename.
      try {
        ctx.saved(selected, target.resolved);
      } catch {
        console.warn('Document saved. Could not refresh recent files.');
      }
      return { kind: 'saved', filePath: selected, binding };
    });
  }

  return { issue, transfer, setActive, save, clear: (owner: Owner) => windows.delete(owner) };
}
