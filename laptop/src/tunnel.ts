import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

// Keeps one temporary Cloudflare address for as long as Cloudflare does. Run by the butler-tunnel service.
const [cloudflared = 'cloudflared', status = '', url = ''] = process.argv.slice(2);

// A new process gets a new address, which cuts off the phones. So cloudflared keeps retrying
// through an internet outage (about 15 minutes) before it gives up.
const child = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--retries', '10', '--metrics', status, '--url', url], {
  stdio: ['ignore', 'ignore', 'pipe'],
});
child.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
child.on('close', (code) => process.exit(code || 1));
createInterface({ input: child.stderr }).on('line', (line) => {
  console.error(line);
  // Cloudflare deletes the address after a long absence, such as while the computer sleeps.
  // cloudflared would retry it forever, so end it: systemd then starts a new one.
  if (line.includes('Tunnel not found')) child.kill();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => child.kill());
