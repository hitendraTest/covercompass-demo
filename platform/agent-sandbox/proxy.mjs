// The only way out of the sandbox. Opens HTTPS tunnels to hosts on the allowlist, refuses the rest.
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { BlockList, connect } from 'node:net';
import { pathToFileURL } from 'node:url';

export const parseAllowlist = (text) =>
  new Set(
    text
      .split('\n')
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line && !line.startsWith('#')),
  );

export function isAllowed(target, hosts) {
  const [, host, port] = /^([a-z0-9.-]+):(\d+)$/i.exec(target ?? '') ?? [];
  return port === '443' && hosts.has(host.toLowerCase());
}

// An allowed name must not lead to the runner, the cloud metadata service or a private network.
const internal = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
])
  internal.addSubnet(net, bits);
export const isPublic = (ipv4) => !internal.check(ipv4);

export function createProxy(hosts) {
  const server = createServer((_, response) => response.writeHead(403).end('HTTPS only\n'));
  server.on('connect', async (request, client, head) => {
    client.on('error', () => client.destroy());
    const refuse = (reason) => {
      console.log(`BLOCKED ${JSON.stringify(request.url)} ${reason}`);
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    };
    if (!isAllowed(request.url, hosts)) return refuse('not on the allowlist');
    const host = request.url.split(':')[0];
    try {
      const { address } = await lookup(host, { family: 4 });
      if (!isPublic(address)) return refuse('internal address');
      const upstream = connect(443, address, () => {
        console.log(`ALLOWED ${host}`);
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch {
      client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    }
  });
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const hosts = parseAllowlist(readFileSync(process.argv[2], 'utf8'));
  createProxy(hosts).listen(3128, () => console.log(`Proxy ready, ${hosts.size} allowed host(s)`));
}
