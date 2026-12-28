# Advertising launch checklist

Advertising is disabled by default. No external ad requests are made in the
production site until the publisher explicitly enables them and a guide visitor
accepts the optional advertising choice.

1. Register a domain and connect it to the existing Cloudflare Worker. Update
   SITE_URL in lib/site.ts to the final HTTPS address.
2. Create/verify the AdSense account and add the domain. Set the actual public
   ca-pub identifier in lib/advertising.ts (leave enabled false). Deploy the
   verification meta tag and ads.txt, then request Google site review.
3. Once approved, create a responsive manual display unit for guide pages.
   Keep Auto ads off. Set guideSlot to the numeric ad unit ID.
4. Configure Google's certified consent messages for applicable regions and
   review the privacy disclosures and consent flow for the site's audience.
   The local guide opt-in supplements, and does not replace, required consent
   messaging. Enable ads only after this review and set enabled to true.
5. Test a live guide with acceptance, decline and withdrawal. Confirm no
   Google advertising requests load before consent or on the calculator and
   RRSP/TFSA planner. Verify the live ads.txt and AdSense site status.

Advertising runs only on individual educational guides. The calculator,
planner and policy pages remain ad-free. Full document navigation when ads are
enabled prevents guide scripts from persisting as users navigate to the
calculator. Never click your own live ads.
