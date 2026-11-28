/* 平台适配：抖音小游戏与浏览器共用同一套游戏逻辑。 */
const hasTT = typeof tt !== 'undefined';
const hasWX = typeof wx !== 'undefined';
const plat = hasTT ? tt : (hasWX ? wx : null);

function createCanvas() {
  if (plat && plat.createCanvas) return plat.createCanvas();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', '螺丝大作战游戏画布');
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#102a2d';
  document.body.appendChild(canvas);
  return canvas;
}

function getScreen() {
  if (plat && plat.getSystemInfoSync) {
    const info = plat.getSystemInfoSync();
    return {
      width: info.windowWidth || info.screenWidth || 420,
      height: info.windowHeight || info.screenHeight || 840,
      pixelRatio: info.pixelRatio || 1
    };
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    pixelRatio: Math.min(2, window.devicePixelRatio || 1)
  };
}

function bindInput(handlers) {
  const start = (x, y) => handlers.touchStart && handlers.touchStart(x, y);
  const move = (x, y) => handlers.touchMove && handlers.touchMove(x, y);
  const end = (x, y) => handlers.touchEnd && handlers.touchEnd(x, y);
  if (plat && plat.onTouchStart) {
    plat.onTouchStart(e => { const t = e.touches[0]; if (t) start(t.clientX, t.clientY); });
    plat.onTouchMove(e => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); });
    plat.onTouchEnd(e => { const t = e.changedTouches && e.changedTouches[0]; end(t ? t.clientX : 0, t ? t.clientY : 0); });
    return;
  }
  window.addEventListener('mousedown', e => start(e.clientX, e.clientY));
  window.addEventListener('mousemove', e => move(e.clientX, e.clientY));
  window.addEventListener('mouseup', e => end(e.clientX, e.clientY));
  window.addEventListener('touchstart', e => { const t = e.touches[0]; if (t) start(t.clientX, t.clientY); }, { passive: true });
  window.addEventListener('touchmove', e => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); }, { passive: true });
  window.addEventListener('touchend', e => { const t = e.changedTouches[0]; if (t) end(t.clientX, t.clientY); }, { passive: true });
}

const storage = {
  get(key, fallback) {
    try {
      const value = plat && plat.getStorageSync ? plat.getStorageSync(key) : localStorage.getItem(key);
      if (value === '' || value === null || value === undefined) return fallback;
      return typeof value === 'string' ? JSON.parse(value) : value;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try {
      const data = JSON.stringify(value);
      if (plat && plat.setStorageSync) plat.setStorageSync(key, data);
      else localStorage.setItem(key, data);
    } catch (e) { /* 隐私模式下存档失败不阻断游戏。 */ }
  }
};

function vibrate() {
  if (plat && plat.vibrateShort) plat.vibrateShort({ type: 'light', fail() {} });
  else if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(18);
}

function setShareInfo() {
  if (plat && plat.onShareAppMessage) {
    plat.onShareAppMessage(() => ({ title: '螺丝大作战：这一步你能解开吗？' }));
  }
}

/**
 * 激励视频。未配置广告位或加载失败时按 PRD 的 no_fill 策略直接发奖励；
 * 用户中途关闭则 success=false，不发奖励。
 */
function showRewardedAd(adUnitId) {
  return new Promise(resolve => {
    if (!plat || !plat.createRewardedVideoAd || !adUnitId || adUnitId.includes('替换')) {
      resolve({ success: true, noFill: true });
      return;
    }
    let settled = false;
    const done = value => { if (!settled) { settled = true; resolve(value); } };
    try {
      const ad = plat.createRewardedVideoAd({ adUnitId });
      ad.onClose(res => done({ success: !!(res && res.isEnded), noFill: false }));
      ad.onError(() => done({ success: true, noFill: true }));
      ad.load().then(() => ad.show()).catch(() => done({ success: true, noFill: true }));
    } catch (e) { done({ success: true, noFill: true }); }
  });
}

function showInterstitialAd(adUnitId) {
  return new Promise(resolve => {
    if (!plat || !plat.createInterstitialAd || !adUnitId || adUnitId.includes('替换')) { resolve(false); return; }
    let settled = false;
    const done = value => { if (!settled) { settled = true; resolve(value); } };
    try {
      const ad = plat.createInterstitialAd({ adUnitId });
      ad.onClose(() => done(true));
      ad.onError(() => done(false));
      ad.load().then(() => ad.show()).then(() => done(true)).catch(() => done(false));
    } catch (e) { done(false); }
  });
}

module.exports = {
  createCanvas, getScreen, bindInput, storage, vibrate, setShareInfo,
  showRewardedAd, showInterstitialAd, isNative: !!plat, platform: hasTT ? 'douyin' : (hasWX ? 'wechat' : 'web')
};
