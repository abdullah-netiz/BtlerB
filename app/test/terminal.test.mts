import assert from 'node:assert/strict';
import { test } from 'node:test';
import { terminalText } from '../src/terminal.ts';

test('keeps what a question is about and drops its answers', () => {
  const screen = '● Working\n\n\n\n\n\n Bash command\n git push\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, always\n   3. No\n\n esc to cancel';
  const menu = { question: 'Do you want to proceed?', options: [{ label: 'Yes' }, { label: 'Yes, always' }, { label: 'No' }], selected: 0 };
  assert.equal(terminalText({ screen, menu }), '● Working\n\n Bash command\n git push\n\n Do you want to proceed?');
  assert.equal(terminalText({ screen: 'a\n\nb  \n', menu: null }), 'a\n\nb');
  assert.equal(terminalText({ screen: null, menu: null }), null);
});
