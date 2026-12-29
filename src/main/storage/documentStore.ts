import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DocumentBinding, SaveFileDataInput } from '../../types/ipc-schemas.js';
import type { SaveFileResult } from '../../types/electron.js';
import { convertMarkdownToText } from '../../utils/textConverter.js';
import { isMarkdownFile } from '../markitdown.js';
import { atomicWrite, atDestination, inspectDestination, protectsSource, readMarkdown } from './documentFiles.js';

interface OpenDocument {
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
  if (isMarkdownFile(source)) {
    if (!data.filePath) return source;
    const { dir, name, ext } = path.parse(source);
    return path.join(dir, name + ' copy' + ext);
  }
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
  // Tokens track the lifetime and revision of an open tab. Only the native
  // Save As dialog can choose a destination, including for a previously saved tab.
  const windows = new WeakMap<Owner, Map<string, OpenDocument>>();

  function issue(owner: Owner, selected: string, resolved: string, revision: string): DocumentBinding {
    const token = randomUUID();
    const documents = windows.get(owner) ?? new Map<string, OpenDocument>();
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

  async function save(data: SaveFileDataInput, ctx: SaveContext, pdfOnly = false): Promise<SaveFileResult> {
    const { binding, filePath, content } = data;
    const original = filePath ? lookup(ctx.owner, filePath, binding) : undefined;
    const live = () => ctx.current() && (!original || lookup(ctx.owner, original.selected, binding) === original);

    // A conflict can return to Save As. Release the destination queue before
    // reopening the picker so another window can finish its own save.
    while (live()) {
      const selected = await ctx.choosePath(suggestedName(data));
      if (!selected || !live()) throw new Error('Cancelled');
      const format = outputFormat(selected);
      if (pdfOnly && format !== 'pdf') throw new Error('Choose a PDF file.');
      // Queue a confirmed original immediately, before asynchronous file checks
      // can reorder two windows. Capture new destinations before waiting so a
      // name taken while queued cannot silently become a replacement.
      const destination = original?.selected === selected ? original : await inspectDestination(selected);
      const result = await atDestination<SaveFileResult | undefined>(destination.resolved, async () => {
        const target = 'stats' in destination ? destination : await inspectDestination(selected);
        if (!live()) throw new Error('Cancelled');
        if (target.resolved !== destination.resolved) {
          throw new Error('The original path changed. Choose a new filename.');
        }
        if (outputFormat(target.resolved) !== format) throw new Error('Choose a different file.');
        if (filePath && !isMarkdownFile(filePath) && await protectsSource(filePath, target)) {
          throw new Error('Choose a new filename to preserve the converted source.');
        }
        if (original && binding && target.stats && target.resolved === original.resolved) {
          const disk = await readMarkdown(target.resolved);
          if (!live()) throw new Error('Cancelled');
          if (binding.revision !== disk.revision) {
            const choice = await ctx.conflict(path.basename(selected));
            if (!live()) throw new Error('Cancelled');
            if (choice === 'saveAs') return;
            if (choice === 'reload') {
              const latest = await readMarkdown(target.resolved);
              if (!live()) throw new Error('Cancelled');
              return {
                kind: 'reloaded', content: latest.content, filePath: original.selected,
                binding: { ...binding, revision: latest.revision },
              };
            }
            if (choice !== 'overwrite') throw new Error('Cancelled');
          }
          if (selected === original.selected && content === disk.content) {
            return { kind: 'saved', filePath: selected, binding: { ...binding, revision: disk.revision } };
          }
        }

        const bytes = format === 'pdf' ? await ctx.renderPdf(content)
          : Buffer.from(format === 'txt' ? convertMarkdownToText(content) : content);
        const revision = await atomicWrite(target, bytes, live);
        if (format !== 'md') return { kind: 'exported', filePath: selected, format };

        if (binding) setActive(ctx.owner, binding.token, false);
        const savedBinding = issue(ctx.owner, selected, target.resolved, revision);
        // Never report a completed write as failed if a menu refresh fails.
        try {
          ctx.saved(selected, target.resolved);
        } catch {
          console.warn('Document saved. Could not refresh recent files.');
        }
        return { kind: 'saved', filePath: selected, binding: savedBinding };
      });
      if (result) return result;
    }
    throw new Error('Cancelled');
  }

  return { issue, transfer, setActive, save, clear: (owner: Owner) => windows.delete(owner) };
}
