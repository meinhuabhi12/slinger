// "Select Game Mode" screen: PLAY on the title opens it. Cards drive the existing hooks (no new backend):
// Last Dose 3v3/5v5 and Duel pick what FIND MATCH queues (menus.onMode, lobbyUI.quick); Practice Range -> lobbyUI.startRange();
// Private Room -> the existing #online panel. The queue itself, party and Locker are unchanged.
import { G, saveData } from '../game/ctx.js';
import { lobbyUI } from './lobby.js';
import { partyUI } from './party.js';
import { lockerUI } from './locker.js';
import { LART } from './lockerart-data.js';

const $ = (id) => document.getElementById(id);
const LD = ['3v3', '5v5'];
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
const LABEL = { '1v1': 'Duel (1v1)', '3v3': 'Last Dose (3v3)', '5v5': 'Last Dose (5v5)' };

export const modesUI = {
  init(menus) {
    this.m = menus;
    // NINJA's painted card art
    for (const [sel, key] of [['#mdLD', 'lastdose'], ['#mdDuel', 'duel'], ['#md-range', 'range'], ['#md-priv', 'private']]) {
      const a = document.querySelector(sel + ' .md-art'); if (a) Object.assign(a.style, { backgroundImage: `url(${LART.modes[key]})`, backgroundSize: 'cover', backgroundPosition: 'center' });
    }
    const sel = (mode) => { menus.onMode = mode; saveData('pvpMode', mode); this.render(true); if (!partyUI.blockPlay()) lobbyUI.queueMode(mode); }; // pick a mode = straight to the queue page
    $('modes').addEventListener('click', (e) => {
      const t = e.target.closest('[data-a]'); if (!t) return;
      e.preventDefault(); G.audio.init(); G.audio.play('ui');
      const a = t.dataset.a;
      if (a === 'ld') sel(t.dataset.m);
      else if (a === 'duel') sel('1v1');
      else if (a === 'range') lobbyUI.startRange();
      else if (a === 'private') { menus.back = 'modes'; menus.privMode = LD.includes(menus.onMode) || menus.onMode === '1v1' ? menus.onMode : '3v3'; menus.renderOnline(); menus.show('online'); }
      else if (a === 'bots') { if (lobbyUI.isOffline()) G.hud?.toast('Bots need the Slinger server. Open the game from the server link.'); else if (!partyUI.blockPlay()) G.lobbyApi?.botMatch(LD.includes(menus.onMode) || menus.onMode === '1v1' ? menus.onMode : '3v3'); }
      else if (a === 'find') this.find();
      else if (a === 'home') menus.show('menu');
      else if (a === 'locker') { menus.back = 'modes'; menus.show('locker'); lockerUI.open(); }
      else if (a === 'settings') { menus.back = 'modes'; menus.renderSettings(); menus.show('settings'); }
      else if (a === 'party') { partyUI.open(); }
    });
    setInterval(() => { if (menus.current === 'modes') this.render(); }, 500);
  },
  open() { this.m.show('modes'); this.render(true); },
  find() {
    const L = lobbyUI.L(); if (L?.state === 'queue') { lobbyUI.cancel(); return; }
    if (lobbyUI.isOffline()) { lobbyUI.startRange(); return; }
    if (partyUI.blockPlay()) return;
    lobbyUI.quick(LD.includes(this.m.onMode) || this.m.onMode === '1v1' ? this.m.onMode : '3v3');
  },
  render(force) {
    const m = this.m, L = lobbyUI.L(), mode = LD.includes(m.onMode) || m.onMode === '1v1' ? m.onMode : '3v3', q = L && L.state === 'queue';
    const pt = G.lobbyApi?.party, lv = G.locker?.level;
    const off = lobbyUI.isOffline(), k = [off, mode, q, q && Math.floor(L.queue?.elapsed || 0), pt?.members?.length, lv].join('|');
    if (!force && k === this.k) return; this.k = k;
    const nm = (G.net?.savedName?.() || 'You');
    $('mdParty').textContent = `Party [${pt?.members?.length || 1}/5]`;
    $('mdPlayer').innerHTML = `<b>${nm.replace(/[<>&]/g, '')}</b>${lv ? ` <small>LVL ${lv}</small>` : ''}`;
    $('mdLD').classList.toggle('on', LD.includes(mode)); $('mdDuel').classList.toggle('on', mode === '1v1');
    document.querySelectorAll('#mdLD [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    $('mdQMode').textContent = off ? 'Server offline · solo practice' : LABEL[mode]; $('mdQTime').textContent = q ? mmss(L.queue?.elapsed) : '--:--';
    $('mdFind').textContent = off ? 'ENTER PRACTICE RANGE' : q ? 'CANCEL SEARCH' : 'FIND MATCH (QUICK QUEUE)'; $('mdFind').classList.toggle('cancel', !!q); $('mdBots').style.display = q ? 'none' : ''; $('mdBots').textContent = off ? 'PLAY VS BOTS · NEEDS SERVER' : 'PLAY VS BOTS'; $('mdBots').classList.toggle('off', off);
  },
};
