# MyProspects Current Build Reference

Updated: October 28, 2026 (technical routing and maintenance)

This file is the source of truth for the live site's public structure and messaging. It complements the internal GTM and pricing strategy documents; internal forecasts, competitive analysis, and legacy package assumptions are not automatically approved as public website copy.

## Core Narrative

MyProspects helps teams recognize meaningful interest across their website, the open web, and real-world locations. The public product narrative follows this operating model:

1. Observe meaningful website behavior.
2. Resolve identity where approved and appropriate.
3. Enrich profiles with useful context.
4. Score fit, intent, recency, and engagement transparently.
5. Activate one governed next action.
6. Measure delivery, execution, and progression.

Every explanation should keep consent, suppression, frequency, and responsible activation visible. Avoid language that implies an individual is being watched or that a signal proves buying intent.

## Conversion System

| Priority | Copy | Destination |
| --- | --- | --- |
| Primary | Start Your Free Trial | `/trial` |
| Secondary | See Pricing | `/pricing` |
| Expert conversation | Talk to an Expert | `/contact` |

The free-trial flow collects contact details, company, website, use case, traffic range, notes, and consent. It evaluates fit, signal quality, and workflow design; it is not described as a complete production implementation.

## Route Map

| Area | Routes |
| --- | --- |
| Home | `/` |
| Platform | `/product`, `/pricing`, `/about` |
| Solutions | `/solutions/b2b`, `/solutions/b2c`, `/solutions/recruitment`, `/solutions/nonprofit` |
| Practical workflows | `/use-cases`, `/case-studies` |
| Resources | `/blog`, `/resources/anonymous-traffic-to-named-pipeline`, `/resources/on-domain-and-off-domain-intent`, `/resources/activating-known-audiences` |
| Privacy requests | `/privacy-choices`, `/optout`, `/ccpa-optout` |
| Conversion and legal | `/trial`, `/contact`, `/privacy-policy`, `/terms-of-service` |

`case-studies.html` uses illustrative outcome playbooks until approved customer proof is available. Privacy policy and terms changes should receive separate legal review.

## Approved Solution Language

| Segment | Public label | Core outcome |
| --- | --- | --- |
| B2B | B2B sales and marketing | Turn quiet research into named pipeline. |
| B2C | B2C products and services | Recognize interest and reconnect the journey. |
| Recruitment | Recruitment | Discover interest before the application. |
| Nonprofit | Nonprofit | Turn mission interest into relevant supporter engagement. |

## Pricing Presentation

| Tier | Price / month | Monthly Unique Resolved Visitors (cap) |
| --- | ---: | ---: |
| Tier 1 — Essentials | $499 | 1,000 |
| Tier 2 — Professional | $1,999 | 5,000 |
| Tier 3 — Managed | $2,499 | 10,000 |
| Enterprise | Contact us | More than 10,000 |

- Pricing is based on total Monthly Unique Resolved Visitors. Repeat visits by the same resolved visitor count once in that month; anonymous sessions do not count.
- Present the three tiers as month-to-month; do not apply an annual discount to this monthly schedule.
- Tier 1 and Tier 2 include Self service; Tier 3 includes Managed services.
- Standard onboarding remains $2,000 and covers pixel setup and implementation support.
- Pricing content focuses on identity resolution volume. Omit activation, intent, and interest features from pricing descriptions and recommendations.
- Overage charges, rollover, and cross-device identity counting require commercial confirmation before making specific promises.

## Build Architecture

