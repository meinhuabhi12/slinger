// Map preview screen (?preview=<mapId>): the arena orbits behind a specs card with a minimap drawn from the real
// collision boxes. Launch starts the offline practice range on that map (no server needed).
import { G } from '../game/ctx.js';
import { ARENA_MAPS, ARENAS } from '../levels/arenas.js';
import TUNE from '../../server/pvp-tuning.json';

const $ = (id) => document.getElementById(id);
const FILL = { wall: '#3a4048', pillar: '#4a4038', cover: '#5a4a3c', platform: '#4a5058', low: '#6a5a48', crate: '#6a4a30' };
const VOID_FILL = { ...FILL, low: '#6a6f78', step: '#9a9fa8' }; // chasm maps: the plaza is 'low' boxes, bridges 'step'

function minimap(M, S = 8) {
  const [W, D] = M.size, w = W * S, h = D * S, X = (x) => (x + W / 2) * S, Z = (z) => (z + D / 2) * S;
  const boxes = M.boxes.filter((b) => b[6] !== 'ghost').map((b) => `<rect x="${X(b[0])}" y="${Z(b[2])}" width="${(b[3] - b[0]) * S}" height="${(b[5] - b[2]) * S}" fill="${(M.lavaY != null ? VOID_FILL : FILL)[b[6]] || '#444'}"/>`).join('');
  const dots = (arr, c) => arr.map((s) => `<circle cx="${X(s[0])}" cy="${Z(s[1])}" r="3.4" fill="${c}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" shape-rendering="crispEdges"><rect width="${w}" height="${h}" fill="${M.lavaY != null ? '#5a1c08' : '#10161d'}" stroke="#8aa" stroke-width="2"/>${boxes}${dots(M.spawns.A, '#4cc9ff')}${dots(M.spawns.B, '#ff8a47')}</svg>`;
}

export const MapPreview = {
  open(id, bd) {
    const M = ARENA_MAPS[id]; if (!M) return false;
    const root = $('mapPrev'); this.id = id;
    if (bd !== false && this.bd !== id) { G.game.loadBackdrop(id); } // fly the title camera over the picked arena
    this.bd = id;
    const grp = (m) => (m.modes.includes('1v1') ? '1v1' : m.modes[0]); // Maps screen: grouped Duel 1v1 / 3v3 / 5v5
    $('mpList').innerHTML = ['1v1', '3v3', '5v5'].map((g) => { const ks = Object.keys(ARENAS).filter((k) => grp(ARENA_MAPS[k]) === g); return ks.length ? `<div class="mp-grp" style="font:600 11px Rajdhani,sans-serif;letter-spacing:.2em;opacity:.7;margin:8px 2px 2px">${g === '1v1' ? 'DUEL 1v1' : g === '3v3' ? 'LAST DOSE 3v3' : 'LAST DOSE 5v5'}</div>` + ks.map((k) => `<button data-id="${k}" class="${k === id ? 'on' : ''}">${ARENA_MAPS[k].name.replace(/^The /, '')}</button>`).join('') : ''; }).join('');
    const first = M.modes.includes('1v1') ? '1v1' : M.modes[0];
    $('mpName').textContent = M.name.toUpperCase();
    $('mpMode').textContent = `MAP PREVIEW | ${first === '1v1' ? 'DUEL [1v1]' : M.modes.join(' / ')}`;
    $('mpSub').textContent = `${M.modes.join(' · ').toUpperCase()} | MIRRORED ARENA`;
    $('mpSpecs').innerHTML = [
      ['Scale', `${M.size[0]}m × ${M.size[1]}m, compact`],
      ['Modes', `${M.modes.join(', ')}${TUNE.rounds?.[first] ? `, first to ${TUNE.rounds[first]} rounds` : ''}`],
      ['Layout', 'Point-symmetric: both sides get the same lanes, cover and sightlines.'],
      ...(M.lavaY != null ? [['Lava pit', 'The floor is a round lava pit crossed by 4 bridges. Falling in is instant elimination.']] : []),
      ['Spawns', `${M.spawns.A.length} per side. Blue on the left, orange on the right.`],
    ].map(([k, v]) => `<div class="mp-row"><b>${k}</b>${v}</div>`).join('');
    $('mpMap').innerHTML = minimap(M);
    $('mpCount').textContent = `MAP ${Object.keys(ARENAS).indexOf(id) + 1} OF ${Object.keys(ARENAS).length}`;
    root.classList.remove('hidden');
    return true;
  },
  close() { $('mapPrev').classList.add('hidden'); },
  init(bd) {
    this.bd = bd; // map id already loaded as the backdrop
    $('mpList').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (!b) return; G.audio.init(); G.audio.play('ui'); this.open(b.dataset.id); });
    $('mpLaunch').addEventListener('click', () => { G.audio.init(); G.audio.play('ui'); this.close(); G.game.menus?.hideAll(); G.game.enterRange(this.id); });
    $('mpBack').addEventListener('click', () => { G.audio.init(); G.audio.play('ui'); this.close(); G.game.menus?.showMenu(); });
  },
};
