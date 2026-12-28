'use client';

import { useEffect, useRef, useState } from 'react';
import { ADVERTISING, adsEnabled } from '@/lib/advertising';
import Link from '@/components/SiteLink';

const CHOICE_KEY = 'guide-ad-consent-v1';
const SCRIPT_ID = 'guide-adsense';

function AdUnit() {
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !adsEnabled()) return;
    initialized.current = true;
    if (!document.getElementById(SCRIPT_ID)) {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADVERTISING.publisherId}`;
      document.head.appendChild(script);
    }
    const target = window as Window & { adsbygoogle?: object[] };
    (target.adsbygoogle ||= []).push({});
  }, []);
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
      <p className="mb-2 text-xs text-slate-500">Advertisement</p>
      <ins className="adsbygoogle" style={{ display: 'block' }}
        data-ad-client={ADVERTISING.publisherId} data-ad-slot={ADVERTISING.guideSlot}
        data-ad-format="auto" data-full-width-responsive="true" />
    </div>
  );
}

/** Guide-only opt-in. Google-certified consent messaging where required must
 * also be configured in AdSense before the publisher activates advertising. */
export function GuideAdvertisement() {
  const enabled = adsEnabled();
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    try { setChoice(sessionStorage.getItem(CHOICE_KEY) || 'undecided'); }
    catch { setChoice('undecided'); }
  }, [enabled]);

  if (!enabled || choice === null) return null;
  const choose = (next: string) => {
    try { sessionStorage.setItem(CHOICE_KEY, next); } catch { /* session storage unavailable */ }
    setChoice(next);
    // A document reload removes any advertising script already executed.
    if (choice === 'accepted' && next !== 'accepted') window.location.reload();
  };
  return (
    <section aria-label="Guide advertising" className="space-y-2">
      {choice === 'accepted' && <AdUnit />}
      {choice === 'undecided' ? (
        <div className="rounded-lg border border-slate-200 p-4 text-sm text-slate-700">
          <p>Allow optional advertising on tax guides? Google may use cookies and device or visit information to serve and measure ads. Your calculator stays separate. See our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => choose('accepted')} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">Allow advertising</button>
            <button type="button" onClick={() => choose('declined')} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">Decline</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => choose(choice === 'accepted' ? 'declined' : 'undecided')}
          className="text-xs text-slate-600 underline underline-offset-2">
          {choice === 'accepted' ? 'Disable advertising on guides' : 'Change advertising choice'}
        </button>
      )}
    </section>
  );
}
