import React, { memo, useEffect, useRef, useMemo, useCallback } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import PreviewImage from './PreviewImage';
import remarkGfm from 'remark-gfm';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeHighlight from 'rehype-highlight';
import type { Components } from 'react-markdown';
import { ThemeMode, IMAGE_CONFIG } from '../constants/index.js';
import CodeBlock from './CodeBlock';
import MermaidDiagram from './MermaidDiagram';
import { toggleTaskCheckbox } from '../utils/textEditing';
import { useInlineEditing } from '../hooks/useInlineEditing';
import { markEditable, prepareEmptyTask, type EditRegion, type PreviewNode as HastNode } from '../utils/inlineMarkdown';
import { createRehypeSpeakingHighlight } from '../utils/rehypeSpeakingHighlight';
import { createMatcher, MAX_SEARCH_HIGHLIGHTS } from '../utils/search';
import { markdownImage } from '../utils/markdownImage';

export interface MarkdownPreviewProps {
  content: string;
  theme?: ThemeMode;
  searchTerm?: string;
  caseSensitive?: boolean;
  currentMatchIndex?: number;
  onMatchCount?: (count: number) => void;
  filePath?: string;
  onContentChange?: (content: string, separate?: boolean) => void;
  speakingOffsetStart?: number | null;
  speakingOffsetEnd?: number | null;
  /**
   * Reports the source offset of the block the user last clicked, so
   * "Read from cursor" can anchor narration in Rendered view. Observation
   * only — never interferes with editing, checkboxes, or links.
   */
  onBlockAnchor?: (offset: number) => void;
}

type HighlightOptions = {
  searchTerm: string;
  caseSensitive: boolean;
  currentMatchIndex: number;
};

const MAX_PREVIEW_IMAGES = 20;
const MAX_INLINE_IMAGE_LENGTH = 1024 * 1024;
const MAX_CACHED_IMAGES = 10;

const sourceBlocks = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'blockquote']);

const preparePreview = (source: string, editable: boolean) => () => (tree: HastNode): void => {
  let imageCount = 0;
  const visit = (node: HastNode): void => {
    // Reading anchors and narration highlights are independent of editability.
    if (node.position && node.tagName && sourceBlocks.has(node.tagName)) {
      node.properties ??= {};
      node.properties['data-source-start'] = node.position.start.offset;
      node.properties['data-source-end'] = node.position.end.offset;
    }
    if (node.type === 'element' && node.tagName === 'img') {
      imageCount++;
      const src = node.properties?.src;
      if (imageCount > MAX_PREVIEW_IMAGES ||
          (typeof src === 'string' && src.startsWith('data:') && src.length > MAX_INLINE_IMAGE_LENGTH)) {
        node.type = 'text';
        node.value = '[Image omitted: preview limit]';
        delete node.tagName;
        delete node.properties;
        delete node.children;
      }
    }
    if (node.tagName === 'li') prepareEmptyTask(node, source);
    node.children?.forEach(visit);
    if (editable) markEditable(node, source);
  };
  if (editable && !source.trim()) {
    const point = { offset: source.length };
    const position = { start: point, end: point };
    tree.children = [{
      tagName: 'p', properties: {}, type: 'element', position,
      children: [{ type: 'text', value: '', position }],
    }];
  }
  visit(tree);
};

