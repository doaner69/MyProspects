// Privacy requests share Local Sphere's list. Never fall back to the lead database.
function resolveOptOutDatabaseUrl(env) {
  const key = env.VERCEL_ENV === 'production' ? 'OPT_OUT_DATABASE_URL' : 'OPT_OUT_DATABASE_URL_PREVIEW';
  const url = env[key]?.trim();
  if (!url) throw new Error('Opt-out database is not configured.');
  return url;
}

let defaultStorePromise;

function decodePayload(body, contentType = '') {
  if (typeof body === 'string') {
    if (body.length > 4096) return null;
    if (contentType.split(';')[0].trim().toLowerCase() === 'application/json') {
      try { body = JSON.parse(body); } catch { return null; }
    } else {
      body = new URLSearchParams(body);
    }
  }
  if (body instanceof URLSearchParams) {
    if (body.getAll('email').length !== 1 || body.getAll('source').length !== 1) return null;
    body = { email: body.get('email'), source: body.get('source') };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body;
}

function parsePayload(body) {
  if (!body) return null;
  if (typeof body.email !== 'string' || !['general', 'ccpa'].includes(body.source)) return null;
  const email = body.email.trim().toLowerCase();
  const [local = '', domain = ''] = email.split('@');
  if (
    email.length > 254 || local.length > 64 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/.test(email) ||
    local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
    !domain.includes('.') ||
    domain.split('.').some(label => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))
  ) return null;
  return { email, source: body.source };
}

function createOptOutStore(sql) {
  return async function saveOptOut(email) {
    const rows = await sql`
      INSERT INTO public.local_sphere_opt_outs (email)
      VALUES (${email})
      ON CONFLICT DO NOTHING
      RETURNING true
    `;
    return rows.length > 0;
  };
}

async function saveOptOut(email) {
  if (!defaultStorePromise) {
    defaultStorePromise = import('@neondatabase/serverless')
      .then(({ neon }) => createOptOutStore(neon(resolveOptOutDatabaseUrl(process.env))))
      .catch(error => {
        defaultStorePromise = undefined;
        throw error;
      });
  }
  return (await defaultStorePromise)(email);
}

function resolveOptOutWebhook(env) {
  const key = env.VERCEL_ENV === 'production'
    ? 'SLACK_OPT_OUT_WEBHOOK_URL'
    : 'SLACK_OPT_OUT_WEBHOOK_URL_PREVIEW';
  const value = env[key]?.trim();
  if (!value || value === '""' || value === "''") return undefined;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'hooks.slack.com' ||
    !url.pathname.startsWith('/services/') || url.username || url.password) {
    throw new Error('Invalid opt-out notification configuration.');
  }
  return url.toString();
}

function buildOptOutMessage(notice) {
  const label = notice.source === 'ccpa' ? 'California (CCPA)' : 'General';
  const type = notice.isNew ? 'New request' : 'Repeat request';
  return {
    text: `${notice.isTest ? '[TEST] ' : ''}MyProspects opt-out — ${label} — ${type}. Check the shared Local Sphere opt-out list for processing.`,
  };
}

async function notifyOptOut(notice, options = {}) {
  const webhook = resolveOptOutWebhook(options.env ?? process.env);
  if (!webhook) return { status: 'skipped' };
  const response = await (options.fetcher ?? fetch)(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildOptOutMessage(notice)),
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error('Opt-out notification failed.');
  return { status: 'sent' };
}

function receiptHtml(status, source) {
  const ccpa = source === 'ccpa';
  const formPath = ccpa ? '/ccpa-optout' : '/optout';
  const heading = status === 'received'
    ? `${ccpa ? 'CCPA opt-out' : 'Opt-out'} request received`
    : status === 'invalid' ? 'Review your opt-out request' : 'We couldn’t save your request';
  const detail = status === 'received'
    ? 'We’ve recorded your request for processing. You don’t need to submit it again for this address.'
    : status === 'invalid'
      ? 'Return to the form and enter one valid email address.'
      : 'Please try again or email <a href="mailto:privacy@localsphere.com">privacy@localsphere.com</a> for help.';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${heading} — MyProspects</title>
<style>body{margin:0;background:#f6fbff;color:#07162e;font:1rem/1.65 system-ui,sans-serif}main{max-width:44rem;margin:10vh auto;padding:2rem}h1{font-size:clamp(1.75rem,5vw,2.5rem);line-height:1.2}a{color:#0065cf;text-underline-offset:3px}nav{display:flex;gap:1rem;flex-wrap:wrap;margin-top:2rem}.brand{font-weight:800;letter-spacing:.03em}a:focus-visible{outline:3px solid #0675e8;outline-offset:4px}</style></head>
<body><main><a class="brand" href="/">MyProspects</a><h1>${heading}</h1><p role="${status === 'received' ? 'status' : 'alert'}">${detail}</p>
${status === 'received' ? '<p>Browser settings can be updated separately on the opt-out page when JavaScript is enabled.</p>' : ''}
<nav aria-label="Privacy links"><a href="${formPath}">${status === 'received' ? 'Return to opt-out page' : 'Try again'}</a><a href="/privacy-choices">Your privacy choices</a><a href="/privacy-policy">Privacy Policy</a></nav></main></body></html>`;
}

function createHandler(dependencies = {}) {
  const persist = dependencies.saveOptOut ?? saveOptOut;
  const notify = dependencies.notifyOptOut ?? notifyOptOut;
  const logger = dependencies.logger ?? console;

  return async function handler(req, res) {
    const json = /\bapplication\/json\b/i.test(req.headers?.accept ?? '');
    const reply = (code, status, source) => {
      res.statusCode = code;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', json ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8');
      if (!json) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      res.end(json ? JSON.stringify({ status }) : receiptHtml(status, source));
    };
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(405, 'invalid');
    }

    const body = decodePayload(req.body, req.headers?.['content-type']);
    const payload = parsePayload(body);
    if (!payload) return reply(400, 'invalid', body?.source);

    let isNew;
    try {
      isNew = await persist(payload.email);
    } catch {
      // Database exceptions may include an address or connection credentials.
      logger.warn?.('MyProspects opt-out persistence failed.');
      return reply(503, 'unavailable', payload.source);
    }
    try {
      await notify({ source: payload.source, isNew: Boolean(isNew), isTest: payload.email.endsWith('@example.com') });
    } catch {
      // A saved request remains valid when its optional notification fails.
      logger.warn?.('MyProspects opt-out notification failed.');
    }
    return reply(200, 'received', payload.source);
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.resolveOptOutDatabaseUrl = resolveOptOutDatabaseUrl;
module.exports.createOptOutStore = createOptOutStore;
module.exports.notifyOptOut = notifyOptOut;
module.exports.resolveOptOutWebhook = resolveOptOutWebhook;
module.exports.buildOptOutMessage = buildOptOutMessage;
