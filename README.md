# Cheely’s Lawn and Landscape

The production site serves www.cheelyslawnandlandscape.com. The 22 pages use clean URLs. Keep the canonical URLs and sitemap in sync. The old GitHub Pages version is preserved on legacy-pages.

Use Vercel production settings for the inquiry service. Never commit credentials. The form offers an email draft and phone link independently of server delivery. Optional GA4 and Clarity tracking require consent on the canonical domain.

Vercel deploys main. Production requires CHEELY_RELAY_TOKEN and INQUIRY_DELIVERY=on. The authenticated endpoint on vloom.studio owns the fixed recipient, SMTP configuration and sender. Preserve api/cheely-estimate.js in Vloom releases. The browser cannot select a recipient. No customer details belong in analytics or server logs.

Run node tests/cheely.cjs with jsdom 26 available to check consent and simulated delivery. The test makes no external submissions.