const createRehypeSearchHighlight = ({ searchTerm, caseSensitive, currentMatchIndex }: HighlightOptions) => {
  // Return an attacher (what unified expects as a plugin)
  return () => {
    if (!searchTerm) return undefined;

    const find = createMatcher(searchTerm, caseSensitive);

    // Return the transformer
    return (tree: HastNode): void => {
      let globalIndex = 0;

      const processNodes = (nodes: HastNode[], inCode: boolean): void => {
        for (let i = 0; i < nodes.length; i++) {
          // eslint-disable-next-line security/detect-object-injection -- Numeric index bounded by this AST array; splice adjusts it below.
          const node = nodes[i];

          if (node.type === 'element') {
            const tagName = node.tagName ? node.tagName.toLowerCase() : '';
            const nextInCode = inCode || tagName === 'code' || tagName === 'pre';
            if (node.children && node.children.length > 0) {
              processNodes(node.children, nextInCode);
            }
            continue;
          }

          if (node.type !== 'text' || inCode || typeof node.value !== 'string') {
            continue;
          }

          const rawText = node.value;
          const matches = find(rawText, MAX_SEARCH_HIGHLIGHTS - globalIndex);
          if (!matches.length) continue;

          const parts: HastNode[] = [];
          let lastIndex = 0;

          for (const index of matches) {
            if (index > lastIndex) {
              parts.push({ type: 'text', value: rawText.slice(lastIndex, index) });
            }

            const matchText = rawText.slice(index, index + searchTerm.length);
            const isCurrent = globalIndex === currentMatchIndex;

            parts.push({
              type: 'element',
              tagName: 'mark',
              properties: {
                className: isCurrent ? 'search-highlight-current' : 'search-highlight'
              },
              children: [{ type: 'text', value: matchText }],
            });

            globalIndex++;
            lastIndex = index + searchTerm.length;
          }

          if (lastIndex < rawText.length) {
            parts.push({ type: 'text', value: rawText.slice(lastIndex) });
          }

          nodes.splice(i, 1, ...parts);
          i += parts.length - 1;
        }
      };

      if (tree.children) {
        processNodes(tree.children, false);
      }
    };
  };
};

