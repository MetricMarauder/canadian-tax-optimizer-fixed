import { describe, expect, it } from 'vitest';
import { ADVERTISING, adsEnabled, adsTxt, validPublisher } from '../lib/advertising';

describe('advertising configuration', () => {
  const approved = { enabled: true, publisherId: 'ca-pub-1234567890123456', guideSlot: '1234567890' };
  it('does not activate ads until explicitly enabled and configured', () => {
    expect(adsEnabled()).toBe(false);
    expect(adsEnabled({ ...approved, enabled: false })).toBe(false);
    expect(adsEnabled({ ...approved, publisherId: '' })).toBe(false);
    expect(adsEnabled({ ...approved, guideSlot: '' })).toBe(false);
    expect(adsEnabled(approved)).toBe(true);
  });
  it('publishes no fabricated seller', () => {
    expect(adsTxt(ADVERTISING.publisherId)).not.toContain('google.com,');
    expect(validPublisher('ca-pub-fake')).toBe(false);
    expect(adsTxt(approved.publisherId)).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });
});
