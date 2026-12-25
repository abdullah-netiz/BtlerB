# BtlerB

Start, watch and control the coding agents on your computer from your phone.

**Status:** early development. The laptop service works from the terminal. The encrypted relay and the Android app come next.

## How it fits together

```
Android app  <-- encrypted -->  Relay  <-- encrypted -->  Laptop service --> coding agents
 (planned)                    (planned)                     (laptop/)
```

- Each agent runs in its own tmux terminal, so it keeps going if Butler restarts, and you can open the same session at your desk.
- Claude Code reports its own state through hooks. Butler takes no screenshots.
- Task history stays on your computer. The API is a private socket that only your user account can open.

## Laptop service

Needs Linux, Node 24+, tmux and [Claude Code](https://claude.com/claude-code).

```bash
cd laptop
npm link                     # adds the `butler` command
butler daemon                # leave this running
```

In another terminal:

```bash
butler start --dir ~/my-project "finish the login page"
butler list                  # working, needs_input, idle, exited or stopped
butler show <id>             # see its screen
butler send <id> "now add tests"
butler key <id> Enter        # answer an approval
butler stop <id>
```

`butler start --agent command "npm test"` runs any shell command the same way.

## Development

```bash
npm install
npm run typecheck
npm test
```

To support another agent, implement `Agent` (`laptop/src/agents/agent.ts`) and add it to `laptop/src/agents/index.ts`.
