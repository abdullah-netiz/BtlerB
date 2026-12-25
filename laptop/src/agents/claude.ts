import type { Agent } from './agent.ts';

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

export const claude: Agent = {
  name: 'claude',
  initialState: 'starting',

  command(prompt, hookCommand) {
    const hook = [{ hooks: [{ type: 'command', command: hookCommand, timeout: 5 }] }];
    const events = ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Notification', 'Stop'];
    // Added on top of the user's own settings for this session only.
    const settings = { hooks: Object.fromEntries(events.map((event) => [event, hook])) };
    return ['claude', '--settings', JSON.stringify(settings), ...(prompt ? ['--', prompt] : [])];
  },

  onEvent(event, prompt) {
    switch (event.hook_event_name) {
      case 'SessionStart':
        // Also fires after compaction, in the middle of a turn.
        if (event.source !== 'startup') return null;
        // With a prompt it starts by itself, so idle would look like it had finished.
        return prompt ? { state: 'working', detail: prompt } : { state: 'idle', detail: 'Ready' };
      case 'UserPromptSubmit':
        return { state: 'working', detail: text(event.prompt) };
      case 'PostToolUse':
        return { state: 'working', detail: `Used ${text(event.tool_name) ?? 'a tool'}` };
      case 'Notification':
        // An idle reminder is not a question; Stop has already reported that.
        return event.notification_type === 'permission_prompt' ||
          event.notification_type === 'elicitation_dialog'
          ? { state: 'needs_input', detail: text(event.message) }
          : null;
      case 'Stop':
        return { state: 'idle', detail: text(event.last_assistant_message) ?? 'Finished' };
      default:
        return null;
    }
  },
};
