import type { Screen } from '@butler/shared';

/**
 * What to show of a terminal. Programs that draw a whole screen leave big gaps, which are closed.
 * A question's answers are cut off, because they are shown as buttons. What it is about stays.
 */
export function terminalText({ screen, menu }: Screen): string | null {
  if (screen === null) return null;
  let lines = screen.split('\n').map((line) => line.trimEnd());
  if (menu) {
    const asked = lines.findLastIndex((line) => line.trim() === menu.question);
    const first = menu.options[0]!.label.slice(0, 40); // the rest may be on the next line
    const at = lines.findIndex((line, i) => i > asked && line.includes(first));
    if (asked >= 0 && at > 0) lines = lines.slice(0, at);
  }
  return lines.join('\n').trimEnd().replace(/\n{4,}/g, '\n\n').replace(/^\n+/, '');
}
