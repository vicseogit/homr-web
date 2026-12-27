// Reads pages in a headless Chrome with a clean profile, through the frame, the way a site uses it.
//   node tools/run.mjs <address of the reader page> <folder for the MusicXML> <page.png> ...      needs puppeteer-core and Chrome
// KEEP=<folder> keeps the profile (the models are taken from it next time); CHROME=<path to chrome>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';
const puppeteer = createRequire(join(process.cwd(), 'x.js'))('puppeteer-core');
const [address, out, ...pages] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu'], ...(process.env.KEEP && { userDataDir: process.env.KEEP }) });
try {
  const p = await b.newPage();
  p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 500)));
  p.on('pageerror', (e) => console.log('page error:', e.message));
  p.on('requestfailed', (r) => console.log('request failed:', r.url().slice(0, 160), r.failure()?.errorText));
  await p.goto(new URL('/blank', address).href).catch(() => {});
  const t = Date.now();
  await p.evaluate((src) => {
    window.got = []; window.wait = [];
    window.addEventListener('message', ({ data }) => { if (data?.homr === 'progress') { window.bytes = data; return; } window.got.push(data); window.wait.splice(0).forEach((f) => f()); });
    window.until = async (test, ms = 90000) => {
      for (const end = Date.now() + ms; ;) {
        const m = window.got.find(test); if (m) return m;
        if (Date.now() > end) return { homr: 'fail', id: null, code: 'silent', message: JSON.stringify(window.bytes || null) };
        await new Promise((f) => { window.wait.push(f); setTimeout(f, 1000); });
      }
    };
    const f = window.frame = document.createElement('iframe'); f.src = src; document.body.append(f);
  }, address);
  console.log('hello', JSON.stringify(await p.evaluate(() => window.until((m) => m.homr === 'hello'))));
  const first = await p.evaluate(() => { window.frame.contentWindow.postMessage({ homr: 'start' }, location.origin); return window.until((m) => m.homr === 'ready' || m.homr === 'fail'); });
  console.log(JSON.stringify(first), `${Date.now() - t} ms`, 'downloaded', JSON.stringify(await p.evaluate(() => window.bytes || null)));
  if (first.homr === 'ready') for (const page of pages) {
    const id = basename(page), m = await p.evaluate(async (id, b64) => {
      const image = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      window.frame.contentWindow.postMessage({ homr: 'read', id, image }, location.origin, [image]);
      return window.until((x) => x.id === id || (x.homr === 'fail' && x.id === null));
    }, id, readFileSync(page).toString('base64'));
    if (m.homr === 'done') writeFileSync(join(out, id.replace(/\.\w+$/, '.musicxml')), m.xml);
    console.log(id, m.homr, m.ms || `${m.code}: ${m.message}`);
  }
} catch (e) { console.log('ERR', e.message.slice(0, 1000)); } finally { await b.close(); }
