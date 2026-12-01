import { calculateContributionSplit } from '@/lib/api/calculate';

/** Runs the RRSP/FHSA split search off the main thread so the page stays responsive. */
self.onmessage = (e: MessageEvent<{ id: number; request: unknown }>) => {
  const { id, request } = e.data;
  try {
    self.postMessage({ id, split: calculateContributionSplit(request) ?? null });
  } catch (err: any) {
    self.postMessage({ id, error: err?.message ?? 'Unknown error' });
  }
};
