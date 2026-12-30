import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBlocks, parseInline } from '../src/markdown.ts';

test('splits a reply into blocks', () => {
  const reply = '## Done\nI fixed **two** bugs:\n\n1. Login\n   on phones\n2. Logout\n- a\n  - b\n\n```ts\n# not a heading\n```\n\n| File | Lines |\n|---|---|\n| a.ts | 3 |\n\n---\nBye';
  assert.deepEqual(parseBlocks(reply), [
    { type: 'heading', text: 'Done' },
    { type: 'text', text: 'I fixed **two** bugs:' },
    { type: 'item', marker: '1.', depth: 0, text: 'Login on phones' },
    { type: 'item', marker: '2.', depth: 0, text: 'Logout' },
    { type: 'item', marker: '•', depth: 0, text: 'a' },
    { type: 'item', marker: '•', depth: 1, text: 'b' },
    { type: 'code', text: '# not a heading' },
    { type: 'table', head: ['File', 'Lines'], rows: [['a.ts', '3']] },
    { type: 'rule' },
    { type: 'text', text: 'Bye' },
  ]);
});

test('an unfinished code block and odd text lose nothing', () => {
  assert.deepEqual(parseBlocks('```\nabc'), [{ type: 'code', text: 'abc' }]);
  assert.deepEqual(parseBlocks('a | b\nnot a table'), [{ type: 'text', text: 'a | b\nnot a table' }]);
  assert.deepEqual(parseInline('2 * 3 * 4 and snake_case'), [{ type: 'text', text: '2 * 3 * 4 and snake_case' }]);
});

test('finds code, emphasis and links', () => {
  assert.deepEqual(parseInline('Run `npm test`, *then* see [docs](https://a.dev/x) or https://b.dev.'), [
    { type: 'text', text: 'Run ' }, { type: 'code', text: 'npm test' }, { type: 'text', text: ', ' },
    { type: 'italic', text: 'then' }, { type: 'text', text: ' see ' }, { type: 'link', text: 'docs', url: 'https://a.dev/x' },
    { type: 'text', text: ' or ' }, { type: 'link', text: 'https://b.dev', url: 'https://b.dev' }, { type: 'text', text: '.' },
  ]);
  assert.deepEqual(parseInline('[x](javascript:alert(1))'), [{ type: 'text', text: '[x](javascript:alert(1))' }]);
});
