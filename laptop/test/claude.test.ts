import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claude } from '../src/agents/claude.ts';

test('a prompt that looks like an option stays a prompt', () => {
  assert.deepEqual(claude.command('--help', { hookCommand: 'hook' }).slice(-2), ['--', '--help']);
});

test('gets browser tools only when there is a browser', () => {
  const browser = { command: 'node', args: ['cli.js'], output: '/pages' };
  const command = claude.command('hi', { hookCommand: 'hook', browser });
  assert.deepEqual(JSON.parse(command[command.indexOf('--mcp-config') + 1]!).mcpServers.browser, { command: 'node', args: ['cli.js'] });
  assert.deepEqual(JSON.parse(command[command.indexOf('--settings') + 1]!).permissions, { allow: ['Read(//pages/**)'] });
  assert.deepEqual(command.slice(-2), ['--', 'hi']);
  assert.ok(!claude.command('hi', { hookCommand: 'hook' }).includes('--mcp-config'));
});

test('events map to the right state', () => {
  const state = (event: Record<string, unknown>) => claude.onEvent!(event, '')?.state;
  assert.equal(state({ hook_event_name: 'SessionStart', source: 'startup' }), 'idle');
  assert.equal(state({ hook_event_name: 'SessionStart', source: 'compact' }), undefined);
  assert.equal(claude.onEvent!({ hook_event_name: 'SessionStart', source: 'startup' }, 'hi')?.state, 'working');
  assert.equal(state({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }), 'working');
  assert.equal(state({ hook_event_name: 'Notification', notification_type: 'permission_prompt' }), 'needs_input');
  assert.equal(state({ hook_event_name: 'Notification', notification_type: 'idle_prompt' }), undefined);
  assert.equal(state({ hook_event_name: 'Stop' }), 'idle');
});
