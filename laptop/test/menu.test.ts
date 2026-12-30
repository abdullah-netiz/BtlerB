import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readMenu } from '../src/agents/menu.ts';
import { Manager } from '../src/manager.ts';
import { Store } from '../src/store.ts';
import { Tmux } from '../src/tmux.ts';

// Copied from Claude Code 2.1.358.
const RULE = '\u2500'.repeat(100);
const TRUST = `${RULE}
 Trust this folder?

 /home/me/shop

 Files here can run code without asking. Learn more

 \u276f No, exit
   Yes, I trust this folder

 enter to confirm \u00b7 esc to cancel`;
const EDIT = `${RULE}
 Create file
 menu.txt

  1 sourdough

 Do you want to create menu.txt?
 \u276f 1. Yes                                        
   2. Yes, and switch to accept edits (auto-approve file edits and common file commands) for this 
      session (shift+tab)                                                                           
   3. No

 tab to amend \u00b7 ctrl+x r to report unwanted prompt \u00b7 esc to cancel
`;
const ASK = `${RULE}
  Ask  Color theme   Pages   Submit

  Which color theme should the site use?
    1. Warm Crust
       Cream background, golden browns.
  \u276f 2. Berry Macaron
       Soft pink and white.
    3. Type something else

  \u2191/\u2193 to navigate \u00b7 enter to select \u00b7 esc to cancel`;
const MANY = `  Which pages should the site include?
  \u276f 1. [\u2714] Menu
           Breads, cakes and pastries.
    2. [ ] About
           The story.
    3. [ ] Type something else
       Next

  \u2191/\u2193 to navigate \u00b7 space to toggle \u00b7 esc to cancel`;

test('reads every kind of question', () => {
  assert.deepEqual(readMenu(TRUST), {
    question: 'Trust this folder?', selected: 0,
    options: [{ label: 'No, exit' }, { label: 'Yes, I trust this folder' }],
  });
  assert.deepEqual(readMenu(EDIT), {
    question: 'Do you want to create menu.txt?', selected: 0,
    options: [
      { label: 'Yes' },
      { label: 'Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)' },
      { label: 'No' },
    ],
  });
  assert.deepEqual(readMenu(ASK), {
    question: 'Which color theme should the site use?', selected: 1,
    options: [
      { label: 'Warm Crust', detail: 'Cream background, golden browns.' },
      { label: 'Berry Macaron', detail: 'Soft pink and white.' },
      { label: 'Type something else' },
    ],
  });
  assert.deepEqual(readMenu(MANY)?.options, [
    { label: 'Menu', detail: 'Breads, cakes and pastries.', checked: true },
    { label: 'About', detail: 'The story.', checked: false },
    { label: 'Type something else', checked: false },
    { label: 'Next' },
  ]);
});

test('sees no question in ordinary output', () => {
  assert.equal(readMenu(''), null);
  assert.equal(readMenu('\u276f 1. Yes\n  2. No\n\n  auto mode on (shift+tab to cycle)'), null);
  assert.equal(readMenu('press esc to cancel'), null);
});

test('an answer picks the right option, or nothing when the question is gone', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'butler-'));
  // A menu that starts on "No" and only reacts to arrows and Enter, like the trust question.
  const program = join(home, 'claude');
  writeFileSync(program, `#!/usr/bin/env bash
at=0; options=("No, exit" "Yes, I trust this folder" "Maybe")
while :; do
  clear; echo " Trust this folder?"; echo
  for i in 0 1 2; do [ $i = $at ] && echo " \u276f \${options[$i]}" || echo "   \${options[$i]}"; done
  echo; echo " enter to confirm \u00b7 esc to cancel"
  IFS= read -rsn1 key
  if [ "$key" = $'\\e' ]; then read -rsn2 key; [ "$key" = "[A" ] && ((at--)); [ "$key" = "[B" ] && ((at++)); else break; fi
done
clear; echo "chose \${options[$at]}"; sleep 30
`, { mode: 0o755 });
  const tmux = new Tmux(join(home, 'tmux.sock'));
  const store = new Store(':memory:');
  const path = process.env.PATH;
  process.env.PATH = `${home}:${path}`;
  t.after(() => {
    process.env.PATH = path;
    spawnSync('tmux', ['-S', tmux.socket, 'kill-server']);
    store.close();
    rmSync(home, { recursive: true, force: true });
  });
  const manager = new Manager(store, tmux, () => ({ hookCommand: 'true' }));
  const { id } = await manager.start({ agent: 'claude', prompt: 'hi', cwd: home });
  const until = async (check: () => boolean | Promise<boolean>) => {
    for (let i = 0; !(await check()); i++) {
      assert.ok(i < 100, 'timed out');
      await new Promise((resolve) => setTimeout(resolve, 50));
      await manager.poll();
    }
  };
  await until(() => manager.get(id).state === 'needs_input');
  assert.equal(manager.get(id).detail, 'Trust this folder?');
  manager.handleEvent(id, { hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission' });
  assert.equal(manager.get(id).detail, 'Trust this folder?');
  await assert.rejects(manager.choose(id, 'Something else'), /question is gone/);
  await manager.choose(id, 'Yes, I trust this folder');
  await until(async () => (await manager.screen(id)).includes('chose Yes, I trust this folder'));
  await until(() => manager.get(id).state === 'working');
  await assert.rejects(manager.choose(id, 'Yes, I trust this folder'), /question is gone/);
});
