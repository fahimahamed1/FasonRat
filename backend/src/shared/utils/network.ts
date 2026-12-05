import os from 'node:os';

export function getLanIp(): string {
  const candidates: string[] = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (!addrs || /^(docker|br-|veth|virbr|lo)/.test(name)) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(addr.address)) continue;
      candidates.push(addr.address);
    }
  }
  candidates.sort((a, b) => {
    const aPrivate = a.startsWith('192.168.') || a.startsWith('10.');
    const bPrivate = b.startsWith('192.168.') || b.startsWith('10.');
    if (aPrivate && !bPrivate) return -1;
    if (!aPrivate && bPrivate) return 1;
    return 0;
  });
  return candidates[0] || '';
}
