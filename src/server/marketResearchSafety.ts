import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export function isPublicIpAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return !isPrivateIpv4(address);
  if (version !== 6) return false;
  const normalized = address.toLowerCase();
  if (normalized.startsWith('::ffff:') || normalized === '::' || normalized === '::1') return false;
  const firstSegment = normalized.split(':').find(Boolean) || '';
  const first = Number.parseInt(firstSegment.padEnd(4, '0').slice(0, 4), 16);
  if (!Number.isFinite(first)) return false;
  if ((first & 0xfe00) === 0xfc00) return false;
  if ((first & 0xffc0) === 0xfe80) return false;
  if ((first & 0xff00) === 0xff00) return false;
  if (/^2001:0?db8:/i.test(normalized)) return false;
  if (/^2001:0{0,3}0:/i.test(normalized)) return false;
  if (/^2002:/i.test(normalized)) return false;
  return true;
}

export function validateSafeOutboundHttpsUrl(rawUrl: string, allowedHosts?: string[]): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.test') || host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.') || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return null;
    if (isIP(host) && !isPublicIpAddress(host)) return null;
    if (allowedHosts && allowedHosts.length > 0) {
      const allowed = allowedHosts.some((item) => host === item.toLowerCase() || host.endsWith('.' + item.toLowerCase()));
      if (!allowed) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Revalidates dynamic destinations against DNS immediately before outbound requests. */
export async function validateSafeOutboundHttpsUrlResolved(rawUrl: string, allowedHosts?: string[]): Promise<URL | null> {
  const parsed = validateSafeOutboundHttpsUrl(rawUrl, allowedHosts);
  if (!parsed) return null;
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return isPublicIpAddress(host) ? parsed : null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const addresses = await Promise.race([
      lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('DNS lookup timeout')), 2000); }),
    ]);
    if (!Array.isArray(addresses) || addresses.length === 0) return null;
    if (addresses.some((entry) => !isPublicIpAddress(entry.address))) return null;
    return parsed;
  } catch {
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}