export type Block =
  | { type: 'heading' | 'text' | 'code'; text: string }
  | { type: 'item'; marker: string; depth: number; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'rule' };

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

/** Splits the kind of Markdown that agents write into blocks. Anything unusual stays plain text. */
export function parseBlocks(source: string): Block[] {
  const lines = source.replaceAll('\r', '').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'text', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = /^\s*(```+|~~~+)/.exec(line);
    if (fence) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i]!.trim().startsWith(fence[1]!)) code.push(lines[i]!);
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', text: heading[1]! });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ type: 'rule' });
      continue;
    }
    if (line.includes('|') && /^[\s|:-]*-[\s|:-]*$/.test(lines[i + 1] ?? '') && lines[i + 1]!.includes('|')) {
      flush();
      const rows: string[][] = [];
      const head = cells(line);
      i++;
      while (lines[i + 1]?.includes('|')) rows.push(cells(lines[++i]!));
      blocks.push({ type: 'table', head, rows });
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const marker = /\d/.test(item[2]!) ? item[2]!.replace(')', '.') : '•';
      blocks.push({ type: 'item', marker, depth: Math.min(3, Math.floor(item[1]!.length / 2)), text: item[3]! });
      continue;
    }
    const last = blocks.at(-1);
    // An indented line right after a list item belongs to it.
    if (!paragraph.length && last?.type === 'item' && /^\s+\S/.test(line) && lines[i - 1]?.trim()) last.text += ` ${line.trim()}`;
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

export type Inline = { type: 'text' | 'code' | 'bold' | 'italic'; text: string } | { type: 'link'; text: string; url: string };

const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])|(https?:\/\/[^\s<>)`]*[^\s<>)`.,;:!?])/g;

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > end) parts.push({ type: 'text', text: text.slice(end, match.index) });
    const [whole, code, bold, label, url, italic, bare] = match;
    if (code !== undefined) parts.push({ type: 'code', text: code });
    else if (bold !== undefined) parts.push({ type: 'bold', text: bold.replaceAll('`', '') });
    else if (label !== undefined) parts.push({ type: 'link', text: label.replaceAll('`', ''), url: url! });
    else if (italic !== undefined) parts.push({ type: 'italic', text: italic });
    else parts.push({ type: 'link', text: bare!, url: bare! });
    end = match.index + whole.length;
  }
  if (end < text.length) parts.push({ type: 'text', text: text.slice(end) });
  return parts;
}
