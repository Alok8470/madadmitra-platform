import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const templatePath = path.join(distDir, 'index.html');

if (!fs.existsSync(templatePath)) {
  console.error('dist/index.html not found; run vite build first.');
  process.exit(1);
}

const templateHtml = fs.readFileSync(templatePath, 'utf8');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ROUTE_SNAPSHOTS = [
  {
    file: 'category.html',
    url: 'https://madadmitra.work/category',
    title: 'House Maid & Cleaning in Deoria — From ₹119 | MadadMitra',
    description:
      'Book Aadhaar-verified house maids & cleaners in Deoria from ₹119. Transparent rate cards, ₹29+ booking fee & 48-hour re-work support.',
    h1: 'House Maid & Cleaning in Deoria — Fixed Rate Card',
    h2: 'Book Verified Cleaners Starting From ₹119 Across Raghav Nagar, Civil Lines & Bhatwaliya',
    paragraphs: [
      'MadadMitra offers fixed, upfront rate cards for House Maid and Cleaning services across Deoria, Uttar Pradesh, with zero on-site haggling and every helper verified through consent-based Aadhaar KYC and Deoria local onboarding checks. Live services include Daily Utensil Washing (Bartan Wash for 4) starting at ₹119, Full Home Sweeping and Floor Mopping starting at ₹149, Bathroom Deep Stain and Tile Scrubbing at ₹199, and Kitchen Slab and Tile Degreasing at ₹299.',
      'Customers pay only a transparent tiered booking fee online starting from ₹29 (₹29 for orders up to ₹499, ₹49 for ₹500–₹1,499, ₹79 for ₹1,500+, ₹199 for monthly placement packages, optional +₹30 priority dispatch, or ₹0 on an eligible first Deoria booking with launch promo code MADADDO). All 100% of the service charge is settled directly with the helper via Cash or helper UPI after completion, ensuring helpers retain full pay with zero platform commission.',
      'Every confirmed booking unlocks verified helper phone and house landmark details along with Start and End OTP codes for safety. If an issue related to your completed booking recurs within 48 hours, contact MadadMitra Deoria Support at +91 7905418332 or support@madadmitra.work for coordinated 48-hour re-work support between 8:00 AM and 8:00 PM IST.',
    ],
  },
  {
    file: 'partner-join.html',
    url: 'https://madadmitra.work/partner-join',
    title: 'Join MadadMitra Deoria as a Helper — 0% Commission Partner',
    description:
      'Become an Aadhaar-verified MadadMitra partner in Deoria. Keep 100% of your service earnings with 0% commission plus 5 free acceptance credits.',
    h1: 'Join Deoria’s Local Helper Network — Keep 100% of Your Earnings',
    h2: 'Zero Commission Helper Onboarding for Maids, Cleaners, Cooks, Plumbers & Electricians in Deoria',
    paragraphs: [
      'MadadMitra empowers domestic helpers and home repair technicians across Deoria and nearby cities—including House Maids, Cleaners, Electricians, Plumbers, Carpenters, and Painters—to receive direct household bookings from active neighbourhoods such as Raghav Nagar, Civil Lines, Bhatwaliya, Kasia Road, Subhash Chowk, Malviya Road, Station Road, and Deoria Khas without paying middleman commissions.',
      'Helpers keep 100% of the service charge paid directly by customers via Cash or personal UPI after job completion. New Aadhaar-verified partners receive 5 free job acceptance credits upon signup (1 credit equals 1 accepted customer job, refunded automatically if a customer cancels prior to work start). Viewing job alerts or declining requests consumes zero credits. Once your initial free credits are used, optional 7-day and 30-day Partner Passes keep bookings affordable.',
      'To register as a MadadMitra service partner, enter your 10-digit mobile number, select your service categories and Deoria localities, and upload consent-based masked/offline Aadhaar front/back documents alongside a live selfie inside our private verification vault. For onboarding help in Deoria, call or WhatsApp +91 7905418332 or write to support@madadmitra.work (Maa Sharda Puri Nagar, Bhatwaliya, Deoria, UP - 274001).',
    ],
  },
  {
    file: 'partner-pass.html',
    url: 'https://madadmitra.work/partner-pass',
    title: 'Partner Pass & Acceptance Credits — Deoria Helpers | MadadMitra',
    description:
      'Manage MadadMitra Deoria Partner Pass plans & job acceptance credits. Keep 100% of every household Cash or UPI payment with zero commission.',
    h1: 'Partner Pass & Acceptance Credits for Deoria Helpers',
    h2: 'Simple Flat-Fee Credit Plans With 0% Labor Commission',
    paragraphs: [
      'MadadMitra operates a zero-commission model for verified helpers in Deoria. Instead of taking 20% to 30% out of every household bill, verified helpers receive 5 free job acceptance credits on onboarding and can optionally renew via a 7-Day Deoria Starter Pass (15 acceptance credits) or 30-Day Monthly Partner Pass (60 acceptance credits).',
      '1 acceptance credit is deducted strictly when you accept a confirmed customer booking in your chosen Deoria colony, never for viewing notifications or declining a slot. If a customer cancels an accepted booking before work starts, the credit is automatically credited back to your ledger.',
      'All customer labor payments (starting from ₹119 per task) settle directly with you via Cash or personal UPI after Start/End OTP verification. For partner pass support in Deoria, contact +91 7905418332 or support@madadmitra.work between 8:00 AM and 8:00 PM IST.',
    ],
  },
  {
    file: 'privacy-policy.html',
    url: 'https://madadmitra.work/privacy-policy',
    title: 'Privacy Policy — Data & Helper KYC Protection | MadadMitra',
    description:
      'Read the MadadMitra Privacy Policy covering masked Deoria landmarks, private Aadhaar KYC storage, data retention, and support contacts.',
    h1: 'Privacy Policy — MadadMitra Deoria',
    h2: 'Customer Landmark Masking, Private Helper KYC Storage & Retention Policy',
    paragraphs: [
      'MadadMitra (https://madadmitra.work), operated by Dugdheshwar Kushwaha / Sawn Bakers at Maa Sharda Puri Nagar, Bhatwaliya, Deoria, Uttar Pradesh - 274001, collects customer name, phone number, Deoria colony, and house landmark solely to coordinate helper dispatch, verify Start/End OTPs, process tiered booking fees, and deliver 48-hour re-work assistance.',
      'To protect household privacy, exact customer phone numbers and house landmarks remain masked from general discovery views and unlock only for the verified Deoria helper who accepts the booking. All admin PII reveals, KYC inspections, and status actions are recorded in protected audit logs.',
      'Helpers voluntarily provide consent-based masked or offline Aadhaar documents, profile selfies, and personal UPI IDs for Deoria locality onboarding checks. MadadMitra does not conduct unauthorized UIDAI biometric calls. Verification files are stored in a private bucket accessible only via short-lived signed URLs for verification review and are archived or purged under our retention schedule. MadadMitra never sells personal data; contact +91 7905418332 or support@madadmitra.work to request account updates or data deletion.',
    ],
  },
  {
    file: 'terms-of-service.html',
    url: 'https://madadmitra.work/terms-of-service',
    title: 'Terms of Service — Split Payment & Partner Rules | MadadMitra',
    description:
      'Review MadadMitra Terms of Service for Deoria households and helpers: ₹29–₹199 booking fees, 0% labor commission, and OTP security rules.',
    h1: 'Terms of Service — MadadMitra Deoria',
    h2: 'Split-Payment Rules, Independent Helper Guidelines & Account Fairness',
    paragraphs: [
      'MadadMitra (https://madadmitra.work), operated by Dugdheshwar Kushwaha / Sawn Bakers in Deoria, UP - 274001, coordinates hyper-local bookings between households and independent, Aadhaar-verified local service providers starting with House Maid and Cleaning and expanding across additional categories.',
      'Under our split-payment structure, services start from ₹119. Customers pay only the tiered MadadMitra Booking Fee (₹29 to ₹199 depending on order size/monthly package, optional +₹30 priority dispatch for House Maid and Cleaning, or ₹0 with an eligible MADADDO first-booking promo) online to confirm dispatch. The full service charge is paid directly to the helper in Cash or helper UPI after completion with 0% helper commission.',
      'Customers agree to provide accurate Deoria colony and landmark directions, maintain safe working conditions, and exchange Start and End OTPs upon helper arrival and completion. Helpers agree to uphold upfront rate cards and timely service. Promotional codes such as MADADDO are restricted to one redemption per customer account. For grievance or policy assistance, contact +91 7905418332 or support@madadmitra.work.',
    ],
  },
  {
    file: 'refund-policy.html',
    url: 'https://madadmitra.work/refund-policy',
    title: 'Refund & 48-Hour Re-work Policy — Booking Fees | MadadMitra',
    description:
      'MadadMitra Refund & 48-Hour Re-work Policy for Deoria bookings: ₹29–₹199 booking fee rules, 5–7 day refund timelines, and credit refunds.',
    h1: 'Refund & 48-Hour Re-work Policy — MadadMitra',
    h2: 'Tiered Booking Fee Rules, 48-Hour Re-work Guarantee & Cancellation Refunds',
    paragraphs: [
      'MadadMitra charges transparent tiered booking fees on Deoria orders: ₹29 for standard tasks up to ₹499, ₹49 for orders ₹500–₹1,499, ₹79 for ₹1,500+, ₹199 for monthly placement packages, optional +₹30 priority dispatch (House Maid and Cleaning only), and ₹0 on eligible first-time MADADDO bookings.',
      'Under our 48-Hour Re-work Guarantee, if an issue directly linked to a completed task recurs or was missed within 48 hours of service completion, customers can submit a re-work request directly from My Bookings or reach +91 7905418332 / support@madadmitra.work for coordinated follow-up at zero extra booking fee.',
      'If MadadMitra cannot assign a verified helper in your Deoria colony, an assigned helper fails to arrive, or you cancel at least 2 hours prior to the scheduled slot, you are eligible for a full refund of the paid booking fee (processed in 5–7 business days) or free rescheduling. For helpers, customer cancellations prior to Start OTP automatically restore 1 acceptance credit to the helper token ledger.',
    ],
  },
];

