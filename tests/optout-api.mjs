import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const optout = require('../api/optout.js');
const warnings = [];
const logger = { warn(message) { warnings.push(message); } };

async function invoke(handler, { method = 'POST', body = { email: 'Person@Example.com', source: 'general' }, json = true, contentType = 'application/x-www-form-urlencoded' } = {}) {
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(value) { this.rawBody = value; this.body = json ? JSON.parse(value) : value; },
  };
  await handler({ method, body, headers: { accept: json ? 'application/json' : 'text/html', 'content-type': contentType } }, res);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.headers['Referrer-Policy'], 'no-referrer');
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  return res;
}

const saved = new Set();
const submissions = [];
const notifications = [];
const handler = optout.createHandler({
  saveOptOut: async email => {
    submissions.push(email);
    const isNew = !saved.has(email);
    saved.add(email);
    return isNew;
  },
  notifyOptOut: async notice => { notifications.push(notice); },
  logger,
});

for (const method of ['GET', 'PUT', 'DELETE']) {
  const result = await invoke(handler, { method });
  assert.equal(result.statusCode, 405);
  assert.equal(result.headers.Allow, 'POST');
  assert.deepEqual(result.body, { status: 'invalid' });
}

const invalidEmails = [
  '', 'invalid', 'person@localhost', 'person@.example.com', 'person@example..com',
  'person@-example.com', 'person@example-.com', '.person@example.com',
  'person.@example.com', 'per..son@example.com', 'person@example.com\nBcc: other@example.com',
  'pérson@example.com', 'person@example.com,other@example.com',
  `${'a'.repeat(65)}@example.com`, `person@${'a'.repeat(64)}.com`,
  `person@${Array(5).fill('a'.repeat(55)).join('.')}.com`,
];
for (const email of invalidEmails) {
  const result = await invoke(handler, { body: { email, source: 'ccpa' } });
  assert.equal(result.statusCode, 400, `reject invalid email ${JSON.stringify(email)}`);
  assert.deepEqual(result.body, { status: 'invalid' });
}
for (const body of [
  null, [], true, 42, {}, { email: ['person@example.com'], source: 'general' },
  { email: 'person@example.com' }, { email: 'person@example.com', source: ['ccpa'] },
  { email: 'person@example.com', source: 'unrecognized' },
  'email=one%40example.com&email=two%40example.com&source=general',
  'email=one%40example.com&source=general&source=ccpa',
  'x'.repeat(4097),
]) {
  const result = await invoke(handler, { body });
  assert.equal(result.statusCode, 400);
}
for (const body of ['{invalid', '[]', 'null', 'true', '42', '"text"']) {
  const result = await invoke(handler, { body, contentType: 'application/json' });
  assert.equal(result.statusCode, 400);
}
assert.equal(submissions.length, 0, 'invalid requests must not reach the database');
assert.equal(notifications.length, 0, 'invalid requests must not trigger notifications');

let result = await invoke(handler, { body: 'email=%20Person%40Example.com%20&source=ccpa' });
assert.equal(result.statusCode, 200);
assert.deepEqual(result.body, { status: 'received' });
assert.deepEqual(submissions, ['person@example.com']);
assert.deepEqual(notifications, [{ source: 'ccpa', isNew: true, isTest: true }]);

result = await invoke(handler);
assert.equal(result.statusCode, 200);
assert.deepEqual(result.body, { status: 'received' }, 'repeat requests get the same receipt');
assert.equal(saved.size, 1, 'case variants match the same suppression address');
assert.deepEqual(notifications[1], { source: 'general', isNew: false, isTest: true });
result = await invoke(handler, { body: JSON.stringify({ email: 'person@business.example', source: 'general' }), contentType: 'application/json; charset=utf-8' });
assert.equal(result.statusCode, 200);
assert.equal(notifications.at(-1).isTest, false);
assert.ok(notifications.every(notice => Object.keys(notice).sort().join(',') === 'isNew,isTest,source'), 'notifications contain only flags and the form source');

