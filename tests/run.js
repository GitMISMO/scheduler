// Scheduler page checks. Run with:  npm test   (or: node tests/run.js [part of a check's name])
// Every check opens the page as a preview with its sample data, so nothing real is read,
// saved or sent. The run fails (exit code 1) if any check fails.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { open, launch, ROOT } = require('./harness');

const results = [];
const only = process.argv.slice(2);
async function check(name, fn) {
  if (only.length && !only.some(o => name.toLowerCase().includes(o.toLowerCase()))) return;
  try { await fn(); results.push({ name, ok: true }); console.log('  PASS  ' + name); }
  catch (e) { results.push({ name, ok: false }); console.log('  FAIL  ' + name + '\n        ' + String(e.message).split('\n').join('\n        ')); }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = errs => expect(!errs.length, 'Page errors:\n' + errs.join('\n'));

(async () => {
  const browser = await launch();
  const opts = o => Object.assign({ browser }, o || {});

  /* 1. Every script reads as valid JavaScript */
  await check('Every script parses', async () => {
    const bad = [];
    for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.js'))) {
      try { new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }); } catch (e) { bad.push(f + ': ' + e.message); }
    }
    for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g; let m, i = 0;
      while ((m = re.exec(html))) { i++; try { new vm.Script(m[2], { filename: f + ' script ' + i }); } catch (e) { bad.push(f + ' script ' + i + ': ' + e.message); } }
    }
    expect(!bad.length, bad.join('\n'));
  });

  /* 2. Every page in the left menu, and Help, opens with no errors */
  await check('Every page opens without errors', async () => {
    const s = await open(opts());
    for (const tab of ['stats', 'health', 'help', 'dash']) {
      await s.page.click('[data-hq="' + tab + '"]'); await s.page.waitForTimeout(600);
      const cur = await s.page.evaluate(() => [...document.querySelectorAll('[data-hq][aria-current]')].map(b => b.dataset.hq).join(','));
      expect(cur === tab, tab + ' did not become the marked page (aria-current on ' + cur + ')');
    }
    noErrors(s.errs); await s.close();
  });

  /* 3. The browser's Back button (CN-033, Nov 25, 2026): the shared /assets/back.js, loaded
        right after session.js; the page adds no history steps of its own */
  await check('Back helper is loaded the shared way', async () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(/session\.js[^\n]*\n<script src="\/assets\/back\.js"><\/script>/.test(html), 'index.html should load /assets/back.js on the line right after session.js');
    expect(!fs.existsSync(path.join(ROOT, 'back.js')), 'back.js must not be copied into this repository');
    for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.js')))
      expect(!/history\.pushState/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + ' adds its own history.pushState');
  });

  await check('Back button: closes the panel or dialog, then returns to the last page', async () => {
    const s = await open(opts());
    const state = () => s.page.evaluate(() => ({
      tab: (document.querySelector('[data-hq][aria-current]') || {}).dataset?.hq || '',
      pane: !!document.querySelector('#pane.on'), dlg: document.querySelectorAll('.scrim').length,
      hash: location.hash, helper: !!window.MismoBack }));
    expect((await state()).helper, 'the shared Back helper (/assets/back.js) did not load');
    const go = async tab => { await s.page.click('[data-hq="' + tab + '"]'); await s.page.waitForTimeout(700); };
    const back = async () => { await s.page.evaluate(() => history.back()); await s.page.waitForTimeout(900); };
    const start = (await state()).tab;
    expect(start === 'dash', 'the page should open on the Dashboard: ' + start);
    await go('stats'); await go('health');
    let st = await state(); expect(st.tab === 'health', 'System Health did not open: ' + JSON.stringify(st));
    await back(); st = await state(); expect(st.tab === 'stats', 'Back from System Health should land on Statistics: ' + JSON.stringify(st));
    await s.page.evaluate(() => history.forward()); await s.page.waitForTimeout(900);
    st = await state(); expect(st.tab === 'health', 'Forward should go to System Health again: ' + JSON.stringify(st));
    await back(); await back(); st = await state(); expect(st.tab === 'dash', 'Back twice should land on the Dashboard: ' + JSON.stringify(st));
    /* Help, outside the menu, is a page too */
    await go('help'); await back(); st = await state(); expect(st.tab === 'dash', 'Back from Help should land on the Dashboard: ' + JSON.stringify(st));
    /* a request in the panel: Back closes it and stays on the page */
    await go('stats'); await go('dash');
    await s.page.click('#app .row'); await s.page.waitForTimeout(800);
    expect((await state()).pane, 'a request did not open in the right-hand panel');
    await back(); st = await state();
    expect(!st.pane && st.tab === 'dash', 'Back should close the panel and stay on the Dashboard: ' + JSON.stringify(st));
    await back(); st = await state(); expect(st.tab === 'stats', 'Back after the panel should go to the page before: ' + JSON.stringify(st));
    /* closing the panel with its × leaves no step behind */
    await go('dash'); await s.page.click('#app .row'); await s.page.waitForTimeout(800);
    await s.page.click('#pane .pane-x'); await s.page.waitForTimeout(800);
    expect(!(await state()).pane, 'the × did not close the panel');
    await back(); st = await state(); expect(st.tab === 'stats' && !st.pane, 'after closing the panel with ×, Back should go straight to the page before: ' + JSON.stringify(st));
    /* a dialog over the panel: Back closes the dialog, then the panel */
    await go('dash'); await s.page.click('#app .row'); await s.page.waitForTimeout(800);
    const opened = await s.page.evaluate(() => { const b = [...document.querySelectorAll('#pane-b button')].find(x => /^Edit/.test(x.textContent.trim())); if (b) b.click(); return !!b; });
    await s.page.waitForTimeout(800);
    expect(opened && (await state()).dlg === 1, 'Edit details did not open a dialog');
    await back(); st = await state(); expect(st.dlg === 0 && st.pane, 'Back should close the dialog and leave the panel open: ' + JSON.stringify(st));
    await back(); st = await state(); expect(!st.pane && st.tab === 'dash', 'Back should then close the panel: ' + JSON.stringify(st));
    expect(st.hash === '', 'the address changed: ' + st.hash);
    noErrors(s.errs); await s.close();
  });

  /* 4. A link from an email or a Team HQ task (#r=<id>) still opens that request */
  await check('A #r= link opens the request, and closing it tidies the address', async () => {
    const s0 = await open(opts());
    const id = await s0.page.evaluate(() => (window.allReqs()[0] || {}).id); await s0.close();
    expect(id, 'the preview has no sample requests');
    const s = await open(opts({ hash: '#r=' + id }));
    expect(await s.page.evaluate(() => !!document.querySelector('#pane.on')), 'the #r= link did not open the request');
    await s.page.click('#pane .pane-x'); await s.page.waitForTimeout(600);
    expect(await s.page.evaluate(() => !document.querySelector('#pane.on') && location.hash === ''), 'closing the request did not close it and tidy the address');
    noErrors(s.errs); await s.close();
  });

  /* 5. GitHub's hourly limit (CN-117, Nov 29, 2026): the page as it runs live, against a pretend
        relay and clock. Re-reads are 2 minutes apart at most often (3 when left alone), none
        while the tab is hidden, one catch-up when it shows; a forced 429 keeps the change and
        saves it once the pause is over. */
  await check('GitHub limit: slower re-reads, and a 429 keeps the change and saves it after', async () => {
    const T0 = Date.UTC(2026, 10, 30, 15, 0);
    const files = {
      requests: { docs: { r1: { id: 'r1', title: 'Rate Limit Test', status: 'open', owner: 'vrios@mismo.org', ownerName: 'Vanessa Rios', duration: 30, slots: [], guests: [], internal: [], log: [], createdAt: T0 - 864e5, updatedAt: T0 - 864e5 } } },
      inbox: { docs: {} }, health: { lastRunAt: T0 - 60000 }
    };
    let sha = 1, limited = false, reads = [], writes = [];
    const relay = async (method, path, body) => {
      const m = /^\/scheduler\/data\/([^/]+)$/.exec(path);
      if (!m) return { status: 404, body: { error: 'NOT_FOUND' } };
      if (limited) return { status: 429, body: { error: 'RATE_LIMITED', message: 'API rate limit exceeded' } };
      const name = decodeURIComponent(m[1]);
      if (method === 'GET') { reads.push({ name }); return files[name] ? { body: { data: files[name], sha: 's' + sha } } : { status: 404, body: { error: 'NOT_FOUND' } }; }
      if (method === 'PUT') { writes.push(name); files[name] = body.content; sha++; return { body: { sha: 's' + sha } }; }
      return { status: 405 };
    };
    const s = await open(opts({ live: true, relay, clock: T0, settle: 100 }));
    const pass = async ms => { for (let t = 0; t < ms; t += 15000) { await s.page.clock.runFor(15000); await s.page.waitForTimeout(25); } await s.page.waitForTimeout(150); };
    await pass(30000);
    expect(await s.page.evaluate(() => window.__sched.saving().live && !!window.__sched.getReq('r1')), 'the live page did not load the pretend request');
    /* reads since a mark (the relay is answered here in real time, the page runs on its pretend clock) */
    const mark = () => reads.length;
    const count = (name, from) => reads.slice(from).filter(r => r.name === name).length;
    /* half an hour with nobody touching it: requests every 3 minutes, health every 15 */
    let t = mark(); await pass(30 * 60000);
    const rq = count('requests', t), hl = count('health', t);
    expect(rq >= 8 && rq <= 10, 'requests were read ' + rq + ' times in 30 minutes left alone (every 3 minutes is 10; the old 45-second timer was 40)');
    expect(hl <= 2, 'health was read ' + hl + ' times in 30 minutes (every 15 minutes or more)');
    /* hidden: nothing; showing again: one catch-up read */
    await s.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    t = mark(); await pass(10 * 60000);
    expect(count('requests', t) === 0 && count('inbox', t) === 0, 'the page read while its tab was hidden');
    t = mark();
    await s.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    await s.page.waitForTimeout(300);
    expect(count('requests', t) === 1, 'no single catch-up read when the tab showed again (' + count('requests', t) + ')');
    /* a forced 429 on a save */
    limited = true;
    await s.page.evaluate(() => { const r = JSON.parse(JSON.stringify(window.__sched.getReq('r1'))); r.title = 'Changed During the Limit'; window.__sched.put(r, 'Edited the details'); });
    await pass(15000);
    let st = await s.page.evaluate(() => Object.assign(window.__sched.saving(), { line: document.querySelector('#savestate') ? document.querySelector('#savestate').textContent : '' }));
    expect(st.paused, 'a 429 did not pause the relay calls');
    expect(st.pending.includes('r1'), 'the change was not kept on the page after the 429');
    expect(/save shortly/.test(st.line) && !/GitHub/.test(st.line), 'no quiet line saying it will save shortly (without naming GitHub): ' + st.line);
    expect(await s.page.evaluate(() => !document.querySelector('.toast:not([hidden])') && !document.querySelector('#app .notice.bad')), 'the limit put up a pop-up or red banner');
    expect(files.requests.docs.r1.title === 'Rate Limit Test', 'the change was saved during the limit?');
    const kept = await s.page.evaluate(() => !!localStorage.getItem('tools:scheduler:unsaved:vrios@mismo.org'));
    expect(kept, 'the change was not kept on this computer too');
    limited = false; t = mark();
    await pass(3 * 60000);
    expect(!writes.length && count('requests', t) === 0, 'the page called the relay during the 5-minute pause');
    await pass(3 * 60000);
    st = await s.page.evaluate(() => Object.assign(window.__sched.saving(), { line: document.querySelector('#savestate').textContent }));
    expect(files.requests.docs.r1.title === 'Changed During the Limit', 'the kept change was not saved after the pause');
    expect(!st.pending.length && /^Saved/.test(st.line), 'after the pause the page should say Saved: ' + st.line);
    noErrors(s.errs); await s.close();
  });

  /* 6. CN-120 (Nov 30, 2026): background problems go on System Health, never a pop-up or banner,
        and the System Health dot in the left menu is Jonna's only */
  await check('Background problems: on System Health only, dot only for Jonna', async () => {
    const T0 = Date.UTC(2026, 10, 30, 15, 0);
    const files = { requests: { docs: {} }, inbox: { docs: {} }, health: { lastRunAt: T0 - 60000, checks: { storage: { state: 'warn', msg: 'Nearly full.', since: T0 - 36e5 } } } };
    const relay = async (method, path) => {
      if (/\/poll\/ready$/.test(path)) return { status: 500, body: {} };
      const m = /^\/scheduler\/data\/([^/]+)$/.exec(path);
      if (!m) return { status: 500, body: { error: 'BROKEN' } };
      const name = decodeURIComponent(m[1]);
      return files[name] ? { body: { data: files[name], sha: 's1' } } : { status: 404, body: { error: 'NOT_FOUND' } };
    };
    for (const who of [['vrios@mismo.org', 'Vanessa Rios'], ['jcritchley@mismo.org', 'Jonna Critchley']]) {
      const s = await open(opts({ live: true, relay, clock: T0, who }));
      const st = await s.page.evaluate(() => ({ dot: getComputedStyle(document.getElementById('health-dot')).display, cls: document.getElementById('health-dot').className,
        loud: !!document.querySelector('.toast:not([hidden])') || !!document.querySelector('#app .notice.bad, #app .notice.warn') }));
      expect(!st.loud, who[1] + ' saw a pop-up or banner about a background problem');
      if (who[0].startsWith('jcritchley')) expect(st.dot !== 'none' && /warn|down/.test(st.cls), 'Jonna should see the System Health dot: ' + st.cls);
      else expect(st.dot === 'none', 'only Jonna sees the System Health dot, but ' + who[1] + ' did: ' + st.cls);
      const lines = await s.page.evaluate(() => window.__sched.healthRows().filter(r => r.state !== 'ok').map(r => r.label));
      expect(lines.includes('Guest Links') && lines.includes('Team HQ Staff List') && lines.includes('Data Storage'), 'System Health is missing a background problem: ' + lines.join(', '));
      noErrors(s.errs); await s.close();
    }
  });

  /* Page safety list (CN-234, Dec 6, 2026): each page carries a Content-Security-Policy naming the only places it
     may load code from or send data to, before any script runs; and nothing the page really uses is blocked by it. */
  const RELAY_HOST = 'https://rgvdi67cg27o5kcmiytcqbqnrm0hmztx.lambda-url.us-east-1.on.aws';
  await check('Page safety list (Content-Security-Policy) is on every page', async () => {
    for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i.exec(html);
      expect(m, f + ' has no page safety list (<meta http-equiv="Content-Security-Policy">)');
      const first = html.search(/<script\b/i);
      expect(first < 0 || m.index < first, f + ': the safety list must come before the first <script>');
      const dir = {};
      m[1].split(';').map(x => x.trim()).filter(Boolean).forEach(d => { const p = d.split(/\s+/); dir[p[0]] = p.slice(1); });
      for (const d of ['default-src', 'script-src', 'connect-src', 'object-src', 'base-uri', 'form-action'])
        expect(dir[d], f + ': the safety list is missing ' + d);
      expect(dir['default-src'].join(' ') === "'self'", f + ": default-src should be 'self' only");
      expect(!dir['script-src'].some(x => x === '*' || /^https?:$/.test(x) || /^https?:\/\//.test(x) || x === "'unsafe-eval'" || x === 'data:' || x === 'blob:'),
        f + ': script-src may load code only from this site: ' + dir['script-src'].join(' '));
      expect(dir['connect-src'].includes(RELAY_HOST), f + ': connect-src must name the save relay');
      expect(dir['connect-src'].every(x => x === "'self'" || x === RELAY_HOST), f + ': connect-src may send data only to this site and the save relay: ' + dir['connect-src'].join(' '));
      expect(dir['object-src'].join(' ') === "'none'", f + ": object-src should be 'none'");
    }
  });

  await check('Page safety list blocks nothing the pages use', async () => {
    const relay = async () => ({ status: 404, body: { error: 'NOT_FOUND' } });
    for (const o of [{}, { live: true, relay }, { path: 'respond.html' }]) {
      const s = await open(opts(o));
      if (!o.path) for (const tab of ['stats', 'health', 'help', 'dash']) { await s.page.click('[data-hq="' + tab + '"]'); await s.page.waitForTimeout(300); }
      const meta = await s.page.evaluate(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'));
      expect(meta, (o.path || 'index.html') + ' loaded without its safety list');
      expect(!s.csp.length, (o.path || 'index.html') + (o.live ? ' (signed in)' : '') + ' was blocked by its safety list:\n' + s.csp.join('\n'));
      await s.close();
    }
  });

  /* sched-errs: an error on a person's screen is written to data/page-errors.json (the robot turns it into the
     "Page Errors" line of the health report), once per 5 minutes, with no names or request text */
  await check('A page error is sent to the health report file, batched, with no personal details', async () => {
    const files = {}, puts = []; let sha = 1;
    const relay = async (method, p, body) => {
      const m = /^\/scheduler\/data\/([^/]+)$/.exec(p);
      if (!m) return { status: 404, body: { error: 'NOT_FOUND' } };
      const name = decodeURIComponent(m[1]);
      if (method === 'GET') return files[name] ? { body: { data: files[name], sha: 's' + sha } } : { status: 404, body: { error: 'NOT_FOUND' } };
      if (method === 'PUT') { if (name === 'page-errors') puts.push(body.content); files[name] = body.content; sha++; return { body: { sha: 's' + sha } }; }
      return { status: 405 };
    };
    const s = await open(opts({ live: true, relay, clock: '2026-11-10T15:00:00Z', settle: 100 }));
    await s.page.evaluate(() => { for (let i = 0; i < 2; i++) window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught Error: boom one', filename: 'https://resources.mismo.org/scheduler/scheduler.js', lineno: 12 })); window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise: Promise.resolve(), reason: new Error('boom two') })); });
    await s.page.waitForTimeout(300);
    expect(!puts.length, 'the error was sent at once instead of waiting for the 5-minute batch');
    for (let t = 0; t < 330000; t += 15000) { await s.page.clock.runFor(15000); await s.page.waitForTimeout(20); }
    await s.page.waitForTimeout(300);
    expect(puts.length === 1, 'expected one page-errors save, got ' + puts.length);
    const list = puts[0].errors, one = list.find(e => /boom one/.test(e.msg));
    expect(list.length === 2 && one && one.n === 2 && list.some(e => /boom two/.test(e.msg)), 'errors should be merged by text: ' + JSON.stringify(list));
    expect(!/vrios|Vanessa/i.test(JSON.stringify(list)), 'the report must hold no names or emails');
    await s.close();
  });

  /* sched-a11y: every page is scanned for accessibility problems (labels, contrast, keyboard use) with axe,
     and any problem fails the checks. A problem that can't be fixed yet is listed in A11Y_ACCEPTED with the reason. */
  await check('Accessibility scan: no problems on any page', async () => {
    const AxeBuilder = require('@axe-core/playwright').default;
    const A11Y_ACCEPTED = {};
    const bad = [];
    const scan = async (label, page) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      for (const v of r.violations) if (!A11Y_ACCEPTED[v.id]) bad.push(label + ': ' + v.id + ' (' + v.impact + ') ' + v.help + ' — ' + v.nodes.length + ' place(s), e.g. ' + v.nodes[0].target.join(' '));
    };
    for (const mode of ['light', 'dark']) {
      const s = await open(opts({ context: true }));
      await s.page.emulateMedia({ colorScheme: mode });
      if (mode === 'dark') await s.page.evaluate(() => { try { document.documentElement.setAttribute('data-theme', 'dark'); } catch (e) {} });
      for (const tab of ['dash', 'stats', 'health', 'help']) { await s.page.click('[data-hq="' + tab + '"]'); await s.page.waitForTimeout(500); await scan(mode + ' ' + tab, s.page); }
      await s.close();
    }
    const g = await open(opts({ path: 'respond.html', context: true })); await scan('respond.html', g.page); await g.close();
    expect(!bad.length, 'Accessibility problems:\n' + bad.join('\n'));
  });

  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' checks passed.');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
