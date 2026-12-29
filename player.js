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

// data: {src:{type:'yt',id}|{type:'file',path,blobUrl?}, offset, vertical, lines:[{s,e,t}]}
export async function mountPlayer(box, data, opts = {}) {
  box.innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'pwrap';
  const stage = document.createElement('div'); stage.className = 'stage' + (data.vertical ? ' v' : '');
  const sub = document.createElement('div'); sub.className = 'subs';
  const subText = document.createElement('div'); subText.className = 'subtext'; subText.hidden = true;
  sub.appendChild(subText);
  const fsBtn = document.createElement('button'); fsBtn.className = 'fsbtn'; fsBtn.textContent = '全螢幕'; fsBtn.type = 'button';
  stage.append(sub, fsBtn); wrap.appendChild(stage); box.appendChild(wrap);

  // 全螢幕：iPhone 的網頁不能讓自訂畫面全螢幕，所以用「鋪滿整個視窗」的方式，字幕才不會被蓋住
  let pseudo = false;
  const setFull = (on) => {
    pseudo = on; wrap.classList.toggle('full', on); document.body.classList.toggle('lock', on);
    fsBtn.textContent = on ? '✕ 關閉' : '全螢幕';
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (on && wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
  };
  fsBtn.onclick = () => setFull(!pseudo);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && pseudo) setFull(false); });

  let getTime, raf, stopped = false, video = null, ytp = null;
  if (data.src.type === 'yt') {
    const holder = document.createElement('div'); holder.id = 'yt' + Math.random().toString(36).slice(2, 7);
    stage.insertBefore(holder, sub);
    await loadYT();
    ytp = await new Promise((res) => {
      const p = new YT.Player(holder.id, {
        videoId: data.src.id,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, fs: 0 },
        events: {
          onReady: () => res(p),
          onError: () => { subText.hidden = false; subText.textContent = 'この動画は埋め込み再生できません'; res(p); },
        },
      });
    });
    getTime = () => (ytp.getCurrentTime ? ytp.getCurrentTime() : 0);
  } else {
    video = document.createElement('video');
    video.controls = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('controlsList', 'nofullscreen');
    video.src = data.src.blobUrl || data.src.path;
    video.addEventListener('loadedmetadata', () => { if (video.videoHeight > video.videoWidth) stage.classList.add('v'); });
    stage.insertBefore(video, sub);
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
    if (idx !== last) { last = idx; subText.hidden = idx < 0; subText.textContent = idx >= 0 ? data.lines[idx].t : ''; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    destroy() { stopped = true; cancelAnimationFrame(raf); document.body.classList.remove('lock'); try { ytp && ytp.destroy(); } catch (e) {} box.innerHTML = ''; },
    seek(t) { if (ytp) ytp.seekTo(t, true); else if (video) video.currentTime = t; },
    setVertical(v) { stage.classList.toggle('v', !!v); },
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
