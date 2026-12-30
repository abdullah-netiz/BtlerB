import { spawn } from 'node:child_process';
import { accessSync, constants, mkdirSync, readlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import type { Paths } from './paths.ts';
import { UserError } from './types.ts';

// Vivaldi is missing on purpose: it hangs when controlled by a program.
export const BROWSERS = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'brave-browser', 'microsoft-edge'];

export interface BrowserTools {
  /** Starts the MCP server that gives an agent its browser tools. */
  command: string;
  args: string[];
  /** Where it writes page contents for the agent to read. */
  output: string;
}

export function findProgram(names: string[], path = process.env.PATH ?? ''): string | undefined {
  for (const name of names) {
    for (const folder of path.split(delimiter)) {
      try {
        accessSync(join(folder, name), constants.X_OK);
        return join(folder, name);
      } catch {
        // Not here.
      }
    }
  }
  return undefined;
}

/** A hidden browser, so it also works while the screen is locked. Undefined if none is installed. */
export function browserTools(paths: Paths): BrowserTools | undefined {
  const browser = findProgram(BROWSERS);
  if (!browser) return undefined;
  mkdirSync(paths.browserOutput, { recursive: true, mode: 0o700 });
  return {
    command: process.execPath,
    args: [
      join(createRequire(import.meta.url).resolve('@playwright/mcp/package.json'), '../cli.js'),
      '--headless',
      '--executable-path', browser,
      '--user-data-dir', paths.browserProfile,
      '--output-dir', paths.browserOutput,
      '--output-max-size', String(50 * 1024 * 1024),
      '--file-paths', 'absolute',
      // Only one task can use the profile at a time, so let go of it soon after the last action.
      '--idle-timeout', '120000',
    ],
    output: paths.browserOutput,
  };
}

function inUse(profile: string): boolean {
  try {
    // Chrome links this to "<computer>-<process id>" while it runs.
    process.kill(Number(readlinkSync(join(profile, 'SingletonLock')).split('-').pop()), 0);
    return true;
  } catch {
    return false;
  }
}

/** Opens Butler's browser in a normal window, for signing in to websites. Resolves when it closes. */
export function openBrowser(paths: Paths, url?: string): Promise<void> {
  const browser = findProgram(BROWSERS);
  if (!browser) throw new UserError('Install Google Chrome or Chromium first');
  if (inUse(paths.browserProfile)) throw new UserError('Butler’s browser is in use. Close its window, or wait 2 minutes after a task last used it.');
  mkdirSync(paths.browserProfile, { recursive: true, mode: 0o700 });
  // The password store must match the one the hidden browser uses, or it cannot read the sign-ins.
  const args = [`--user-data-dir=${paths.browserProfile}`, '--password-store=basic', '--no-first-run', '--no-default-browser-check'];
  return new Promise((resolve, reject) => {
    const child = spawn(browser, [...args, ...(url ? ['--', url] : [])], { stdio: 'ignore' });
    child.on('error', reject);
    child.on('close', () => resolve());
  });
}
