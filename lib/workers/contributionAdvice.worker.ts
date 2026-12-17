import { calculateContributionAdvice } from '@/lib/api/calculate';

/** Runs the RRSP/FHSA contribution advice off the main thread so the page stays responsive. */
self.onmessage = (e: MessageEvent<{ id: number; request: unknown }>) => {
  const { id, request } = e.data;
  try {
    self.postMessage({ id, advice: calculateContributionAdvice(request) });
  } catch (err: any) {
    self.postMessage({ id, error: err?.message ?? 'Unknown error' });
  }
};