for (const route of ROUTE_SNAPSHOTS) {
  let html = templateHtml;
  const safeTitle = escapeHtml(route.title);
  const safeDesc = escapeHtml(route.description);
  const safeUrl = escapeHtml(route.url);

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*"\s*\/>/,
    `<meta name="description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*"\s*\/>/,
    `<link rel="canonical" href="${safeUrl}" />`
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*"\s*\/>/,
    `<meta property="og:url" content="${safeUrl}" />`
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*"\s*\/>/,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*"\s*\/>/,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*"\s*\/>/,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*"\s*\/>/,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );

  const sharedFooterContext = `MadadMitra operates transparently across Deoria, Uttar Pradesh (Raghav Nagar, Civil Lines, Bhatwaliya, Kasia Road, Subhash Chowk, Malviya Road, CC Road, Garulpar, Uma Nagar, Station Road, Saket Nagar, Deoria Khas, Ramnath Deoria, and New Colony) under the registered entity Dugdheshwar Kushwaha / Sawn Bakers, Maa Sharda Puri Nagar, Bhatwaliya, Deoria, UP - 274001. Every booking supports consent-based Aadhaar KYC verification, fixed upfront rate cards from ₹119, tiered booking fees from ₹29, two-step Start/End OTP security, 48-hour re-work assistance, and 0% commission direct Cash or UPI payment to helpers. Contact the Deoria Help Desk daily from 8:00 AM to 8:00 PM IST at +91 7905418332 or support@madadmitra.work.`;

  const bootShell = `
      <div class="mm-boot-shell" aria-hidden="true">
        <div class="mm-boot-header">
          <div class="mm-boot-header-inner">
            <span class="mm-boot-brand">
              <img src="/madadmitra-logo.png" alt="" width="36" height="36" style="width:36px;height:36px;object-fit:contain;" />
              <span>Madad<span style="color:#c76d0f;">Mitra</span></span>
            </span>
          </div>
        </div>
        <div class="mm-boot-body" style="margin-top:2rem;">
          <div class="mm-boot-card" style="height:160px;margin-bottom:1rem;"></div>
          <div class="mm-boot-card" style="height:110px;"></div>
        </div>
      </div>`;

  const staticMain = `${bootShell}
      <main class="mm-seo-fallback" style="max-width: 760px; margin: 2rem auto; padding: 1.5rem; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.65;">
        <h1>${escapeHtml(route.h1)}</h1>
        <h2>${escapeHtml(route.h2)}</h2>
        ${route.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n        ')}
        <p>${escapeHtml(sharedFooterContext)}</p>
        <p>
          <a href="/">Home</a> |
          <a href="/category?service=cleaner">House Maid &amp; Cleaning</a> |
          <a href="/partner-join">Join as a Helper</a> |
          <a href="/partner-pass">Partner Pass</a> |
          <a href="/privacy-policy">Privacy Policy</a> |
          <a href="/terms-of-service">Terms of Service</a> |
          <a href="/refund-policy">Refund Policy</a>
        </p>
      </main>`;

  html = html.replace(
    /<!--MM_ROOT_START-->[\s\S]*?<!--MM_ROOT_END-->/,
    `<!--MM_ROOT_START-->${staticMain}<!--MM_ROOT_END-->`
  );

  fs.writeFileSync(path.join(distDir, route.file), html, 'utf8');
}

console.log(`Prerendered ${ROUTE_SNAPSHOTS.length} SEO route HTML files in dist/.`);
