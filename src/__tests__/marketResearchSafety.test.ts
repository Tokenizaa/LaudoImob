import { describe, expect, it } from 'vitest';
import { isPublicIpAddress, validateSafeOutboundHttpsUrl, validateSafeOutboundHttpsUrlResolved } from '../server/marketResearchSafety.ts';

describe('market research outbound URL safety', () => {
  it('rejects non-HTTPS, local and private literal destinations', () => {
    expect(validateSafeOutboundHttpsUrl('http://example.com')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://localhost')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://127.0.0.1')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://10.0.0.1')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://192.168.1.20')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://169.254.169.254')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://[::1]')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://[fd00::1]')).toBeNull();
  });

  it('checks allowlisted host boundaries', () => {
    expect(validateSafeOutboundHttpsUrl('https://api.example.com', ['example.com'])).not.toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://example.com.attacker.test', ['example.com'])).toBeNull();
  });

  it('classifies public and non-public IP ranges', () => {
    expect(isPublicIpAddress('8.8.8.8')).toBe(true);
    expect(isPublicIpAddress('10.0.0.1')).toBe(false);
    expect(isPublicIpAddress('100.64.0.1')).toBe(false);
    expect(isPublicIpAddress('224.0.0.1')).toBe(false);
    expect(isPublicIpAddress('2606:4700:4700::1111')).toBe(true);
    expect(isPublicIpAddress('::1')).toBe(false);
    expect(isPublicIpAddress('fd00::1')).toBe(false);
    expect(isPublicIpAddress('fe80::1')).toBe(false);
  });

  it('rejects private destinations before making a DNS request', async () => {
    await expect(validateSafeOutboundHttpsUrlResolved('https://127.0.0.1')).resolves.toBeNull();
    await expect(validateSafeOutboundHttpsUrlResolved('https://localhost')).resolves.toBeNull();
  });
});
