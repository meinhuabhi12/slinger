// Menu screens: loading, title, Play (PvP quick match / private rooms), settings, controls, pause.
import { openHudEditor } from './hudedit.js';
import { G, saveData, loadData } from '../game/ctx.js';
import { MenuFX } from './menufx.js';
import { MenuArt } from './menuart.js';
import { lobbyUI } from './lobby.js';
import { lockerUI } from './locker.js';
import { partyUI } from './party.js';
import { modesUI } from './modes.js';
import { xhair, applyXhair, XH_DEFAULT, XH_COLORS } from './crosshair.js';

const $ = (id) => document.getElementById(id);
const PANELS = ['menu', 'modes', 'online', 'party', 'locker', 'settings', 'pause'];
const CAP = { '1v1': 2, '3v3': 6, '5v5': 10 };
const MODES = ['quick', '1v1', '3v3', '5v5'];

export class Menus {
  constructor(game) {
    this.game = game;
    this.back = 'menu';
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.preventDefault(); G.audio.init(); G.audio.play('ui'); fn(e); });
    const N = () => G.net, nm = () => ($('onName').value || '').trim().slice(0, 16) || undefined;
    // modes: 'quick' (matchmaker picks 1v1 -> 3v3 -> 5v5) | '1v1' | '3v3' | '5v5'; the last pick is remembered
    this.onMode = MODES.includes(loadData('pvpMode', 'quick')) ? loadData('pvpMode', 'quick') : 'quick';
    const md = () => ({ mode: this.onMode === 'quick' ? '3v3' : this.onMode });
    const A = () => G.lobbyApi;
    // Title PLAY: one click into the queue (G.lobbyApi, gameplay 58), or a public room through G.net (main-063)
    click('btnPlay', () => modesUI.open());
    // mode chips: pick what PLAY queues for (click again for Quick match); Private opens the room panel
    document.querySelectorAll('#modeRow [data-mode]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); G.audio.init(); G.audio.play('ui');
      if (b.dataset.mode === 'private') { this.back = 'menu'; this.privMode = this.onMode === 'quick' ? '3v3' : this.onMode; this.renderOnline(); this.show('online'); return; }
      if (b.dataset.mode === 'bots') { const bm = ['1v1', '3v3', '5v5'].includes(this.onMode) ? this.onMode : '3v3'; if (!partyUI.blockPlay()) G.lobbyApi?.botMatch(bm); return; }
      this.onMode = b.dataset.mode; saveData('pvpMode', this.onMode);
      if (!partyUI.blockPlay()) lobbyUI.queueMode(this.onMode); // pick a mode = straight to the queue page
    }));
    document.querySelectorAll('#onModes [data-mode]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); G.audio.play('ui'); this.privMode = b.dataset.mode; this.renderOnline(); }));
    const pm = () => this.privMode || '3v3';
    click('onQuick', () => { this.hideAll(); lobbyUI.quick(pm()); });
    click('onCreate', () => { if (A()) A().create(pm()); else N()?.join({ create: true, name: nm(), mode: pm() }); this.renderOnline(); });
    click('onJoin', () => { const c = ($('onCode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 4) { this.onErr = 'Room codes are 4 letters or numbers.'; this.renderOnline(); return; } this.onErr = null; if (A()) A().join(c); else N()?.join({ room: c, name: nm(), mode: pm() }); this.renderOnline(); });
    void md;
    click('onCopy', () => { const pl = G.portal?.kind === 'crazygames' && G.portal.inviteLink(); if (pl) navigator.clipboard?.writeText(pl); else N()?.copyInvite(); $('onCopy').textContent = 'Link copied'; setTimeout(() => { $('onCopy').textContent = 'Copy invite link'; }, 1500); });
    click('onPlay', () => { if (this.game.startPvp) this.game.startPvp(this.onMode); else G.pvpUI?.demo(this.onMode); });
    $('onCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    // UI 29: Locker (gameplay 60 cosmetics, levels, challenges)
    lockerUI.init(this);
    partyUI.init(this); // UI 30: party bar + panel
    modesUI.init(this); // Select Game Mode screen (PLAY)
    click('btnLocker', () => { this.show('locker'); lockerUI.open(); });
    click('btnSettings', () => { this.back = 'menu'; this.renderSettings(); this.show('settings'); });
    $('setTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (!b) return; e.preventDefault(); G.audio.play('ui'); this.settingsTab(b.dataset.st); });
    document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); G.audio.play('ui'); this.show(this.back); }));
    click('btnResume', () => this.game.resume());
    click('btnPauseSettings', () => { this.back = 'pause'; this.renderSettings(); this.show('settings'); });
    click('btnQuit', () => this.game.quitToMenu());
    click('lockhint', () => { this.lockFallback(false); });
  }
  loading(p, text) {
    $('loadFill').style.transform = `scaleX(${p})`;
    if (text) $('loadTip').textContent = text;
    if (p >= 1) setTimeout(() => $('loading').classList.add('hidden'), 200);
  }
  hideAll() { PANELS.forEach((p) => $(p).classList.add('hidden')); this.current = null; MenuFX.stop(); MenuArt.stop(); }
  show(id) {
    this.hideAll(); $(id).classList.remove('hidden'); this.current = id;
    if (id === 'menu') { MenuFX.start(); MenuArt.start(); lockerUI.title(); partyUI.refresh(); }
    if (id === 'menu') { // restart the staggered entrance
      let n = 0;
      document.querySelectorAll('#menu .btn').forEach((b) => { const vis = b.style.display !== 'none'; if (vis) n++; b.style.setProperty('--i', n); const no = b.querySelector('.no'); if (no) no.textContent = String(n).padStart(2, '0'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; });
      const lg = document.querySelector('#menu .logo'); lg.style.animation = 'none'; void lg.offsetWidth; lg.style.animation = '';
    }
  }
  showMenu() {
    this.show('menu');
  }
  // "Play": joins through G.net (src/net/net.js) and keeps a live status line while the panel is open
  renderOnline() {
    const n = G.net, has = G.lobbyApi ? G.lobbyApi.online !== false : !!n?.serverUrl?.();
    const mode = this.privMode || '3v3', cap = CAP[mode];
    document.querySelectorAll('#onModes [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('onSub').textContent = `${mode === '1v1' ? 'Duel: one on one.' : `Last Dose: two teams of ${cap / 2}.`} Make a room and share the code, link or QR code, or join a friend's room.`;
    $('onOff').style.display = has ? 'none' : '';
    $('onForm').style.display = has ? '' : 'none';
    if (!$('onName').value) $('onName').value = n?.savedName?.() || '';
    clearInterval(this.onTimer);
    const tick = () => {
      if (this.current !== 'online') { clearInterval(this.onTimer); return; }
      const esc = (t) => String(t).replace(/[<&>]/g, '');
      let html = '';
      if (this.onErr) html = `<span class="err">${this.onErr}</span>`;
      else if (n?.error) html = `<span class="err">${esc(n.error)}</span>`;
      else if (n?.active && !n.room) html = 'Connecting…';
      $('onStatus').innerHTML = html;
    };
    tick(); this.onTimer = setInterval(tick, 400);
  }
  renderSettings() {
    const S = G.settings;
    const set = (k, v) => { S[k] = v; this.game.applySettings(); };
    const rows = [
      // gameplay 63: fine sensitivity (0.01 steps + a number box), vertical ratio, colour-blind team colours
      ['Mouse sensitivity', `<input type="range" id="sSens" min="0.2" max="3" step="0.01" value="${S.sens}"><input type="number" class="snum" id="nSens" min="0.2" max="3" step="0.01" value="${S.sens.toFixed(2)}">`],
      ['Vertical sensitivity', `<input type="range" id="sSy" min="0.5" max="1.5" step="0.05" value="${S.sensY ?? 1}"><output id="oSy">${(S.sensY ?? 1).toFixed(2)}x</output>`],
      ...(G.teamColors?.modes ? [['Team colours', `<div class="seg tcs" id="sTc">${Object.entries(G.teamColors.modes).map(([k, n]) => `<button data-tc="${k}" class="${(S.teamColors || 'default') === k ? 'on' : ''}">${n}</button>`).join('')}</div>`]] : []),
      ['Field of view', `<input type="range" id="sFov" min="65" max="105" step="1" value="${S.fov}"><output id="oFov">${S.fov}</output>`],
      // gameplay feel item 10: all camera shake is multiplied by G.settings.shake (0..1)
      ['Screen shake', `<input type="range" id="sShake" min="0" max="1" step="0.05" value="${S.shake ?? 1}"><output id="oShake">${Math.round((S.shake ?? 1) * 100)}%</output>`],
      ...(document.body.classList.contains('touch') ? [['Button layout', '<div class="seg"><button id="sHud">Customize buttons</button></div>'], ['Touch sensitivity', `<input type="range" id="sTs" min="0.3" max="3" step="0.05" value="${S.touchSens ?? 1}"><output id="oTs">${(S.touchSens ?? 1).toFixed(2)}</output>`]] : []),
      ['Invert Y', `<label class="tog"><input type="checkbox" id="sInv" ${S.invertY ? 'checked' : ''}><span></span></label>`],
      // Auto = G.autoQ (GPU probe + frame-time watchdog); a manual pick turns it off
      ['Graphics quality', `<div class="seg" id="sQ">${G.autoQ ? `<button data-q="auto" class="${S.autoQ ? 'on' : ''}">Auto<small class="qa" id="sQa"></small></button>` : ''}${['low', 'medium', 'high'].map((q) => `<button data-q="${q}" class="${S.quality === q && !(G.autoQ && S.autoQ) ? 'on' : ''}">${q}</button>`).join('')}</div>`],
      ['Master volume', `<input type="range" id="sVol" min="0" max="1" step="0.05" value="${S.volume}"><output id="oVol">${Math.round(S.volume * 100)}</output>`],
      ['Music volume', `<input type="range" id="sMus" min="0" max="1" step="0.05" value="${S.music}"><output id="oMus">${Math.round(S.music * 100)}</output>`],
      // gameplay 65 audio cues: footstep volume (G.settings.footsteps 0..1, read live)
      ['Footsteps volume', `<input type="range" id="sFoot" min="0" max="1" step="0.05" value="${S.footsteps ?? 1}"><output id="oFoot">${Math.round((S.footsteps ?? 1) * 100)}</output>`],
      ['Minimap (in matches)', `<label class="tog"><input type="checkbox" id="sMap" ${S.minimap !== false ? 'checked' : ''}><span></span></label>`],
      ['Show FPS', `<label class="tog"><input type="checkbox" id="sFps" ${S.showFps ? 'checked' : ''}><span></span></label>`],
    ];
    // UI 33: crosshair editor with a live preview over light, mid and dark backgrounds
    const X = xhair(), rng = (id, k, lo, hi, st) => `<input type="range" id="${id}" min="${lo}" max="${hi}" step="${st}" value="${X[k]}"><output id="${id}o">${X[k]}</output>`;
    const tog = (id, v) => `<label class="tog"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span></span></label>`;
    const xrows = [
      ['Colour', `<div class="xcol" id="xCol">${XH_COLORS.map(([c, n]) => `<button data-c="${c}" title="${n}" class="${X.color === c ? 'on' : ''}" style="background:${c === 'element' ? 'conic-gradient(#ff7a2a 0 25%,#6aa8ff 0 50%,#8ef0ff 0 75%,#5ff0c8 0)' : c}"></button>`).join('')}</div>`],
      ['Thickness', rng('xT', 'thick', 1, 6, 1)], ['Length', rng('xL', 'len', 0, 20, 1)], ['Gap', rng('xG', 'gap', 0, 16, 1)], ['Opacity', rng('xA', 'alpha', 0.3, 1, 0.05)],
      ['Outline', tog('xO', X.outline)], ['Centre dot', tog('xD', X.dot)], ['Spread while moving and firing', tog('xY', X.dyn)],
    ];
    // section tabs (General / Video / Audio / Controls / Accessibility): every row carries data-sec, a tab shows one section
    const SEC = { 'Minimap (in matches)': 'general', 'Show FPS': 'general', 'Field of view': 'video', 'Graphics quality': 'video', 'Master volume': 'audio', 'Music volume': 'audio', 'Footsteps volume': 'audio', 'Team colours': 'access', 'Screen shake': 'access' };
    const sec = (l) => SEC[l] || 'controls';
    $('settingsRows').innerHTML = rows.map(([l, c]) => `<div class="srow" data-sec="${sec(l)}"><span>${l}</span><div class="sctl">${c}</div></div>`).join('')
      + `<div class="shead" data-sec="controls">Crosshair<button id="xReset">Reset</button></div><div class="xprev" id="xPrev" data-sec="controls"><div class="xh" id="xPrevC"><i></i><i></i><i></i><i></i><b></b></div><span>Preview</span></div>`
      + xrows.map(([l, c]) => `<div class="srow" data-sec="controls"><span>${l}</span><div class="sctl">${c}</div></div>`).join('');
    const xset = (k, v) => { const N = { ...xhair(), [k]: v }; G.settings.xhair = N; G.xhairV = (G.xhairV || 0) + 1; applyXhair($('xPrevC'), N); this.game.applySettings(); };
    applyXhair($('xPrevC'), X);
    [['xT', 'thick'], ['xL', 'len'], ['xG', 'gap'], ['xA', 'alpha']].forEach(([id, k]) => { $(id).oninput = (e) => { $(id + 'o').textContent = e.target.value; xset(k, +e.target.value); }; });
    [['xO', 'outline'], ['xD', 'dot'], ['xY', 'dyn']].forEach(([id, k]) => { $(id).onchange = (e) => xset(k, e.target.checked); });
    $('xCol').querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); $('xCol').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); xset('color', b.dataset.c); }));
    $('xReset').onclick = (e) => { e.preventDefault(); G.settings.xhair = { ...XH_DEFAULT }; G.xhairV = (G.xhairV || 0) + 1; this.game.applySettings(); this.renderSettings(); };
    $('sSens').oninput = (e) => { $('nSens').value = (+e.target.value).toFixed(2); set('sens', +e.target.value); };
    $('nSens').onchange = (e) => { const v = Math.max(0.2, Math.min(3, Math.round((+e.target.value || S.sens) * 100) / 100)); e.target.value = v.toFixed(2); $('sSens').value = v; set('sens', v); };
    $('sSy').oninput = (e) => { $('oSy').textContent = (+e.target.value).toFixed(2) + 'x'; set('sensY', +e.target.value); };
    if ($('sTc')) $('sTc').querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); $('sTc').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); set('teamColors', b.dataset.tc); }));
    $('sFov').oninput = (e) => { $('oFov').textContent = e.target.value; set('fov', +e.target.value); };
    $('sShake').oninput = (e) => { $('oShake').textContent = Math.round(e.target.value * 100) + '%'; set('shake', +e.target.value); };
    if ($('sHud')) $('sHud').onclick = (e) => { e.preventDefault(); openHudEditor(); };
    if ($('sTs')) $('sTs').oninput = (e) => { $('oTs').textContent = (+e.target.value).toFixed(2); set('touchSens', +e.target.value); };
    $('sInv').onchange = (e) => set('invertY', e.target.checked);
    $('sVol').oninput = (e) => { $('oVol').textContent = Math.round(e.target.value * 100); set('volume', +e.target.value); };
    $('sMus').oninput = (e) => { $('oMus').textContent = Math.round(e.target.value * 100); set('music', +e.target.value); };
    $('sFoot').oninput = (e) => { $('oFoot').textContent = Math.round(e.target.value * 100); set('footsteps', +e.target.value); };
    $('sMap').onchange = (e) => set('minimap', e.target.checked);
    $('sFps').onchange = (e) => set('showFps', e.target.checked);
    $('sQ').querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); $('sQ').querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on');
      if (b.dataset.q === 'auto') G.autoQ.setAuto(true);
      else { G.autoQ?.setAuto(false); set('quality', b.dataset.q); }
      qa();
    }));
    // "Auto (Medium)": the level auto is running at right now; refreshed while Settings is open
    const qa = () => { const el = $('sQa'); if (el) el.textContent = S.autoQ ? ` (${S.quality})` : ''; };
    this.settingsTab(this.setTab || 'general');
    qa(); clearInterval(this.qaTimer);
    this.qaTimer = setInterval(() => { if (this.current !== 'settings') clearInterval(this.qaTimer); else qa(); }, 1000);
  }
  settingsTab(t) {
    this.setTab = t;
    document.querySelectorAll('#setTabs [data-st]').forEach((b) => b.classList.toggle('on', b.dataset.st === t));
    document.querySelectorAll('#settings [data-sec]').forEach((e) => { e.style.display = e.dataset.sec === t ? '' : 'none'; });
  }
  showPause() {
    this.show('pause');
    const L = G.level;
    const obj = G.director.objectiveText() || '';
    $('pauseObj').textContent = obj;
    $('pauseObj').parentElement.style.display = obj.trim() ? '' : 'none';
    $('pauseChap').textContent = L?.title || '';
  }
  lockFallback(on) {
    $('lockhint').classList.toggle('on', on);
    clearTimeout(this.lockT);
    if (on) this.lockT = setTimeout(() => $('lockhint').classList.remove('on'), 9000);
  }
}
