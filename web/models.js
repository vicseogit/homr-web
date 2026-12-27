// The models: which file does which part of the work, where it is, and that it is the very file named here.
//
// models.json: { models: { <role>: { file, version, size, sha256, at, parts, pair? } } }
//   role   segment | encoder | decoder | numbers | relations | pieces
//   at     the folders with the parts, the first is asked first, the next when it does not answer; each model has its own,
//          so one can be replaced and the rest stay where they are
//   pair   the encoder and the decoder were trained together and are replaced together: both must name the same pair
//
// A file is put together from its parts, its SHA-256 is compared with the one here, and only then is it used and kept
// (Cache Storage, by the hash). A kept file is checked again each time. Files no longer named here are thrown away.
export const ROLES = ['segment', 'encoder', 'decoder', 'numbers', 'relations', 'pieces'];
// What homr calls its files begins with these; the rest of the name (a version) does not matter here.
const NAMES = [['segnet', 'segment'], ['encoder', 'encoder'], ['decoder', 'decoder'], ['numbers', 'numbers'], ['staff_relations', 'relations'], ['staff_pieces', 'pieces']];
export const roleOf = (name) => NAMES.find(([start]) => name.startsWith(start))?.[1];

export class Refused extends Error { constructor(code, message) { super(message); this.code = code; } }

// What is wrong with a list, or null.
export function wrong(list) {
  const models = list?.models || {};
  for (const role of ROLES) {
    const m = models[role];
    if (!m) return `no model for ${role}`;
    if (!/^[0-9a-f]{64}$/.test(m.sha256 || '')) return `${role}: no SHA-256`;
    if (!(m.size > 0) || !Array.isArray(m.at) || !m.at.length || !m.parts?.length || !m.at.every((a) => /^(https:\/\/|http:\/\/localhost:).+\/$/.test(a))) return `${role}: size, at or parts`;
  }
  if (!models.encoder.pair || models.encoder.pair !== models.decoder.pair) return 'the encoder and the decoder are not a pair';
  return null;
}

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
const KEEP = 'homr-models';
const keyOf = (m) => new URL(`kept/${m.sha256}`, import.meta.url).href;
const shelf = () => caches.open(KEEP).catch(() => null); // a private window may have none

export async function openList(url, onProgress = () => {}) {
  const res = await fetch(url, { cache: 'no-cache' }).catch(() => null);
  if (!res?.ok) throw new Refused('network', 'models.json');
  const list = await res.json(), bad = wrong(list);
  if (bad) throw new Refused('model', bad);
  const all = Object.values(list.models), total = all.reduce((n, m) => n + m.size, 0);
  let loaded = 0, coming = false;
  const count = (n) => { loaded += n; if (coming) onProgress(loaded, total); };

  const box = await shelf(), wanted = new Set(all.map(keyOf));
  if (box) for (const old of await box.keys()) if (!wanted.has(old.url)) await box.delete(old);

  async function fetched(m) {
    coming = true;
    const bytes = new Uint8Array(m.size); let at = 0;
    for (const part of m.parts) {
      const from = at;
      for (let turn = 0; ; turn++) { // a part that did not come is asked for once more, elsewhere if there is an elsewhere
        try {
          const got = await fetch(m.at[turn % m.at.length] + part, { credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (!got.ok) throw new Error(String(got.status));
          for (const reader = got.body.getReader(); ;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (at + value.length > m.size) throw new Refused('model', `${m.file} is longer than it should be`);
            bytes.set(value, at); at += value.length; count(value.length);
          }
          break;
        } catch (e) {
          if (e instanceof Refused) throw e;
          if (turn) throw new Refused('network', `${part}: ${e.message}`);
          count(from - at); at = from;
          await new Promise((go) => setTimeout(go, 700));
        }
      }
    }
    return at === m.size ? bytes : bytes.subarray(0, at);
  }

  // The bytes of the model for a role: the kept ones, or from the net.
  return async function open(role) {
    const m = list.models[role], key = keyOf(m);
    const kept = box && await box.match(key);
    if (kept) {
      const bytes = new Uint8Array(await kept.arrayBuffer());
      if (await sha256(bytes) === m.sha256) { count(bytes.length); return bytes; }
      await box.delete(key);
    }
    const bytes = await fetched(m);
    if (await sha256(bytes) !== m.sha256) throw new Refused('model', `${m.file} is not the file it should be`);
    if (box) await box.put(key, new Response(bytes.slice())).catch(() => {}); // no room: it comes from the net next time
    return bytes;
  };
}
