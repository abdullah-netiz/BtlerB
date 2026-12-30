# Working on Butler

## Parts

| Folder | What it is |
|---|---|
| `shared/` | The protocol and the encryption that both ends use |
| `relay/` | Passes encrypted messages along. Stores and logs nothing |
| `laptop/` | The service on the computer, and the `butler` command |
| `app/` | The Android app (Expo, React Native) |

- **Agents** run in their own tmux terminals. They keep going when Butler restarts, and you can open the same session at your desk with `butler attach <id>`.
- **No screenshots.** Claude Code reports what it does through hooks. Its questions are read from the terminal text and shown as buttons (`laptop/src/agents/menu.ts`).
- **Both sides connect out** to the relay, so no router ports need opening.

## Run it from the source

You need Node 24 and tmux.

```bash
git clone https://github.com/abdullah-netiz/BtlerB && cd BtlerB
npm install
npm run typecheck && npm test
```

To try it without touching an installed Butler, give it its own folder:

```bash
export BUTLER_HOME=$(mktemp -d)
npm run relay                                   # terminal 1, prints this computer's address
npx butler daemon                               # terminal 2, with the same BUTLER_HOME
npx butler pair --relay ws://<address>:8787     # terminal 3, with the same BUTLER_HOME
npm run app                                     # terminal 4, scan it with Expo Go on the same Wi-Fi
```

## Build the Android app

```bash
cd app && npx eas-cli build --platform android --profile apk
```

This uploads the code to [Expo](https://expo.dev) and needs a free account. Your own build needs your own `owner`, `projectId` and `package` in `app/app.json`. An installed app only connects to `wss://` relays.

## Other ways to be reachable

`butler setup` uses Tailscale. Instead you can use:

- **Cloudflare, without an account:** install [cloudflared](https://github.com/cloudflare/cloudflared/releases) and run `butler autostart --cloudflare`. The address changes whenever the tunnel restarts, and phones must then be paired again.
- **Your own server:** run the relay there (`npm run relay`, port from `PORT`) behind HTTPS. On the computer, run `butler autostart` and `butler pair --relay wss://your-server`. `GET /health` answers `ok`.

## Support another agent

Implement `Agent` from `laptop/src/agents/agent.ts` and add it to `laptop/src/agents/index.ts`. A name and a command are enough to start. Events and questions are optional.

## Release

1. Set the same version in every `package.json` and in `app/app.json`.
2. Build the APK and name it `butler.apk`.
3. `gh release create v<version> butler.apk`. The installer and the download link always use the latest release.
