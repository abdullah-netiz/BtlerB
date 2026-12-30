<p align="center">
  <img src="docs/images/banner.png" alt="Butler: your computer does the work, your phone rings when it needs you" width="100%">
</p>

<p align="center">
  <a href="https://github.com/abdullah-netiz/BtlerB/releases/latest/download/butler.apk"><b>Download the Android app</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#get-started"><b>Get started</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#common-questions"><b>Common questions</b></a>
</p>

You give an AI agent a job on your computer. Then you leave, and ten minutes later it asks a question and waits for you for hours.

**Butler fixes that.** Start Claude Code on your Linux computer from your phone, watch it work, answer its questions with one tap, and give it the next job. From the bus, the campus or the sofa.

<p align="center">
  <img src="docs/images/demo.gif" alt="Starting a task on the phone, answering a question from Claude, and reading the result" width="300">
</p>

- **Every task is a bell.** When one needs you, its bell turns to brass and rings.
- **Answer with one tap.** Claude's questions become buttons, and you see exactly what you approve.
- **Work goes on without you.** Close the app or lose the connection. Your computer carries on.
- **Private.** Your phone talks to your own computer, encrypted from end to end. No Butler account, no Butler server.

## Get started

It takes about 10 minutes. You need:

- a computer with **Linux** (built on Fedora; the installer is also tested on Ubuntu)
- an **Android** phone
- a **[Claude](https://claude.com/claude-code)** plan that includes Claude Code

### 1. On your computer

Open a terminal, paste this and press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/abdullah-netiz/BtlerB/main/install.sh | bash
```

It installs Butler, then walks you through the rest: Claude Code, and [Tailscale](https://tailscale.com), which gives your computer a free address your phone can reach. It explains each step and asks before it changes anything.

### 2. On your phone

At the end, your computer shows two codes. Scan the **first** one with your phone's camera to download the app, or use [this link](https://github.com/abdullah-netiz/BtlerB/releases/latest/download/butler.apk).

Android warns about apps from outside the Play Store. That is normal here: allow it and install.

### 3. Connect them

Open Butler on your phone, tap **Scan the code**, and scan the **second** code. Done.

Now tap **New task**, choose a folder and type something like *“Explain what this project does, in simple words”*.

## What it looks like

| Everything at a glance | Answer with one tap | See what you approve | Read the result |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/board.png" alt="A board with one bell for each task" width="200"> | <img src="docs/images/question.png" alt="A question from Claude with its answers as buttons" width="200"> | <img src="docs/images/approve.png" alt="Claude asks before it changes a file, and shows the change" width="200"> | <img src="docs/images/reply.png" alt="A finished reply" width="200"> |

## Before you leave the house

- **Plug your laptop in** and leave it on. Locking the screen is fine.
- **Closing the lid** is fine too if you said yes to that during setup and it is plugged in. Do not run it closed inside a bag: it gets hot.
- **After a restart**, someone has to log in once. Butler then starts by itself.

## Something does not work?

Run this on your computer. It checks everything and tells you how to fix what is wrong:

```bash
butler doctor
```

| What you see | What to do |
|---|---|
| `butler: command not found` | Open a new terminal. |
| The app says **Computer offline** | Is the computer on, awake and logged in? |
| **No connection** right after setup | A new address can take 10 minutes to work. Then run `butler pair` again. |
| The pairing code does not work | It works once, for 10 minutes. Run `butler pair` for a new one. |
| Claude is not signed in | Run `claude auth login`. |

Still stuck? [Open an issue](https://github.com/abdullah-netiz/BtlerB/issues/new) and paste what `butler doctor` says.

## Common questions

<details>
<summary><b>What does it cost?</b></summary>

Butler is free. Tailscale's free plan is enough. You use your own Claude plan, as you do at your desk.
</details>

<details>
<summary><b>Who can see my data?</b></summary>

Your messages are encrypted between your phone and your computer. Butler has no servers and collects nothing. What you ask Claude goes to Anthropic, exactly as when you use Claude Code normally. The details are in [SECURITY.md](SECURITY.md).
</details>

<details>
<summary><b>Is it safe?</b></summary>

A paired phone can do anything on your computer that you can, so only pair your own. Lost it? Run `butler phones`, then `butler unpair <id>`, and it is cut off at once. Butler is young, and nobody independent has audited it yet.
</details>

<details>
<summary><b>Does it work on Windows, Mac or iPhone?</b></summary>

Not yet. For now it is Linux and Android.
</details>

<details>
<summary><b>Do I get a notification when the app is closed?</b></summary>

Not yet. The phone buzzes and the bell rings while the app is open. Notifications are next on the list.
</details>

<details>
<summary><b>Can agents use websites?</b></summary>

Yes, if Chrome or Chromium is installed. They get their own hidden browser, separate from yours. To let them use a site where you have an account, run `butler browser https://github.com`, sign in and close the window.
</details>

<details>
<summary><b>Can I use it from the terminal too?</b></summary>

Yes. `butler list` shows your tasks, `butler attach <id>` opens one, and `butler help` shows the rest.
</details>

## Update or remove

To update, run the install command again. Your tasks and phones stay connected.

To remove everything:

```bash
butler autostart off
rm -rf ~/.local/share/butler ~/.local/state/butler ~/.local/bin/butler
```

## Under the hood

```
 Your phone  ◄── encrypted ──►  relay  ◄── encrypted ──►  Butler ──► Claude Code
  (app/)                       (relay/)                  (laptop/)   in tmux terminals
```

The relay runs on your own computer and only passes sealed messages along. Butler reads what agents report as text, so it needs no screenshots and hardly any data.

Want to change something or add another agent? Start with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
