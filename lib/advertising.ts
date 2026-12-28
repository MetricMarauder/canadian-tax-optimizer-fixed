/** Public AdSense identifiers. Leave blank and disabled until site approval,
 * privacy configuration and manual ad units are ready. Do not enable Auto ads. */
export const ADVERTISING = {
  enabled: false,
  publisherId: '',
  guideSlot: '',
};

export function validPublisher(id: string): boolean {
  return /^ca-pub-\d{16}$/.test(id);
}

export function adsEnabled(config = ADVERTISING): boolean {
  return config.enabled && validPublisher(config.publisherId) && /^\d+$/.test(config.guideSlot);
}

export function adsTxt(publisherId: string): string {
  return validPublisher(publisherId)
    ? `google.com, ${publisherId.slice(3)}, DIRECT, f08c47fec0942fa0\n`
    : '# No advertising sellers authorized yet.\n';
}