const MarkdownPreview = memo(({ content, theme: _theme = 'dark', searchTerm = '', caseSensitive = false, currentMatchIndex = 0, onMatchCount, filePath, onContentChange, speakingOffsetStart = null, speakingOffsetEnd = null, onBlockAnchor }: MarkdownPreviewProps) => {
  const previewRef = useRef<HTMLDivElement>(null);

  // Image cache to avoid reloading the same images
  const imageCache = useRef<Map<string, string>>(new Map());

  // Clear cache when filePath changes
  useEffect(() => {
    imageCache.current.clear();
  }, [filePath]);

  const { source, editorProps, current, revision } = useInlineEditing(content, onContentChange);
  const editable = !!onContentChange;
  const prepare = useMemo(() => preparePreview(source, editable), [editable, source]);

  // Handler for toggling GFM task-list checkboxes in the rendered view
  const handleCheckboxToggle = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    // A checkbox click doesn't always take focus on macOS. Finish the text
    // edit so offsets below a resized task refer to the current document.
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.hasAttribute('data-edit-start')) field.blur();
    if (!e.currentTarget.isConnected) return;
    const { content: latest, change } = current.current;
    if (!change) return;
    const li = e.currentTarget.closest('li[data-source-start]') as HTMLElement | null;
    if (!li) return;
    const start = parseInt(li.dataset.sourceStart ?? '', 10);
    const end = parseInt(li.dataset.sourceEnd ?? '', 10);
    if (Number.isNaN(start) || Number.isNaN(end)) return;
    const updated = toggleTaskCheckbox(latest, start, end);
    if (updated !== null) change(updated, true);
  }, [current]);

  // Handler for pasting images
  const handlePaste = useCallback(async (e: React.ClipboardEvent<HTMLElement>) => {
    if (!onContentChange) return;

    if (!filePath) {
      // Check if there are files to be pasted
      if (e.clipboardData.files.length > 0) {
        alert('Please save the document before pasting images.');
      }
      return;
    }

    const files = Array.from(e.clipboardData.files);
    let imageFiles: File[] = [];

    try {
      imageFiles = files.filter(file => {
        // Check MIME type first (most reliable for clipboard)
        if (file.type.startsWith('image/')) {
          return true;
        }

        // Fallback to extension check
        const ext = file.name.includes('.')
          ? file.name.substring(file.name.lastIndexOf('.')).toLowerCase()
          : '';

        // Only allow defined image types
        return (IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext);
      });
    } catch (err) {
      console.error('[MarkdownPreview] Error filtering images:', err);
    }

    // If no images, let default paste happen (text)
    if (imageFiles.length === 0) {
      return;
    }

    // Prevent default to stop browser from inserting <img src="blob:..."> which we can't save easily
    e.preventDefault();

    const block = (e.target as HTMLElement).closest<HTMLElement>('[data-source-end]');
    const end = Number(block?.dataset.sourceEnd ?? content.length);
    const insertAt = block ? end + content.length - source.length : content.length;

    let addedMarkdown = '';

    for (const imageFile of imageFiles) {
      if (imageFile.size > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) {
        alert(`Image too large. The maximum is ${IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE / (1024 * 1024)} MB.`);
        continue;
      }
      try {
        let sourcePath: string | null = null;
        if (window.electronAPI?.getPathForFile) {
          sourcePath = window.electronAPI.getPathForFile(imageFile);
        }

        let relativePath: string | undefined;

        if (sourcePath && window.electronAPI?.copyImageToDocument) {
          const result = await window.electronAPI.copyImageToDocument(sourcePath, filePath);
          if (result.success) {
            relativePath = result.data.relativePath;
          } else {
            throw new Error(result.error || 'Failed to copy image');
          }
        } else if (window.electronAPI?.saveImageFromData) {
          // Fallback: Read file as data URI and save
          const reader = new FileReader();
          const dataUri = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(imageFile);
          });

          const result = await window.electronAPI.saveImageFromData(dataUri, filePath);
          if (result.success) {
            relativePath = result.data.relativePath;
          } else {
            throw new Error(result.error || 'Failed to save image');
          }
        }

        if (relativePath) {
          // Use encoded path for spaces
          addedMarkdown += markdownImage(imageFile.name, relativePath);
        }
      } catch (err) {
        console.error('Failed to handle pasted image', err);
      }
    }

    if (addedMarkdown && current.current.content === content && previewRef.current) {
      onContentChange(content.slice(0, insertAt) + '\n' + addedMarkdown + content.slice(insertAt), true);
    }
  }, [onContentChange, content, source, filePath, current]);

  // Helper to extract text content from React children (for copy button)
  const extractTextContent = useCallback((children: React.ReactNode): string => {
    if (typeof children === 'string') return children;
    if (typeof children === 'number') return String(children);
    if (Array.isArray(children)) return children.map(extractTextContent).join('');
    if (React.isValidElement(children)) {
      const props = children.props as { children?: React.ReactNode };
      if (props.children) {
        return extractTextContent(props.children);
      }
    }
    return '';
  }, []);

  // Create components with search highlighting
  const components: Components = useMemo(() => {
    function InlineField({ region, children }: React.PropsWithChildren<{ region: EditRegion }>) {
      const Tag = region.code ? 'pre' : 'span';
      const [version, redraw] = React.useReducer(n => n + 1, 0);
      // Give an existing final newline its own caret line, just like paste.
      // This also keeps it distinct from the editor's temporary newline.
      const endsInBreak = region.runs[region.runs.length - 1]?.text.endsWith('\n');
      return <Tag key={version} {...editorProps(region, redraw)}>{children}{endsInBreak && <br />}</Tag>;
    }

    return {
      span({ node, children, ...props }) {
        const region = (node as HastNode | undefined)?.edit;
        if (!region) return <span {...props}>{children}</span>;
        return <InlineField key={region.runs.map(run => run.text).join('')} region={region}>{children}</InlineField>;
      },
      // Use pre component to wrap code blocks with copy button
      pre(props) {
        const { children, node, ...rest } = props;
        const region = (node as HastNode | undefined)?.edit;
        // Extract raw text from the code element for copying
        const rawText = region?.runs[0].text ?? extractTextContent(children).replace(/\n$/, '');

        // Check if child code element has language-mermaid class
        const childArray = React.Children.toArray(children);
        const isMermaid = childArray.some(
          (child) => React.isValidElement(child) &&
            (child.props as Record<string, string>)?.className?.includes('language-mermaid')
        );

        if (isMermaid) {
          return <MermaidDiagram chart={rawText} theme={_theme} />;
        }

        return (
          <CodeBlock raw={rawText}>
            {region ? <InlineField key={rawText} region={region}>{children}</InlineField> : <pre {...rest}>{children}</pre>}
          </CodeBlock>
        );
      },
      // Custom img component to handle relative paths
      img(props) {
        const { src, alt, title } = props;
        const [dataUri, setDataUri] = React.useState<string | null>(null);
        const [loading, setLoading] = React.useState(false);
        const [error, setError] = React.useState(false);
        const [errorCode, setErrorCode] = React.useState<string | undefined>(undefined);

        React.useEffect(() => {
          if (!src || !filePath) {
            return;
          }

          // Skip if it's already a data URI or absolute URL
          if (src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
            return;
          }

          // Decode URL to get actual filename (e.g. "my%20image.png" -> "my image.png")
          let decodedSrc: string;
          try {
            decodedSrc = decodeURIComponent(src);
          } catch {
            setError(true);
            return;
          }

          // Check cache first (using the decoded source or original? usually original source string is the key)
          const cached = imageCache.current.get(src);
          if (cached) {
            setDataUri(cached);
            return;
          }

          // Load image via IPC
          setLoading(true);
          setError(false);
          setErrorCode(undefined);

          // Use decoded path for file system access
          window.electronAPI?.readImageFile(decodedSrc, filePath)
            .then((result) => {
              if (result.success) {
                if (imageCache.current.size >= MAX_CACHED_IMAGES) {
                  const oldest = imageCache.current.keys().next().value;
                  if (oldest) imageCache.current.delete(oldest);
                }
                imageCache.current.set(src, result.data.dataUri);
                setDataUri(result.data.dataUri);
              } else {
                console.error('Failed to load image:', result.error, 'code:', result.errorCode);
                setError(true);
                setErrorCode(result.errorCode);
              }
            })
            .catch((err) => {
              console.error('Failed to load image:', err);
              setError(true);
              setErrorCode(undefined);
            })
            .finally(() => {
              setLoading(false);
            });
        }, [src, filePath]);

        if (loading) {
          return <span style={{ color: '#888', fontStyle: 'italic' }}>Loading image...</span>;
        }

        if (error) {
          const filename = alt || src || 'Unknown image';
          const isPermissionError = errorCode === 'EACCES' || errorCode === 'EPERM';

          if (isPermissionError) {
            const openSettings = (): void => {
              window.electronAPI?.openExternalUrl(
                'x-apple.systempreferences:com.apple.preference.security?Privacy_Files'
              ).then((result) => {
                if (!result.success) {
                  console.error('Failed to open System Settings:', result.error);
                }
              }).catch((err) => {
                console.error('Failed to open System Settings:', err);
              });
            };

            return (
              <span style={{ color: '#f00' }} title={src || 'Unknown image'}>
                ⚠ Permission denied: {filename}. Open{' '}
                <button
                  type="button"
                  onClick={openSettings}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#f00',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    padding: 0,
                    font: 'inherit',
                  }}
                >
                  System Settings → Privacy &amp; Security → Files &amp; Folders
                </button>{' '}
                and grant mdviewer access to this folder.
              </span>
            );
          }

          return <span style={{ color: '#f00' }} title={src || 'Unknown image'}>⚠ Image not found: {filename}</span>;
        }

        if (filePath && src && !dataUri && !/^(?:data:|https?:)/i.test(src)) return null;
        const source = dataUri || src;
        if (!editable && source) {
          return <PreviewImage key={source} src={source} alt={alt} title={title} />;
        }
        return <img src={source} alt={alt} title={title} />;
      },
      a(props) {
        const { href, children } = props;

        const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
          e.preventDefault();
          if (e.currentTarget.isContentEditable && !e.metaKey && !e.ctrlKey) return;
          if (window.getSelection()?.type === 'Range') return;
          if (href && window.electronAPI?.openExternalUrl) {
            window.electronAPI.openExternalUrl(href).then((result) => {
              if (!result.success) {
                console.error('Failed to open external URL:', result.error);
              }
            }).catch((err) => {
              console.error('Failed to open external URL:', err);
            });
          }
        };

        return (
          <a
            href={href}
            onClick={handleClick}
            title={href ? `Open link: ${href}` : undefined}
            className="markdown-link"
          >
            {children}
          </a>
        );
      },
      // GFM task-list checkboxes: render interactive when editing is enabled
      input({ type, checked }) {
        return <input type={type} checked={checked} disabled={!editable} onChange={editable ? handleCheckboxToggle : undefined} />;
      },
    };
  }, [extractTextContent, filePath, editable, editorProps, handleCheckboxToggle, _theme]);

  React.useLayoutEffect(() => {
    onMatchCount?.(previewRef.current?.querySelectorAll('mark.search-highlight, mark.search-highlight-current').length ?? 0);
  }, [source, searchTerm, caseSensitive, onMatchCount]);

  // Scroll to current match after render
  useEffect(() => {
    if (!previewRef.current || !searchTerm) return;

    const currentMark = previewRef.current.querySelector('mark.search-highlight-current');
    if (currentMark) {
      currentMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchTerm, currentMatchIndex, caseSensitive, source]);

  // Allow safe protocols for images while still permitting relative paths
  const customSchema = useMemo(() => ({
    ...defaultSchema,
    protocols: {
      ...defaultSchema.protocols,
      src: ['http', 'https', 'data']
    }
  }), []);

  const rehypeSearchHighlight = useMemo(() => (
    createRehypeSearchHighlight({ searchTerm, caseSensitive, currentMatchIndex })
  ), [searchTerm, caseSensitive, currentMatchIndex]);

  const rehypeSpeakingHighlight = useMemo(() => (
    createRehypeSpeakingHighlight({ start: speakingOffsetStart, end: speakingOffsetEnd })
  ), [speakingOffsetStart, speakingOffsetEnd]);

  useEffect(() => {
    if (speakingOffsetStart == null || speakingOffsetEnd == null) return;
    const root = previewRef.current;
    if (!root) return;
    const id = window.requestAnimationFrame(() => {
      const target = root.querySelector('.tts-speaking');
      if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
        (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [speakingOffsetStart, speakingOffsetEnd]);

  // Delegated click listener: report the source offset of the nearest
  // enclosing block carrying data-source-start (paragraphs, headings, lists,
  // quotes, tables).
  const handleAnchorClick = useCallback((e: React.MouseEvent<HTMLDivElement>): void => {
    if (!onBlockAnchor) return;
    const target = e.target as HTMLElement;
    const block = target.closest('[data-source-start]') as HTMLElement | null;
    if (!block) return;
    const start = parseInt(block.dataset.sourceStart ?? '', 10);
    if (Number.isFinite(start)) onBlockAnchor(start);
  }, [onBlockAnchor]);

  const markdown = useMemo(() => (
    <ReactMarkdown
      key={revision}
      urlTransform={(url, key, node) =>
        key === 'src' && node.tagName === 'img' && /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)
          ? url : defaultUrlTransform(url)}
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[[rehypeSanitize, customSchema], prepare, rehypeHighlight, rehypeSearchHighlight, rehypeSpeakingHighlight]}
      components={components}
    >
      {source}
    </ReactMarkdown>
  ), [revision, source, customSchema, prepare, rehypeSearchHighlight, rehypeSpeakingHighlight, components]);

  return (
    <div
      ref={previewRef}
      className="markdown-preview"
      data-source-pending={source !== content ? true : undefined}
      role="document"
      aria-label={editable ? 'Editable markdown preview' : 'Rendered markdown preview'}
      onPaste={editable ? handlePaste : undefined}
      onCopy={(event) => {
        const selection = window.getSelection();
        const layer = selection?.anchorNode?.parentElement?.closest('.image-text');
        if (selection && layer?.contains(selection.focusNode)) {
          event.preventDefault();
          event.clipboardData.setData('text/plain', selection.toString());
        }
      }}
      onClick={handleAnchorClick}
    >
      {markdown}
    </div>
  );
});

MarkdownPreview.displayName = 'MarkdownPreview';

export default MarkdownPreview;
