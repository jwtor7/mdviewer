/** Keep dropped filenames inside a single Markdown image token. */
export function markdownImage(alt: string, relativePath: string): string {
  const safeAlt = alt.replace(/[\r\n]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
  const safePath = relativePath
    .split('/')
    .map(part => encodeURIComponent(part).replace(/[!'()*]/g, char =>
      `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/');
  return `![${safeAlt}](${safePath})`;
}
