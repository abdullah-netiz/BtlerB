# Security

Butler lets your phone run commands on your computer, so please read this before you rely on it.

## What protects you

- **A paired phone can do anything you can do on your computer.** Pair only your own phone. If you lose it, run `butler phones`, then `butler unpair <id>`. It is cut off at once.
- A pairing code works once, for 10 minutes. It is swapped for a key that only that phone and your computer hold.
- Messages are encrypted between the phone and the computer. Every connection makes new keys (X25519, HKDF, XChaCha20-Poly1305). The relay in between cannot read, change, repeat or reorder them. It can see when you connect, from where, and how much you send.
- When the relay runs on your own computer (the normal setup), it serves that computer only.
- Task history and phone keys stay on your computer, in files that only your user account can open. The phone keeps its key in Android's encrypted storage.
- Butler collects nothing: no accounts, no analytics.

## What to keep in mind

- What you ask Claude Code goes to Anthropic, exactly as when you use it at your desk.
- Agents can use the websites you sign in to with `butler browser`. Only sign in where you are comfortable with that.
- The encryption combines well-known parts in our own protocol. **Nobody independent has audited it yet.**

## Found a problem?

Please report it privately: open the [Security tab](https://github.com/abdullah-netiz/BtlerB/security/advisories/new) and choose “Report a vulnerability”. Do not open a public issue for it.
