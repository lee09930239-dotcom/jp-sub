// 純邏輯（可單獨測試）
export function parseTime(s) {
  if (typeof s === 'number') return s;
  const m = String(s).trim().match(/^(?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?)$/);
  if (m) return (m[1] ? +m[1] * 3600 : 0) + +m[2] * 60 + parseFloat(m[3].replace(',', '.'));
  const n = parseFloat(String(s).replace(',', '.'));
  return isNaN(n) ? NaN : n;
}
export function ytId(u) {
  try {
    const x = new URL(u.trim());
    const h = x.hostname.replace(/^(www|m)\./, '');
    let id = '';
    if (h === 'youtu.be') id = x.pathname.slice(1);
    else if (h.endsWith('youtube.com')) {
      if (x.pathname === '/watch') id = x.searchParams.get('v') || '';
      else { const m = x.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]+)/); if (m) id = m[2]; }
    }
    return /^[\w-]{11}$/.test(id) ? id : '';
  } catch (e) { return ''; }
}
export function buildPrompt() {
  return `この動画を見て、日本語字幕を作ってください。
- 話されている言葉（中国語・英語など何語でも）を、自然な話し言葉の日本語に翻訳する。画面内の重要な文字（テロップ）も字幕にする。
- 1つの字幕は短く（目安は全角20文字以内、長ければ分ける）。笑いどころのタイミングを大事にする。
- 各字幕の start と end は、その言葉が実際に聞こえ始める／終わる瞬間に正確に合わせる。形式は MM:SS.s（例 00:07.4）。1秒もずらさない。
- 字幕同士が重ならないようにし、時間順に並べる。
- 意訳しすぎず、元の意味を変えない。聞き取れない部分は無理に作らない。
- title には動画の短い日本語タイトル（20文字以内）を入れる。`;
}
export function normalize(lines) {
  const out = [];
  for (const l of lines || []) {
    const s = parseTime(l.start), e = parseTime(l.end), t = String(l.text || '').trim();
    if (!t || isNaN(s)) continue;
    out.push({ s: Math.round(s * 10) / 10, e: Math.round((isNaN(e) ? s + 3 : e) * 10) / 10, t });
  }
  out.sort((a, b) => a.s - b.s);
  for (let i = 0; i < out.length - 1; i++) if (out[i].e > out[i + 1].s) out[i].e = out[i + 1].s;
  return out;
}
