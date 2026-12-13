// Opens the Scheduler in a headless browser as a preview (sample data, nothing saved or sent),
// so the page can be checked without touching real data. Nothing here reaches MISMO except a
// read of the shared Back helper, which is tested as it is live.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HOST = 'http://sched.test/scheduler/';

/* Playwright's own browser if it is installed, otherwise the machine's Chrome or Chromium */
async function launch() {
  try { return await chromium.launch(); } catch (e) {
    for (const p of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean)) {
      if (fs.existsSync(p)) return chromium.launch({ executablePath: p });
    }
    throw e;
  }
}

/* opts.live: the page as it runs on resources.mismo.org (not the preview), with a pretend
   sign-in and opts.relay(method, path, body) answering for the save relay. Nothing real is
   reached. opts.clock: Playwright's pretend clock, so minutes can pass in a moment. */
const LIVE = 'https://resources.mismo.org/scheduler/';
const RELAY = 'https://rgvdi67cg27o5kcmiytcqbqnrm0hmztx.lambda-url.us-east-1.on.aws/';
const FAKE_SESSION = (who = ['vrios@mismo.org', 'Vanessa Rios']) => `window.ResourcesSession = {
  current: function () { return { email: '${who[0]}', name: '${who[1]}' }; },
  token: function () { return 'test-token'; }, canEdit: function () { return true; },
  requireAccess: function () { return Promise.resolve(); }, signIn: function () { return Promise.resolve(); } };`;

async function open(opts = {}) {
  const browser = opts.browser || await launch();
  const viewport = { width: opts.w || 1440, height: opts.h || 900 };
  /* opts.context: the page gets its own browser context (the accessibility scan needs one) */
  const page = opts.context ? await (await browser.newContext({ viewport })).newPage() : await browser.newPage({ viewport });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  /* anything the page safety list (Content-Security-Policy, CN-234) blocked */
  const csp = [];
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  /* TEST_CLOCK (CN-290): run every check with the page's clock on another date (the last day of a month,
     Dec 31) to prove no check depends on today's date: npm run test:dates */
  if (opts.clock) await page.clock.install({ time: opts.clock });
  else if (process.env.TEST_CLOCK) await page.clock.install({ time: Date.parse(process.env.TEST_CLOCK) });
  const base = opts.live ? LIVE : HOST;
  await page.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('/assets/back.js')) return r.fulfill({ contentType: 'application/javascript', body: await backJs() });
    if (opts.live && u.includes('/assets/session.js')) return r.fulfill({ contentType: 'application/javascript', body: FAKE_SESSION(opts.who) });
    if (opts.live && u.startsWith(RELAY)) {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
      const req = r.request(), body = req.postData() ? JSON.parse(req.postData()) : null;
      const a = await opts.relay(req.method(), '/' + u.slice(RELAY.length).split('?')[0], body);
      return r.fulfill({ status: a.status || 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(a.body || {}) });
    }
    if (u.startsWith(base)) {
      const f = u.slice(base.length).split(/[?#]/)[0] || 'index.html';
      const file = path.join(ROOT, f);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return r.fulfill({ status: 404, body: '' });
      const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html';
      return r.fulfill({ body: fs.readFileSync(file), contentType: type });
    }
    return r.abort();
  });
  await page.goto(base + (opts.path || '') + (opts.hash || ''));
  await page.waitForTimeout(opts.settle || 2500);
  return { browser, page, errs, csp, close: () => opts.context ? page.context().close() : opts.browser ? page.close() : browser.close() };
}

/* The shared Back-button helper (resources.mismo.org/assets/back.js) is tested as it is live:
   MISMO_BACK can point at a local copy instead (for trying a change before it is published). */
let BACK = null;
async function backJs() {
  if (BACK !== null) return BACK;
  try {
    if (process.env.MISMO_BACK) BACK = fs.readFileSync(process.env.MISMO_BACK, 'utf8');
    else { const r = await fetch('https://resources.mismo.org/assets/back.js'); BACK = r.ok ? await r.text() : ''; }
  } catch (e) { BACK = ''; }
  return BACK;
}

module.exports = { open, launch, ROOT };
