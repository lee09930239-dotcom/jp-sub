// GitHub Actions 上跑：處理 requests/*.json → 呼叫 Gemini → 寫 data/ID.json
import fs from 'node:fs';
import { ytId, buildPrompt, normalize } from '../logic.js';
import { MODELS } from '../config.js';

const KEY = process.env.GEMINI_API_KEY || '';
const BASE = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com';
const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 向 Gemini 查現在有哪些可用的 Flash 模型，避免寫死的名字過期
async function modelChain() {
  const chain = [...MODELS];
  try {
    const r = await fetch(`${BASE}/v1beta/models?pageSize=200&key=${encodeURIComponent(KEY)}`);
    if (r.ok) {
      const j = await r.json();
      const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
      console.log('available models:', names.join(', '));
      const ok = names.filter((n) => /flash/.test(n) && !/(image|tts|live|audio|thinking|exp|robotics|computer)/.test(n)).sort().reverse();
      for (const n of ok) if (!chain.includes(n)) chain.push(n);
      return chain.filter((n) => names.includes(n));
    }
  } catch (e) { console.log('list models failed', e.message); }
  return chain;
}

async function gemini(parts) {
  if (!KEY) throw new Error('Gemini 金鑰還沒設定（GitHub Secrets 的 GEMINI_API_KEY）。');
  const body = {
    contents: [{ parts }],
    generationConfig: {
      temperature: 0.2, responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: {
        title: { type: 'STRING' },
        lines: { type: 'ARRAY', items: { type: 'OBJECT', properties: { start: { type: 'STRING' }, end: { type: 'STRING' }, text: { type: 'STRING' } }, required: ['start', 'end', 'text'] } },
      }, required: ['title', 'lines'] },
    },
  };
  let lastErr = '', quota = false;
  const chain = await modelChain();
  console.log('chain:', chain.join(' > '));
  for (const model of chain) {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${BASE}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) {
        const j = await r.json();
        const t = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
        try { return JSON.parse(t); } catch (e) { lastErr = '回傳格式怪怪的'; break; }
      }
      const e = await r.text();
      if (r.status === 400 && /API key/i.test(e)) throw new Error('Gemini 金鑰不對。');
      if ([429, 500, 503].includes(r.status)) {
        if (r.status === 429) quota = true;
        lastErr = '忙線 ' + r.status + ' ' + e.replace(/\s+/g, ' ').slice(0, 120);
        console.log(model, 'status', r.status, e.slice(0, 300));
        if (r.status !== 429 && i < 1) { await sleep(5000); continue; }
        break;
      }
      if (r.status === 404) { lastErr = '模型不存在'; console.log(model, 404, e.slice(0, 200)); break; }
      throw new Error('Gemini 錯誤 ' + r.status + '：' + e.slice(0, 150));
    }
    console.log('model failed, next:', model, lastErr);
  }
  throw new Error(quota ? '所有模型的免費額度都忙或用完了，過幾分鐘再試（或明天）。' : 'Gemini 現在都忙線，過幾分鐘再試。(' + lastErr + ')');
}

async function generate(req) {
  let parts, src;
  if (req.kind === 'yt') {
    const vid = ytId(req.url || '') || req.id;
    src = { type: 'yt', id: vid };
    parts = [{ fileData: { fileUri: `https://www.youtube.com/watch?v=${vid}` } }, { text: buildPrompt() }];
  } else {
    if (!/^videos\/[\w.-]+$/.test(req.path || '') || !fs.existsSync(req.path)) throw new Error('找不到影片檔。');
    const buf = fs.readFileSync(req.path);
    if (buf.length > 14 * 1024 * 1024) throw new Error('影片超過 14MB。');
    const ext = req.path.split('.').pop().toLowerCase();
    src = { type: 'file', path: req.path };
    parts = [{ inlineData: { mimeType: MIME[ext] || 'video/mp4', data: buf.toString('base64') } }, { text: buildPrompt() }];
  }
  const out = await gemini(parts);
  const lines = normalize(out.lines);
  if (!lines.length) throw new Error('沒有產生出字幕（可能影片沒有人聲）。');
  return { v: 1, status: 'done', title: String(out.title || '').slice(0, 40), offset: 0, vertical: /\/shorts\//.test(req.url || ''), lines, src };
}

fs.mkdirSync('data', { recursive: true });
const files = fs.existsSync('requests') ? fs.readdirSync('requests').filter((f) => f.endsWith('.json')) : [];
console.log('requests:', files);
for (const f of files) {
  const p = 'requests/' + f;
  let req = {};
  try {
    req = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!/^[\w-]{3,40}$/.test(req.id || '')) throw new Error('bad id');
    const data = await generate(req);
    fs.writeFileSync(`data/${req.id}.json`, JSON.stringify(data));
    console.log('done', req.id, data.lines.length);
  } catch (e) {
    console.log('error', req.id, e.message);
    if (/^[\w-]{3,40}$/.test(req.id || '')) fs.writeFileSync(`data/${req.id}.json`, JSON.stringify({ v: 1, status: 'error', error: e.message, lines: [], src: { type: 'yt', id: req.id } }));
  }
  fs.unlinkSync(p);
}
