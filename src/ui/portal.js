// Web-portal adapter (CrazyGames SDK v3, Poki SDK v2). The portal injects its SDK script; our build never
// loads one, so with no SDK on the page every call here is a no-op and nothing is requested.
// It watches the game from outside (a 250 ms poll of game state and G.net) instead of hooking main.js:
//   - loading finished: the first time the game leaves 'loading'
//   - gameplayStart while state === 'playing'; gameplayStop on pause, death, menus, intro cards, chapter complete
//   - ad breaks only between runs (chapter complete, or back to the title after a run), at most every 3 minutes
//   - CrazyGames: username as the default online name, room code + joinable state, invite button, invite links
import { G } from '../game/ctx.js';

const MIN_AD_GAP = 180; // seconds
const W = typeof window !== 'undefined' ? window : {};

export const Portal = {
  kind: null, sdk: null, ready: false, playing: false, lastState: 'loading', lastAd: -1e9, adBusy: false, room: '', joinable: null,

  async init() {
    try {
      if (W.CrazyGames?.SDK) {
        const sdk = W.CrazyGames.SDK;
        await sdk.init();
        if (sdk.environment === 'disabled') return;
        this.kind = 'crazygames'; this.sdk = sdk;
        sdk.game.loadingStart?.();
        this.crazyUser();
        // arrived from an invite link: join that room
        const r = sdk.game.getInviteParam?.('room');
        if (r && G.net?.join) G.net.join({ room: String(r) });
        else if (sdk.game.isInstantMultiplayer && G.net?.join && !G.net.active) G.net.join({ quick: true });
      } else if (W.PokiSDK) {
        await W.PokiSDK.init().catch(() => {});
        this.kind = 'poki'; this.sdk = W.PokiSDK;
      }
    } catch (e) { this.kind = null; this.sdk = null; return; }
    if (!this.kind) return;
    this.ready = true;
    setInterval(() => this.tick(), 250);
  },
  async crazyUser() {
    try {
      const u = await this.sdk.user?.getUser?.();
      if (u?.username) { try { if (!localStorage.getItem('netName')) localStorage.setItem('netName', u.username.slice(0, 16)); } catch {} }
    } catch {}
  },
  call(name, ...a) {
    try {
      if (this.kind === 'crazygames') return this.sdk.game[name]?.(...a);
      if (this.kind === 'poki') {
        const map = { loadingStop: 'gameLoadingFinished', gameplayStart: 'gameplayStart', gameplayStop: 'gameplayStop' };
        return map[name] && this.sdk[map[name]]?.();
      }
    } catch {}
  },
  tick() {
    const game = W.__slinger?.game; if (!game) return;
    const st = game.state, prev = this.lastState;
    if (prev === 'loading' && st !== 'loading') this.call('loadingStop');
    const play = st === 'playing' && !this.adBusy;
    if (play !== this.playing) { this.playing = play; this.call(play ? 'gameplayStart' : 'gameplayStop'); }
    // between runs: the chapter-complete screen, or the title after a run
    if (st !== prev && (st === 'complete' || (st === 'menu' && ['playing', 'paused', 'dead', 'complete'].includes(prev)))) this.adBreak();
    this.lastState = st;
    if (this.kind === 'crazygames') this.syncRoom();
  },
  syncRoom() {
    const n = G.net, room = n?.active && n.room && !n.error ? n.room : '';
    const joinable = !!room && !n.started && (n.count?.() ?? 0) < (n.max ?? 5);
    try {
      if (room !== this.room) {
        if (room) { this.sdk.game.updateRoom?.({ roomId: room, isJoinable: joinable }); this.sdk.game.showInviteButton?.({ room }); }
        else { this.sdk.game.leftRoom?.(); this.sdk.game.hideInviteButton?.(); }
        this.room = room; this.joinable = joinable;
      } else if (room && joinable !== this.joinable) { this.sdk.game.updateRoom?.({ roomId: room, isJoinable: joinable }); this.joinable = joinable; }
    } catch {}
  },
  // invite link for the current room through the portal (falls back to the game's own link)
  inviteLink() {
    try { if (this.kind === 'crazygames' && this.room) return this.sdk.game.inviteLink({ room: this.room }); } catch {}
    return G.net?.inviteLink?.() || '';
  },
  async adBreak() {
    if (this.adBusy || performance.now() / 1000 - this.lastAd < MIN_AD_GAP) return;
    if (G.net?.active && G.net.room) return; // never hold up a squad
    this.adBusy = true; this.lastAd = performance.now() / 1000;
    const vol = G.audio?.volume ?? 1, mute = () => G.audio?.setVolume?.(0), unmute = () => G.audio?.setVolume?.(vol);
    try {
      if (this.kind === 'poki') await this.sdk.commercialBreak(mute);
      else if (this.kind === 'crazygames') {
        await new Promise((res) => {
          const done = () => res();
          const t = setTimeout(done, 60000);
          const r = this.sdk.ad?.requestAd?.('midgame', { adStarted: mute, adFinished: () => { clearTimeout(t); done(); }, adError: () => { clearTimeout(t); done(); } });
          if (r?.then) r.then(() => { clearTimeout(t); done(); }, () => { clearTimeout(t); done(); });
          else if (!r && !this.sdk.ad?.requestAd) { clearTimeout(t); done(); }
        });
      }
    } catch {}
    unmute(); this.adBusy = false;
  },
};
Portal.init();
G.portal = Portal;