- Public page inventory: `seo/pages.json`; production origin `https://www.myprospects.com`
- Static shared navigation/footer source: `templates/shared-chrome.mjs`; generated into each HTML page by `scripts/build-shared-chrome.mjs`
- Canonical/discovery generation: `scripts/generate-seo.mjs`; sitemap includes intended indexable canonical pages, robots adds only its location without altering bot access
- Navigation/animation enhancement: `js/main.js`; content and mobile navigation remain accessible if enhancement fails
- Shared page interaction and trial validation: `js/subpages.js`
- Homepage style system: `css/styles.css`
- Subpage and resource styles: `css/subpages.css`
- Trial request API: `api/trial-request.js`
- Contact request API: `api/contact-request.js`
- Shared persistence and Slack notification pipeline: `api/_lead-submissions.js`
- [Privacy request handling](README.md#privacy-requests) uses `js/privacy.js`, `api/optout.js` and `db/002-create-myprospects-opt-outs.sql`.
- Lead schema: `db/001-create-myprospects-leads.sql`
- Generated visual assets: `assets/images/subpages/`
- Responsive homepage artwork: `assets/images/optimized/`; originals preserved, rebuilt by `scripts/optimize-home-images.py`

Run `npm run build:site` after editing the shared template, route inventory or generated blocks; run `npm run check:site` and `npm test` before review. Generated output is committed; no deployment build/infrastructure change is part of this workflow. Current titles/descriptions and all commercial/legal/product copy remain authored and unchanged by these generators. See README for image tooling and the specific business decisions required before the next content cycle.

Use native browser capabilities, CSS transitions, and `IntersectionObserver` for motion. Preserve keyboard access, visible focus, responsive layouts, and `prefers-reduced-motion` support.

Both forms must persist a validated row to Neon before reporting success. Slack notifications run only after persistence and are best-effort. Preview uses only `SLACK_WEBHOOK_URL_PREVIEW`; production uses only `SLACK_WEBHOOK_URL`. Database and Slack credentials must remain server-side Vercel environment variables.

### Tracking Architecture (December 28, 2026)

The three privacy request pages use the consent controller and stylesheet without GTM or third-party tracking. The other 18 pages load `js/tracking-consent.js` synchronously before the standard `GTM-K3S8PSJ9` head script and include its body noscript fallback and `css/tracking-consent.css`. The compact, full-width bottom banner offers **Opt out** and **OK, got it** (acknowledgment), with stacked copy and side-by-side buttons on mobile. The controller enables tracking by default, remembers acknowledgments for 180 days, preserves opt-outs until explicitly reversed or site data is cleared, honors Global Privacy Control, and provides withdrawal through the shared footer's **Cookie preferences** button.

The maintained GTM package is `gtm/myprospects-container.json`; `npm run build:gtm` synchronizes the canonical consent JS/template and pixel HTML. GA4 `G-VH43PH567B` is initialized only through that package, once per page load, with analytics consent required and an exact production HTTPS host gate. The old direct `G-SQY7W3M8FR` installation is removed from the HTML. Page-location query strings/fragments are excluded, referrer values are reduced to origins, and advertising consent/signals remain disabled.

The tracking scope includes Google Analytics and visitor identification across the 18 pages with GTM on the production HTTPS host. The controller's `identityTrackingEnabled = true` gate still requires an allowed state, which is denied for saved opt-outs, GPC, or unreadable preferences. Sitelytics at `api.sitelytics.tech` receives activity, names, emails, Contact messages, Trial notes and copied text; partner tracking at `ce.lijit.com` and `pxdrop.lijit.com` may receive browser/IP identifiers and site activity. A bounded probe observed image/script destinations respectively but blocked both loads; it did not establish copied-text or form-value transmission to the partners. The banner identifies both purposes and links the complete recipient notice.

Preferences retain `myprospects-tracking-consent-v2` (schema version `2`). Existing v2 and legacy v1 rejections remain denied even after their old expiry dates. Acknowledgment expiry resurfaces the notice without changing tracking. Reopening Cookie preferences after an opt-out labels the enabling action **Allow tracking**. If preferences cannot be read, tracking stays denied until explicitly allowed for that visit. A failed opt-out write falls back to session storage or, if both storage APIs fail, a `myprospects_opt_out=1` URL flag before refreshing, carried through internal links; explicit allowance clears fallback markers. Retain GPC, acknowledgment expiry, persistent withdrawal, and the vendor consent-required attribute. When applied consent changes from granted to denied, the controller first updates SDK consent, subscribers, the data layer, and expiry scheduling, then refreshes if the matching pixel SDK is loaded. The refresh unloads independent partner code and restarts denied; SDK denial alone cannot stop a partner script that already executed. Withdrawal cannot retract sent data or control recipient processing. Current Contact and Trial forms have no dedicated password or payment credential fields; keep those excluded from tracking and retain the reviewed field-mask limits. Our GA4 configuration sends no form values; downstream vendor forwarding is not established.

Native GTM workspace `2` is the configuration counterpart to the maintained package. Reconcile its configuration before publishing, then verify production default-on startup, existing and new opt-outs, explicit re-enabling, GPC, storage failures, vendor/partner requests, the production GA4 page view, and new-property ingestion. Site deployment and container publication are separate release steps. Local tests do not prove production collection or every downstream vendor action. See README.md for maintenance details.

## Content Guardrails

- Do not publish testimonials, customer logos, performance outcomes, competitor pricing, or compliance certifications without explicit approval and evidence.
- Do not expose webhook URLs, CRM endpoints, or server credentials in front-end source.
- Keep outcome playbooks labelled as illustrative until customer proof is approved.
- Describe Local Sphere as the parent product relationship and marketing/activation capability without adding unverified technical or data claims.
- Keep images text-free, without baked-in cards, hard rectangular edges, or shadows; interface labels should remain HTML/CSS for accessibility.
