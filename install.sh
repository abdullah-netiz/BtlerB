#!/usr/bin/env bash
# Installs or updates Butler for the current user: no root, nothing outside your home folder.
#   curl -fsSL https://raw.githubusercontent.com/abdullah-netiz/BtlerB/main/install.sh | bash
set -euo pipefail

REPO=https://github.com/abdullah-netiz/BtlerB
HOME_DIR=${BUTLER_INSTALL_DIR:-$HOME/.local/share/butler}
BIN_DIR=$HOME/.local/bin

say() { printf '  %s\n' "$*"; }
fail() { printf '\n  Could not install Butler: %s\n\n' "$*" >&2; exit 1; }

# Everything is in a function, so that a download cut off halfway runs nothing.
main() {
  [ "$(uname -s)" = Linux ] || fail 'it only works on Linux for now.'
  [ "$(id -u)" != 0 ] || fail 'run this as your normal user, without sudo.'
  for tool in curl tar sha256sum; do
    command -v "$tool" >/dev/null || fail "install \"$tool\" first."
  done
  command -v systemctl >/dev/null || fail 'your Linux needs systemd.'
  case $(uname -m) in
    x86_64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) fail "there is no version for $(uname -m) processors." ;;
  esac

  printf '\n  Installing Butler\n\n'
  mkdir -p "$HOME_DIR" "$BIN_DIR"
  tmp=$(mktemp -d "$HOME_DIR/.new-XXXXXX")
  trap 'rm -rf "$tmp"' EXIT

  # Its own copy of Node, so it does not matter which one you have.
  sums=$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt) || fail 'could not reach nodejs.org.'
  file=$(grep -o "node-v[0-9.]*-linux-$arch.tar.gz" <<<"$sums" | head -1)
  version=${file%-linux-*}
  if [ "$("$HOME_DIR/node/bin/node" --version 2>/dev/null || true)" != "${version#node-}" ]; then
    say "Downloading ${version/node-v/Node }"
    curl -fsSL "https://nodejs.org/dist/latest-v24.x/$file" -o "$tmp/$file" || fail 'the Node download broke off. Try again.'
    (cd "$tmp" && grep " $file\$" <<<"$sums" | sha256sum -c --status) || fail 'the Node download is damaged. Try again.'
    mkdir "$tmp/node"
    tar -xzf "$tmp/$file" -C "$tmp/node" --strip-components=1
  fi

  # The latest release, which matches the app in the same release.
  source=${BUTLER_SOURCE:-}
  if [ -z "$source" ]; then
    latest=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$REPO/releases/latest") || fail 'could not reach GitHub.'
    source=$REPO/archive/refs/tags/${latest##*/}.tar.gz
  fi
  say 'Downloading Butler'
  mkdir "$tmp/app"
  curl -fsSL "$source" | tar -xz -C "$tmp/app" --strip-components=1 || fail 'the download broke off. Try again.'

  say 'Installing its parts (about a minute)'
  node_dir=$HOME_DIR/node
  [ ! -d "$tmp/node" ] || node_dir=$tmp/node
  (cd "$tmp/app" && PATH="$node_dir/bin:$PATH" npm ci --omit=dev --no-audit --no-fund --loglevel=error \
    -w @butler/shared -w @butler/relay -w @butler/laptop >"$tmp/npm.log" 2>&1) || { cat "$tmp/npm.log" >&2; fail 'npm did not finish.'; }

  # Only replace the old version once the new one is complete.
  for part in node app; do
    [ -d "$tmp/$part" ] || continue
    rm -rf "${HOME_DIR:?}/$part"
    mv "$tmp/$part" "$HOME_DIR/$part"
  done
  cat >"$BIN_DIR/butler" <<LAUNCHER
#!/bin/sh
exec "$HOME_DIR/node/bin/node" "$HOME_DIR/app/laptop/bin/butler.mjs" "\$@"
LAUNCHER
  chmod +x "$BIN_DIR/butler"
  say "Butler $("$BIN_DIR/butler" --version) is installed"

  if systemctl --user is-active --quiet butler.service 2>/dev/null; then
    # An update: agents carry on while the service restarts.
    systemctl --user restart butler.service
    systemctl --user try-restart butler-relay.service butler-tunnel.service 2>/dev/null || true
    say 'It was restarted. Your agents and phones stay connected.'
  elif [ -r /dev/tty ] && [ -t 1 ]; then
    "$BIN_DIR/butler" setup </dev/tty
  else
    say 'Next, run: butler setup'
  fi
  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) printf '\n  Open a new terminal to use the "butler" command. If it is not found, run:\n    export PATH="%s:$PATH"\n' "$BIN_DIR" ;;
  esac
}

main "$@"
