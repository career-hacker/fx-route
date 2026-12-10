// Daily check: sends a Telegram message when a leg of the route turns favourable.
// Needs Node 20+. No dependencies.
import { readFile, writeFile } from 'node:fs/promises';

const ROUTE = (process.env.ROUTE || 'USD').toUpperCase() === 'EUR' ? 'EUR' : 'USD';
const GOOD = Number(process.env.GOOD_PERCENTILE || 75);   // "better than X% of the last 90 days"
const MIN_SWING = 1.5;                                    // legs that move less than this are ignored
const SYM = { USD: '$', EUR: '€' };
const C = ROUTE, c = SYM[C], word = C === 'USD' ? 'dollars' : 'euros';

const LEGS = [
  { id: 'rubkgs', name: 'Roubles → som', f: o => 1 / o.RUB, show: v => `1 ₽ = ${v.toFixed(4)} som` },
  { id: 'kgs' + C, name: `Som → ${word}`, f: o => o[C], show: v => `${c}1 = ${(1 / v).toFixed(2)} som` },
  { id: C + 'gbp', name: `${word[0].toUpperCase() + word.slice(1)} → pounds`, f: o => o.GBP / o[C], show: v => `£1 = ${c}${(1 / v).toFixed(4)}` },
  { id: 'rubgbp', name: 'Whole route, roubles → pounds', f: o => o.GBP / o.RUB, show: v => `£1 = ₽${(1 / v).toFixed(2)}` },
];

export function pivot(rows) {
  const m = new Map();
  for (const x of rows) {
    if (!m.has(x.date)) m.set(x.date, { date: x.date });
    m.get(x.date)[String(x.quote).toUpperCase()] = x.rate;
  }
  return [...m.values()].filter(o => o.RUB > 0 && o.USD > 0 && o.EUR > 0 && o.GBP > 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function evaluate(days, state = {}) {
  const latest = days[days.length - 1];
  const from = new Date(latest.date + 'T00:00:00Z'); from.setUTCDate(from.getUTCDate() - 90);
  const win = days.filter(o => o.date >= from.toISOString().slice(0, 10));
  const status = {}, alerts = [];
  if (win.length < 20) return { latest, status: state.status || {}, alerts, skipped: 'not enough history' };
  for (const leg of LEGS) {
    const vals = win.map(leg.f), cur = leg.f(latest);
    const p = 100 * vals.filter(v => v <= cur).length / vals.length;
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const swing = 100 * (Math.max(...vals) - Math.min(...vals)) / mean;
    const good = swing >= MIN_SWING && p >= GOOD;
    status[leg.id] = good ? 'go' : 'no';
    if (good && (state.status || {})[leg.id] !== 'go') alerts.push({ leg, cur, p });
  }
  return { latest, status, alerts };
}

export function message(latest, alerts) {
  const lines = alerts.map(a => `${a.leg.name}: good day to convert\n${a.leg.show(a.cur)}, better than ${Math.round(a.p)}% of the last 90 days.`);
  const url = process.env.APP_URL ? `\n\n${process.env.APP_URL}` : '';
  return `FX Route · ${latest.date}\n\n${lines.join('\n\n')}\n\nMid-market rate. Check Bakai's own quote before converting.${url}`;
}

async function telegram(text) {
  const { TELEGRAM_BOT_TOKEN: t, TELEGRAM_CHAT_ID: id } = process.env;
  if (!t || !id) throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set');
  const r = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: id, text, disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error(`Telegram replied ${r.status}: ${await r.text()}`);
}

async function main() {
  if (process.env.TEST === 'true') { await telegram('FX Route: test message. Alerts are set up correctly.'); console.log('test sent'); return; }
  const since = new Date(); since.setUTCDate(since.getUTCDate() - 110);
  const url = `https://api.frankfurter.dev/v2/rates?base=KGS&quotes=RUB,USD,EUR,GBP&from=${since.toISOString().slice(0, 10)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Rates source replied ${res.status}`);
  const days = pivot(await res.json());
  if (!days.length) throw new Error('Rates source returned no data');
  let state = {};
  try { state = JSON.parse(await readFile('state.json', 'utf8')); } catch {}
  if (state.lastDate === days[days.length - 1].date && state.route === ROUTE) { console.log('no new data since', state.lastDate); return; }
  if (state.route !== ROUTE) state.status = {};
  const { latest, status, alerts, skipped } = evaluate(days, state);
  console.log(latest.date, skipped || status, `${alerts.length} alert(s)`);
  if (alerts.length) await telegram(message(latest, alerts));
  await writeFile('state.json', JSON.stringify({ lastDate: latest.date, route: ROUTE, status }, null, 1) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
