# BtlerB

Start, watch and control the coding agents on your computer from your phone.

**Status:** early development. It works over the internet through Tailscale. Not ready for other people yet.

## How it fits together

```
Android app  <-- encrypted -->  Relay  <-- encrypted -->  Laptop service --> coding agents
  (app/)                       (relay/)                     (laptop/)
```

- **Agents** run in their own tmux terminals, so they keep going if Butler restarts, and you can open the same session at your desk. Claude Code reports its own state through hooks. Butler takes no screenshots.
- **The relay** only passes messages along. Both sides connect out to it, so no router ports need opening.
- **`shared/`** holds the protocol and the encryption that both ends use.

## Try it

You need Linux, Node 24+, tmux, [Claude Code](https://claude.com/claude-code), and [Expo Go](https://expo.dev/go) on an Android phone on the same Wi-Fi.

```bash
npm install
npm run relay                # terminal 1: prints this computer's ws:// address
npx butler daemon            # terminal 2
npm run app                  # terminal 3: scan its QR code with Expo Go
npx butler pair --relay ws://<address>:8787   # terminal 4: scan this one inside the Butler app
```

Stop the computer from suspending while you are away, or the phone cannot reach it. A locked screen is fine.

From the terminal you can do the same things:

```bash
npx butler start --dir ~/my-project "finish the login page"
npx butler list              # working, needs_input, idle, exited or stopped
npx butler send <id> "now add tests"
npx butler attach <id>       # open the agent's terminal
npx butler help
```

## Websites

Agents get their own browser, using Google Chrome or Chromium. It is hidden, so it also works while the screen is locked, and it is separate from your everyday browser. To let agents use a site you have an account on, sign in once:

```bash
npx butler browser https://github.com   # sign in, then close the window
```

Agents can then act as you on that site, so only sign in where you are comfortable with that. One task can use the browser at a time.

## Start by itself, and work from anywhere

With [Tailscale](https://tailscale.com/download) installed and signed in, this runs Butler and a relay in the background, now and at every login (it needs systemd), at a permanent public address:

```bash
sudo tailscale set --operator=$USER   # once
npx butler autostart --tailscale      # the first time, it may print a link to turn on Funnel
npx butler pair                       # the code contains the address
```

Phones do not need Tailscale. Turn off key expiry for the computer on Tailscale's Machines page, or the address stops working after some months.

Stop `butler daemon` and `npm run relay` in other terminals first. Restarting Butler leaves running agents alone. `npx butler autostart off` undoes it, and `journalctl --user -u butler` shows the log.

Other ways:

- `npx butler autostart --cloudflare` needs only [cloudflared](https://github.com/cloudflare/cloudflared/releases) and no account, but **the address changes when the tunnel restarts**, and phones must then be paired again at the computer.
- Run the relay (`npm run relay`, port set by `PORT`) on a server behind HTTPS, use `npx butler autostart`, and pair with `--relay wss://your-server`. `GET /health` answers `ok`.

A laptop sleeps when its lid closes. To keep it awake while plugged in, set `HandleLidSwitchExternalPower=ignore` in `/etc/systemd/logind.conf.d/butler.conf`.

Use `wss://` on the internet: messages are encrypted either way, but plain `ws://` shows others which computer you are talking to.

## Installable app

```bash
cd app && npx eas-cli build --platform android --profile apk
```

This uploads the code to [Expo](https://expo.dev), which builds an APK. Unlike Expo Go, the installed app only connects to `wss://` relays.

## Security

- **A paired phone can run anything on your computer as you.** Remove a lost one with `npx butler phones` and `npx butler unpair <id>`.
- A pairing code works once, for 10 minutes. It is swapped for a key that only that phone and the computer hold.
- Every connection makes new keys (X25519, HKDF, XChaCha20-Poly1305). The relay cannot read, change, repeat or reorder messages. It can see when you connect, from where, and how much you send.
- Task history and phone keys stay on the computer, in files only your user account can open. The phone keeps its key in Android's encrypted storage.
- The protocol is our own combination of standard parts and has not been audited.

## Development

```bash
npm run typecheck
npm test
```

To support another agent, implement `Agent` (`laptop/src/agents/agent.ts`) and add it to `laptop/src/agents/index.ts`.
