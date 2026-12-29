// 影片＋日文字幕播放器（viewer 與 make 共用）
import { VERSION } from './config.js';

function loadYT() {
  return new Promise((res) => {
    if (window.YT && window.YT.Player) return res();
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); res(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  });
}

// data: {src:{type:'yt',id}|{type:'file',path,blobUrl?}, offset, lines:[{s,e,t}]}
export async function mountPlayer(box, data, opts = {}) {
  box.innerHTML = '';
  const stage = document.createElement('div'); stage.className = 'stage';
  const sub = document.createElement('div'); sub.className = 'subs';
  const subText = document.createElement('div'); subText.className = 'subtext';
  sub.appendChild(subText);
  box.append(stage, sub);

  let getTime, raf, stopped = false, video = null, ytp = null;
  if (data.src.type === 'yt') {
    const holder = document.createElement('div'); holder.id = 'yt' + Math.random().toString(36).slice(2, 7);
    stage.appendChild(holder);
    await loadYT();
    ytp = await new Promise((res) => {
      const p = new YT.Player(holder.id, {
        videoId: data.src.id,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => res(p),
          onError: () => { subText.textContent = 'この動画は埋め込み再生できません'; res(p); },
        },
      });
    });
    getTime = () => (ytp.getCurrentTime ? ytp.getCurrentTime() : 0);
  } else {
    video = document.createElement('video');
    video.controls = true; video.playsInline = true; video.setAttribute('playsinline', '');
    video.src = data.src.blobUrl || data.src.path;
    stage.appendChild(video);
    getTime = () => video.currentTime;
  }

  let last = -1;
  const tick = () => {
    if (stopped) return;
    const t = getTime() - (data.offset || 0);
    let idx = -1;
    for (let i = 0; i < data.lines.length; i++) {
      const l = data.lines[i];
      if (t >= l.s && t < (l.e > l.s ? l.e : l.s + 3)) { idx = i; }
    }
    if (idx !== last) { last = idx; subText.textContent = idx >= 0 ? data.lines[idx].t : ''; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    destroy() { stopped = true; cancelAnimationFrame(raf); try { ytp && ytp.destroy(); } catch (e) {} box.innerHTML = ''; },
    seek(t) { if (ytp) ytp.seekTo(t, true); else if (video) video.currentTime = t; },
  };
}

export function bindUpdateButton(btn) {
  btn.textContent = '更新版本 ' + VERSION;
  btn.onclick = async () => {
    btn.textContent = '更新中…';
    const u = new URL(location.href);
    u.searchParams.set('_', Date.now());
    location.replace(u.toString());
  };
}
