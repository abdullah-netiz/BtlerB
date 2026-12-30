import type { Menu, MenuOption } from '@butler/shared';

const FOOTER = /\besc to cancel\b/;
const WRAPPED = 80; // Claude wraps text at the edge of a 100 column terminal

interface Line {
  indent: number;
  text: string;
}

/** Reads the question Claude Code is showing, such as an approval. Null when there is none. */
export function readMenu(screen: string): Menu | null {
  // The marker takes a column of its own, so without it all options line up.
  const raw = screen.trimEnd().split('\n').map((line) => line.trimEnd());
  if (!FOOTER.test(raw.at(-1) ?? '')) return null;
  const selected = raw.findLastIndex((line) => /^\s*❯ \S/.test(line));
  if (selected < 0) return null;
  const lines: Line[] = raw.slice(0, -1).map((line) => {
    const plain = line.replace('❯', ' ');
    return { indent: plain.search(/\S/), text: plain.trim() };
  });
  const column = lines[selected]!.indent;
  const numbered = /^\d+\. /.test(lines[selected]!.text);
  const isOption = ({ indent, text }: Line) => indent === column && (!numbered || /^\d+\. /.test(text));
  const belongs = (line: Line | undefined) => !!line && line.indent >= column;

  let start = selected;
  while (belongs(lines[start - 1])) start--;
  while (!isOption(lines[start]!)) start++;
  const options: MenuOption[] = [];
  let index = 0;
  let previous = '';
  for (const line of lines.slice(start)) {
    if (!belongs(line)) break;
    const last = options.at(-1);
    const boxes = last?.checked !== undefined;
    if (isOption(line) || (boxes && line.indent === column + 3)) {
      const [, box, label] = /^(?:\d+\. )?(?:\[(.)\] )?(.*)$/.exec(line.text)!;
      options.push({ label: label!, ...(box !== undefined && { checked: box !== ' ' }) });
      if (lines[selected] === line) index = options.length - 1;
    } else if (last) {
      if (!last.detail && previous.length >= WRAPPED) last.label += ` ${line.text}`;
      else last.detail = last.detail ? `${last.detail} ${line.text}` : line.text;
    }
    previous = raw[lines.indexOf(line)]!;
  }
  if (options.length < 2) return null;

  const above = lines.slice(Math.max(0, start - 8), start).filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
  const question = above.findLast(({ text }) => text.endsWith('?')) ?? above.at(-1);
  return { question: question?.text ?? 'It has a question', options, selected: index };
}
