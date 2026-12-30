import { networkInterfaces } from 'node:os';
import { createRelay } from './relay.ts';

const port = Number(process.env.PORT ?? 8787);
const { ROOM: room } = process.env;
const server = createRelay(room ? { room, maxConnections: 64 } : {});
server.on('error', (error) => {
  console.error(`Relay could not start: ${error.message}`);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`Relay is running on port ${port}. Addresses on this network:`);
  for (const address of Object.values(networkInterfaces()).flat()) {
    if (address?.family === 'IPv4' && !address.internal) console.log(`  ws://${address.address}:${port}`);
  }
});
