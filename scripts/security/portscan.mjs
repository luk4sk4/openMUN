// TCP connect scan of every port of one address, for scan-surface.sh where nmap is not installed.
//
//   node scripts/security/portscan.mjs <ip> [first-last]
//
// Prints the open ports, one per line. A port is open when a TCP connection completes; refused and
// silently dropped (firewalled) ports are both closed. Only for hosts you are allowed to scan.
import net from 'node:net';

const [host, range = '1-65535'] = process.argv.slice(2);
if (!net.isIP(host ?? '')) {
  console.error('usage: portscan.mjs <ip> [first-last]');
  process.exit(2);
}
const [first, last] = range.split('-').map(Number);
const concurrency = Number(process.env.SCAN_CONCURRENCY || 1000);
const timeout = Number(process.env.SCAN_TIMEOUT_MS || 1500);
// Ports something on LUAX listens on or could publish. The sweep itself can lose packets on a home
// line, so those that did not answer are tried again once it is over, up to three times and with a longer wait.
const known = new Set([22, 80, 443, 3000, 3005, 3007, 5432, 5433, 8080, 8443]);

const probe = (port, wait = timeout) => new Promise(resolve => {
  const socket = net.connect({ host, port });
  const done = open => { socket.destroy(); resolve(open); };
  socket.setTimeout(wait, () => done(false));
  socket.once('connect', () => done(true));
  socket.once('error', () => done(false));
});

const open = [];
let next = first;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next <= last) {
    const port = next++;
    if (await probe(port)) open.push(port);
  }
}));
await Promise.all([...known].filter(port => port >= first && port <= last && !open.includes(port)).map(async port => {
  for (let attempt = 0; attempt < 3; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (await probe(port, 3000)) return open.push(port);
  }
}));
for (const port of open.sort((a, b) => a - b)) console.log(port);
