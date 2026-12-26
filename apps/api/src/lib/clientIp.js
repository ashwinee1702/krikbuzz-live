import { BlockList, isIP } from 'node:net';

const clean = (ip) => String(ip ?? '').trim().replace(/^::ffff:(?=\d+\.)/i, '');

/** list: comma-separated IPs or CIDRs of proxies whose X-Forwarded-For entries are believed. */
export function createProxyTrust(list = '') {
  const trusted = new BlockList();
  for (const entry of list.split(',').map((s) => s.trim()).filter(Boolean)) {
    const [ip, bits, extra] = entry.split('/');
    const type = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
    if (!isIP(ip) || extra !== undefined || bits === '' || bits === '0') throw new Error(`Invalid TRUSTED_PROXIES entry: ${entry}`);
    if (bits === undefined) trusted.addAddress(ip, type);
    else trusted.addSubnet(ip, Number(bits), type);
  }
  const isTrusted = (addr) => {
    const ip = clean(addr);
    return Boolean(isIP(ip)) && trusted.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
  };
  /** Walks right to left and stops at the first address that is not a trusted proxy. */
  const clientIp = (remote, header) => {
    let ip = clean(remote);
    const hops = String(header ?? '').split(',').map(clean);
    while (isTrusted(ip) && hops.length) {
      const next = hops.pop();
      if (!isIP(next)) break;
      ip = next;
    }
    return ip;
  };
  return { isTrusted, clientIp };
}

/** Rate-limit key. One IPv6 subscriber holds a whole /64, so addresses are grouped by it. */
export function ipKey(address) {
  const ip = clean(address).split('%')[0];
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}