for (const source of ['general', 'ccpa']) {
  result = await invoke(handler, { body: { email: 'private@example.com', source }, json: false });
  assert.equal(result.statusCode, 200);
  assert.match(result.headers['Content-Type'], /^text\/html/);
  assert.match(result.headers['Content-Security-Policy'], /default-src 'none'/);
  assert.match(result.body, /<html lang="en">/);
  assert.match(result.body, /request received/);
  assert.match(result.body, new RegExp(`href="/${source === 'ccpa' ? 'ccpa-optout' : 'optout'}"`));
  assert.match(result.body, /href="\/privacy-choices"/);
  assert.doesNotMatch(result.body, /private@example\.com|<script|<iframe|https?:\/\//i);

  result = await invoke(handler, { body: { email: 'bad', source }, json: false });
  assert.equal(result.statusCode, 400);
  assert.match(result.body, /Review your opt-out request/);
  assert.match(result.body, new RegExp(`href="/${source === 'ccpa' ? 'ccpa-optout' : 'optout'}"`));
  assert.doesNotMatch(result.body, /request received/);
}

let failureNotifications = 0;
const unavailable = optout.createHandler({
  saveOptOut: async () => { throw new Error('private@example.com DATABASE_SECRET'); },
  notifyOptOut: async () => { failureNotifications++; }, logger,
});
for (const json of [true, false]) {
  result = await invoke(unavailable, { json, body: { email: 'private@example.com', source: 'ccpa' } });
  assert.equal(result.statusCode, 503);
  assert.doesNotMatch(result.rawBody, /private@example\.com|DATABASE_SECRET/);
  if (json) assert.deepEqual(result.body, { status: 'unavailable' });
  else {
    assert.match(result.body, /mailto:privacy@localsphere.com/);
    assert.match(result.body, /href="\/ccpa-optout"/);
  }
}
assert.equal(failureNotifications, 0);
const failedNotification = optout.createHandler({
  saveOptOut: async () => true,
  notifyOptOut: async () => { throw new Error('WEBHOOK_SECRET'); }, logger,
});
result = await invoke(failedNotification);
assert.equal(result.statusCode, 200, 'notification failures must preserve a saved receipt');
assert.deepEqual(result.body, { status: 'received' });
assert.doesNotMatch(JSON.stringify(warnings), /private@example\.com|DATABASE_SECRET|WEBHOOK_SECRET/);

const db = { OPT_OUT_DATABASE_URL: 'shared-production', OPT_OUT_DATABASE_URL_PREVIEW: 'isolated-preview' };
assert.equal(optout.resolveOptOutDatabaseUrl({ ...db, VERCEL_ENV: 'production' }), 'shared-production');
assert.equal(optout.resolveOptOutDatabaseUrl({ ...db, VERCEL_ENV: 'preview' }), 'isolated-preview');
assert.equal(optout.resolveOptOutDatabaseUrl(db), 'isolated-preview');
assert.throws(() => optout.resolveOptOutDatabaseUrl({ OPT_OUT_DATABASE_URL: 'live', DATABASE_URL: 'leads' }));
assert.throws(() => optout.resolveOptOutDatabaseUrl({ VERCEL_ENV: 'production', NEON_DATABASE_URL: 'leads', OPT_OUT_DATABASE_URL_PREVIEW: 'preview' }));

const queries = [];
const store = optout.createOptOutStore(async (parts, ...values) => {
  queries.push({ text: parts.join('?'), values });
  return queries.length === 1 ? [{ '?column?': true }] : [];
});
assert.equal(await store('person@example.com'), true);
assert.equal(await store('person@example.com'), false);
assert.equal(queries.length, 2);
for (const query of queries) {
  assert.match(query.text, /INSERT INTO public\.local_sphere_opt_outs \(email\)/);
  assert.match(query.text, /ON CONFLICT DO NOTHING/);
  assert.deepEqual(query.values, ['person@example.com']);
  assert.doesNotMatch(query.text, /UPDATE|DELETE|CREATE|myprospects_leads|requested_at|processed_at/i);
  assert.doesNotMatch(query.text, /person@example\.com/, 'addresses must be SQL parameters');
}

const productionWebhook = 'https://hooks.slack.com/services/test/production/secret';
const previewWebhook = 'https://hooks.slack.com/services/test/preview/secret';
const env = { SLACK_OPT_OUT_WEBHOOK_URL: productionWebhook, SLACK_OPT_OUT_WEBHOOK_URL_PREVIEW: previewWebhook, SLACK_WEBHOOK_URL: 'https://hooks.slack.com/services/lead/secret', SLACK_WEBHOOK_URL_PREVIEW: 'https://hooks.slack.com/services/lead/preview' };
assert.equal(optout.resolveOptOutWebhook({ ...env, VERCEL_ENV: 'production' }), productionWebhook);
assert.equal(optout.resolveOptOutWebhook({ ...env, VERCEL_ENV: 'preview' }), previewWebhook);
assert.equal(optout.resolveOptOutWebhook({ ...env, VERCEL_ENV: 'development' }), previewWebhook);
assert.equal(optout.resolveOptOutWebhook({ SLACK_OPT_OUT_WEBHOOK_URL: productionWebhook, VERCEL_ENV: 'preview' }), undefined, 'preview must not fall back to production');
assert.equal(optout.resolveOptOutWebhook({ SLACK_WEBHOOK_URL: productionWebhook, VERCEL_ENV: 'production' }), undefined, 'lead webhook must not receive opt-out alerts');
for (const webhook of ['https://attacker.example/services/test', 'http://hooks.slack.com/services/test', 'https://hooks.slack.com/not-a-webhook', 'https://user:secret@hooks.slack.com/services/test']) {
  assert.throws(() => optout.resolveOptOutWebhook({ VERCEL_ENV: 'production', SLACK_OPT_OUT_WEBHOOK_URL: webhook }));
}
let fetchCount = 0;
assert.deepEqual(await optout.notifyOptOut({}, { env: {}, fetcher: () => { fetchCount++; } }), { status: 'skipped' });
assert.equal(fetchCount, 0);
const notice = { source: 'ccpa', isNew: false, isTest: true, email: 'private@example.com' };
await optout.notifyOptOut(notice, {
  env: { ...env, VERCEL_ENV: 'production' },
  fetcher: async (url, options) => {
    assert.equal(url, productionWebhook);
    assert.equal(options.method, 'POST');
    assert.ok(options.signal instanceof AbortSignal);
    assert.match(options.body, /\[TEST\].*California \(CCPA\).*Repeat request/);
    assert.doesNotMatch(options.body, /private@example\.com|secret|user.agent/i);
    return { ok: true };
  },
});
await assert.rejects(() => optout.notifyOptOut(notice, { env, fetcher: async () => ({ ok: false, status: 500, text: () => { throw new Error('should not read webhook response'); } }) }), /^Error: Opt-out notification failed\.$/);
assert.match(optout.buildOptOutMessage({ source: 'general', isNew: true, isTest: false }).text, /General.*New request/);

console.log('optout-api: validation, native receipts, duplicate handling, persistence isolation, safe failures, and private notification delivery validated');
