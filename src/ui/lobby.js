// PvP front end (UI 24): title extras, queue pill, lobby / ready check / map vote, private-room panel, offline fallback,
// loading tips, map intro lines and the first-time controls overlay. Pure view over G.lobby (PVP_UI_LOBBY.md, owned by
// gameplay 58). Until G.lobby exists it falls back to G.net rooms, so main keeps working. ?lobbydemo=queue|room|ready
// runs a local mock.
import { G, saveData, loadData } from '../game/ctx.js';
import { Input } from '../engine/input.js';
import { qrSVG } from '../util/qr.js';
import { THEMES } from '../player/themes.js';
import { ELEMENTS } from '../player/elements.js';
import { LART } from './lockerart-data.js';

const BACK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOOK_EL = { kael: 'ember', sable: 'storm', oren: 'frost', nadia: 'tide', wren: 'earth', elite_kael: 'ember', revenant_sable: 'storm', patient_zero: 'ember' };
const ELNAME = { ember: 'Vanguard', storm: 'Conductor', frost: 'Warden', tide: 'Mender', earth: 'Bulwark' };

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const mmss = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const CAP = { '1v1': 2, '2v2': 4, '3v3': 6, '5v5': 10, duelrot: 3, quick: 2 };
const MODE_LABEL = { auto: 'Auto · fits the player count', quick: 'Quick match', '1v1': 'Duel 1v1', '2v2': '2v2', '3v3': 'Last Dose 3v3', '5v5': 'Last Dose 5v5', duelrot: 'Duel · winner stays' };

// one line per arena: pick screen header and the round 1 banner
export const MAP_INFO = {
  crucible2: { line: 'The Crucible over lava. Same pit, new fire.' },
  reliquary_bridge: { line: 'A narrow reliquary bridge over the dark. One lane, no hiding.' },
  cryo_spire_deck: { line: 'A frozen spire deck above a black drop. Short, sharp duels.' },
  halcyon_atrium: { line: 'A sunlit atrium around a living Tree. Cover in the planters.' },
  sluiceway: { line: 'A flooded canyon sluice. Take the catwalks or wade the channel.' },
  aegis_kiln: { line: 'A shielded kiln hall. Tunnels, windows and a hot centre.' },
  sanctum_concourse: { line: 'A vast sanctum concourse. Long halls and a contested Tree.' },
  ossuary_spire: { line: 'A bone spire with a sunken sanctuary. Terraces and catacombs.' },
  helios_relay: { line: 'A relay platform in the sky. Sky-bridges, a tall pylon, a drop on every side.' },
};

export const TIPS = [
  'Headshots deal bonus damage. Aim at the glowing eyes.',
  'Mana Deviation drains your life, faster as it rises. Kill an enemy to heal and cut it, or inject a serum (G).',
  'Stand inside the Tree of Life to cleanse Mana Deviation, but not while the other team is in it too.',
  'A kill heals you, cuts your Mana Deviation and pauses the drain for a few seconds. Go on the attack.',
  'The Deviation Tide shrinks the ring. Stay inside it.',
  'Mender\'s Lifeline revives a downed ally from range.',
  'Warden\'s Ice Wall blocks a whole corridor. Use it to cut a lane.',
  'Conductor\'s Static Beacon reveals enemies through walls.',
  'Vanguard\'s Flame Dash leaves a burning trail behind you.',
  'Your ultimate (F) charges with kills and rounds.',
  'Hold Tab to see the scoreboard.',
  'Warm up in the Practice Range while you wait for a match.',
];

const CSS = `
#menu .tag{max-width:440px}
#menu .play-big{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:16px 22px 14px;margin:0 0 10px;border:0;border-left:3px solid #ffd88a;cursor:pointer;color:#1c130b;background:linear-gradient(90deg,#ffd88a,#ffb860 70%,rgba(255,184,96,.75));font:700 38px/1 Rajdhani,sans-serif;letter-spacing:.18em;text-transform:uppercase;box-shadow:0 10px 30px rgba(255,150,60,.25);position:relative;overflow:hidden;opacity:0;transform:translateX(-26px);animation:btnIn .6s cubic-bezier(.2,.8,.2,1) .3s forwards}
#menu .play-big small{font:600 14px/1.2 Rajdhani,sans-serif;letter-spacing:.12em;color:rgba(28,19,11,.75)}
#menu .play-big:hover{filter:brightness(1.08)}#menu .play-big:active{transform:scale(.99)}
#menu .play-big::after{content:"";position:absolute;inset:0 auto 0 -40%;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-18deg);animation:playSweep 3.2s ease-in-out 1.2s infinite}
@keyframes playSweep{0%{left:-40%}35%,100%{left:120%}}
#modeRow{display:flex;gap:6px;margin:0 0 16px;opacity:0;animation:btnIn .6s cubic-bezier(.2,.8,.2,1) .38s forwards;transform:translateX(-26px)}
#modeRow button{flex:1;padding:8px 6px 7px;border:1px solid rgba(232,220,192,.22);background:rgba(10,8,8,.55);color:var(--ink);font:700 15px/1 Rajdhani,sans-serif;letter-spacing:.1em;cursor:pointer;text-transform:uppercase}
#modeRow button small{display:block;font-size:10px;letter-spacing:.16em;opacity:.6;margin-top:3px}
#modeRow button.on{border-color:#ffd88a;color:#ffd88a;background:rgba(60,40,14,.55)}
#modeRow button:hover{border-color:rgba(255,216,138,.6)}
#qPill{position:fixed;top:14px;left:50%;translate:-50% 0;z-index:40;display:none;align-items:center;gap:14px;padding:8px 10px 8px 16px;background:rgba(10,9,10,.88);border:1px solid rgba(255,216,138,.4);border-radius:3px;font:600 15px/1.1 Rajdhani,sans-serif;color:var(--ink);box-shadow:0 10px 30px rgba(0,0,0,.5);backdrop-filter:blur(6px)}
#qPill.on{display:flex}
#qPill .spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,216,138,.25);border-top-color:#ffd88a;animation:qSpin .9s linear infinite}
#qPill b{white-space:nowrap;font-size:18px;color:#ffd88a;letter-spacing:.08em}
#qPill .q-sub{font-size:12px;opacity:.65;letter-spacing:.06em}
#qPill button{padding:6px 12px;border:1px solid rgba(232,220,192,.3);background:transparent;color:var(--ink);font:700 12px Rajdhani;letter-spacing:.16em;text-transform:uppercase;cursor:pointer}
#qPill button:hover{border-color:#ff6a4a;color:#ff8a6a}
@keyframes qSpin{to{transform:rotate(360deg)}}
#lobby{position:fixed;inset:0;z-index:35;display:none;background:radial-gradient(ellipse at 30% 40%,rgba(10,9,12,.55),rgba(6,5,8,.92));color:var(--ink);font-family:Rajdhani,sans-serif;padding:clamp(14px,3vh,34px) clamp(14px,4vw,56px);overflow:auto}
#lobby.on{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);grid-template-rows:auto 1fr auto;gap:14px 28px}
#lobby .lb-hd{grid-column:1/-1;display:flex;align-items:baseline;gap:16px;flex-wrap:wrap}
#lobby .lb-hd h2{font:700 clamp(26px,3.2vw,40px)/1 Cinzel,serif;letter-spacing:.08em;margin:0}
#lobby .lb-hd .lb-mode{font-size:14px;letter-spacing:.24em;text-transform:uppercase;color:#ffd88a}
#lobby .lb-hd .lb-st{margin-left:auto;font-size:15px;opacity:.8;letter-spacing:.08em}
#lobby .teams{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-content:start}
#lobby .teams.solo{grid-template-columns:1fr}#lobby .teams.solo.big .team{display:grid;grid-template-columns:1fr 1fr;column-gap:10px}#lobby .teams.solo.big .team h3{grid-column:1/-1}
#lobby .team h3{margin:0 0 6px;font:700 13px Rajdhani;letter-spacing:.3em;text-transform:uppercase}
#lobby .teams.pick .team h3{display:flex;align-items:center;height:28px}#lobby .team h3 .pk,#lobby .nopick h3 small{letter-spacing:.08em}
#lobby .pk{margin-left:10px;padding:2px 12px;min-height:26px;font:700 12px Rajdhani;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;color:#1c130b;background:#ffd88a;border:0;vertical-align:1px}
#lobby .pk.on{background:none;color:#7ff0b0;cursor:default}#lobby .pk:disabled{opacity:.35;cursor:default}
#lobby .slot .mv{margin-left:6px;width:30px;height:30px;flex:none;border:1px solid rgba(232,220,192,.3);background:rgba(0,0,0,.3);color:var(--ink);cursor:pointer;font-size:12px}
#lobby .slot .mv:hover{border-color:#ffd88a}
#lobby .nopick{margin-top:8px}#lobby .nopick h3{margin:0 0 6px;font:700 13px Rajdhani;letter-spacing:.3em;text-transform:uppercase;opacity:.75}#lobby .nopick h3 small{font-weight:500;text-transform:none;opacity:.7;margin-left:8px}
#lobby .team.A h3{color:var(--team-ally,#7cc8ff)}#lobby .team.B h3{color:var(--team-foe,#ff5d52)}#lobby .team.N h3{color:#e8dcc0}
#lobby .slot{display:flex;align-items:center;gap:10px;height:44px;padding:0 12px;margin-bottom:6px;background:linear-gradient(90deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border-left:3px solid rgba(232,220,192,.2);font-size:17px;font-weight:600}
#lobby .team.A .slot.full{border-left-color:var(--team-ally,#7cc8ff)}#lobby .team.B .slot.full{border-left-color:var(--team-foe,#ff5d52)}
#lobby .slot.me{background:linear-gradient(90deg,rgba(255,216,138,.18),rgba(255,216,138,.03))}
#lobby .slot.empty{border-left-style:dashed;color:rgba(232,220,192,.35);font-weight:500;font-size:14px;letter-spacing:.14em;text-transform:uppercase}
#lobby .slot .rd{margin-left:auto;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:rgba(232,220,192,.45)}
#lobby .slot .rd.ok{color:#7ff0b0}
#lobby .slot .botTag{font-size:11px;letter-spacing:.16em;padding:2px 6px;border:1px solid rgba(232,220,192,.4);color:#ffd88a}
#lobby .slot .host{color:#ffd88a;font-size:13px}
#lobby .slot .ping{font-size:12px;opacity:.5;min-width:44px;text-align:right}
#lobby .bench{grid-column:1/-1;font-size:14px;opacity:.75;letter-spacing:.06em}
#lobby .side{display:flex;flex-direction:column;gap:14px;min-width:0}
#lobby .box{background:rgba(14,12,14,.72);border:1px solid rgba(232,220,192,.14);padding:12px 14px}
#lobby .box h4{margin:0 0 8px;font:700 12px Rajdhani;letter-spacing:.3em;text-transform:uppercase;opacity:.65}
#lobby .inv{display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center}
#lobby .inv .qr{width:104px;height:104px;background:#fff;padding:0;line-height:0}
#lobby .inv .qr svg{width:100%;height:100%}
#lobby .inv .code{font:700 34px/1 Rajdhani;letter-spacing:.3em;color:#ffd88a}
#lobby .inv .url{font-size:12px;opacity:.6;word-break:break-all;margin:4px 0 8px}
#lobby .maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px}
#lobby .maps button{position:relative;text-align:left;padding:8px 10px;border:1px solid rgba(232,220,192,.2);background:rgba(255,255,255,.04);color:var(--ink);font:600 14px/1.1 Rajdhani;cursor:pointer}
#lobby .maps button.on{border-color:#ffd88a;background:rgba(60,40,14,.5)}
#lobby .maps button .v{position:absolute;right:8px;top:7px;font-size:12px;color:#ffd88a}
#lobby .maps button .bar{position:absolute;left:0;bottom:0;height:2px;background:#ffd88a;transition:width .3s}
#lobby .foot{grid-column:1/-1;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
#lobby .foot .tip{flex:1 1 200px;font-size:14px;opacity:.6}
#lobby .lbtn{padding:11px 18px;border:0;font:700 15px Rajdhani;letter-spacing:.16em;text-transform:uppercase;cursor:pointer;color:#1c130b;background:#ffd88a}
#lobby .lbtn.ghost{background:transparent;color:var(--ink);border:1px solid rgba(232,220,192,.35)}
#lobby .lbtn:disabled{opacity:.35;cursor:default}
#lobby .lbtn.ok{background:#7ff0b0}
#lobby .set{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center;font-size:14px}
#lobby .set select,#lobby .set input{background:rgba(0,0,0,.4);color:var(--ink);border:1px solid rgba(232,220,192,.25);font:600 14px Rajdhani;padding:3px 6px}
#rdy{position:fixed;inset:0;z-index:47;display:none;align-items:center;justify-content:center;background:rgba(4,3,5,.72);font-family:Rajdhani,sans-serif;color:var(--ink)}
#rdy.on{display:flex}
#rdy .c{text-align:center;padding:26px 40px 24px;background:linear-gradient(180deg,rgba(24,20,16,.96),rgba(12,10,10,.96));border:1px solid rgba(255,216,138,.45);box-shadow:0 0 60px rgba(255,170,80,.18);min-width:min(420px,90vw)}
#rdy h2{font:700 34px/1 Cinzel,serif;letter-spacing:.12em;margin:0 0 4px;color:#ffd88a}
#rdy p{margin:0 0 16px;opacity:.75;letter-spacing:.16em;text-transform:uppercase;font-size:13px}
#rdy .bar{height:4px;background:rgba(255,255,255,.12);margin:0 0 16px}#rdy .bar i{display:block;height:100%;background:#ffd88a;transform-origin:0 50%}
#rdy .acc{padding:14px 44px;font:700 20px Rajdhani;letter-spacing:.3em;border:0;background:#7ff0b0;color:#0c1a12;cursor:pointer}
#rdy .acc.done{background:transparent;color:#7ff0b0;border:1px solid #7ff0b0;cursor:default}
#rdy .who{display:flex;justify-content:center;gap:5px;margin-top:14px}#rdy .who i{width:14px;height:6px;background:rgba(255,255,255,.2)}#rdy .who i.ok{background:#7ff0b0}
#rdy .count{font:700 64px/1 Rajdhani;color:#ffd88a}
#offline{margin:4px 0 10px;padding:8px 12px;font-size:14px!important;border-left:3px solid #ffd88a;background:rgba(60,40,14,.35);font-size:15px;line-height:1.4}
#offline button{margin-top:8px}
body.touch #ctlFirst{pointer-events:none}
#ctlFirst{position:fixed;inset:0;z-index:46;display:none;align-items:center;justify-content:center;background:rgba(4,3,5,.7);font-family:Rajdhani,sans-serif;color:var(--ink);cursor:pointer}
#ctlFirst.on{display:flex}
#ctlFirst .c{width:min(620px,92vw);padding:20px 24px;background:rgba(14,12,12,.95);border:1px solid rgba(232,220,192,.2)}
#ctlFirst h2{font:700 26px/1 Cinzel,serif;letter-spacing:.1em;margin:0 0 14px;text-align:center}
#ctlFirst .g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#ctlFirst .k{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px;background:rgba(255,255,255,.04);border:1px solid rgba(232,220,192,.12);text-align:center;font-size:14px}
#ctlFirst kbd{font:700 15px Rajdhani;min-width:44px;padding:4px 8px;border:1px solid rgba(232,220,192,.45);border-bottom-width:3px;border-radius:3px;background:rgba(0,0,0,.4)}
#ctlFirst .k b{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#ffd88a}
#ctlFirst .x{text-align:center;margin-top:14px;font-size:13px;letter-spacing:.2em;text-transform:uppercase;opacity:.6}
#loadHint{margin-top:14px;font:500 15px/1.4 Rajdhani,sans-serif;opacity:.7;max-width:520px;text-align:center}
@media (max-width:820px),(max-height:520px){
  #lobby.on{grid-template-columns:1fr 1fr;gap:8px 14px;padding:10px 14px}
  #lobby .lb-hd h2{font-size:22px}#lobby .slot{height:30px;font-size:14px;margin-bottom:4px}
  #lobby .inv .qr{width:70px;height:70px}#lobby .inv .code{font-size:24px}#lobby .box{padding:8px 10px}
  #lobby .lbtn{padding:9px 18px;font-size:14px}#lobby .foot .tip{display:none}
  #menu .play-big{font-size:28px;padding:11px 18px 10px}#modeRow{margin-bottom:8px}#modeRow button{padding:6px 4px}
  #ctlFirst .k{padding:6px 4px;font-size:12px}#ctlFirst h2{font-size:20px;margin-bottom:8px}
  #rdy .c{padding:16px 24px}#rdy h2{font-size:26px}#rdy .count{font-size:44px}
}
@media (max-height:520px){
  #menu .logo{font-size:46px}#menu .logo i{margin-top:6px}#menu .tag,#menu .foot{display:none}#menu .btn{min-height:34px;padding:6px 14px;font-size:16px}
  #lobby.on{height:100vh;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden}#lobby .side{overflow:auto;min-height:0}#lobby>div:nth-child(2){overflow:auto;min-height:0}
  #lobby .slot .ping{display:none}#lobby .slot .rd{font-size:10px;letter-spacing:.1em}#lobby .set{font-size:12px;gap:3px 8px}#lobby .set select,#lobby .set input{font-size:12px;padding:1px 4px}
}
/* UI 35 small-screen + touch audit (800x450, 844x390 phone landscape): 44 px tap targets, nothing off-screen */
@media (max-height:520px){
  #menu .menu-btns{grid-template-columns:1fr 1fr;column-gap:6px;row-gap:4px}#menu .menu-btns>*:not(.btn){grid-column:1/-1}
  #menu .btn{min-height:44px;padding:6px 12px;font-size:16px;align-items:center}#menu .btn .no{display:none}#menu .btn small{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #menu .logo{font-size:40px}#menu .play-big{padding:8px 18px 8px}#modeRow{margin-bottom:4px}#modeRow button{min-height:44px}
  #lobby .slot{height:40px}#lobby .pk{min-height:36px;padding:2px 14px}
  #lobby .set select,#lobby .set input:not([type=checkbox]):not([type=range]){min-height:36px}#lobby .set input[type=checkbox]{width:24px;height:24px}
  #lobby .maps button{min-height:44px}#lobby .lbtn{min-height:44px}
}
#lobby .slot .mv{width:40px;height:40px}#lobby .pk{min-height:36px}

/* queue lobby (PVP_UI_LOBBY.md): tall player cards, one per seat, plus a searching bar */
#qLobby{position:fixed;inset:0;z-index:36;display:none;flex-direction:column;align-items:center;justify-content:center;gap:clamp(10px,2.4vh,26px);padding:clamp(14px,3vh,34px) clamp(14px,4vw,56px);background:radial-gradient(ellipse at 50% 40%,rgba(10,9,12,.5),rgba(6,5,8,.93));color:var(--ink);font-family:Rajdhani,sans-serif}
#qLobby.on{display:flex}
#qLobby h2{margin:0;font:700 clamp(26px,4vw,46px)/1 Cinzel,serif;letter-spacing:.08em;text-align:center}
#qLobby .qlBar{display:flex;align-items:center;gap:18px;flex-wrap:wrap;justify-content:center;font-size:15px;letter-spacing:.1em;text-transform:uppercase}
#qLobby .qlChip{padding:7px 18px;border:1px solid rgba(255,216,138,.45);border-radius:3px;background:rgba(10,9,10,.7);color:#ffd88a;font-weight:700;letter-spacing:.16em}
#qLobby .qlMeta{opacity:.7;font-size:13px}
#qLobby .qlSub{font-size:15px;letter-spacing:.2em;text-transform:uppercase;opacity:.85}
#qLobby .qlCards{display:flex;gap:clamp(10px,2vw,32px);justify-content:center;align-items:center;flex-wrap:nowrap;max-width:100%}
#qLobby .qlTeam{display:flex;flex-direction:column;gap:8px;align-items:center;min-width:0}
#qLobby .qlTeam small{font-size:12px;letter-spacing:.3em;text-transform:uppercase;opacity:.65}
#qLobby .qlTeam:first-child small{color:var(--team-ally,#7cc8ff);opacity:1}#qLobby .qlTeam:last-child small{color:var(--team-foe,#ff5d52);opacity:1}
#qLobby .qlRow{display:flex;gap:clamp(6px,1vw,14px)}
#qLobby .qlVs{font:700 clamp(28px,4.4vw,56px)/1 Cinzel,serif;letter-spacing:.06em;color:#ffd88a;text-shadow:0 0 22px rgba(255,170,80,.5);align-self:center}
.qCard{--c:#ffd88a;position:relative;width:min(190px,max(64px,calc((100vw - 250px) / (var(--n,3) * 2))));flex:none;aspect-ratio:3/5;display:flex;flex-direction:column;border:2px solid var(--c);border-radius:6px 6px 22px 22px;background:linear-gradient(180deg,rgba(24,20,18,.92),rgba(10,8,8,.96));box-shadow:0 0 22px -6px var(--c);overflow:hidden}
.qCard.me{box-shadow:0 0 34px -2px var(--c)}
.qCard .pt{position:relative;flex:1;min-height:0;background:radial-gradient(circle at 50% 30%,rgba(255,255,255,.1),transparent 70%) ,#120e0c;overflow:hidden}
.qCard .pt img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 18%}
.qCard .pt svg.sil{position:absolute;left:12%;right:12%;bottom:0;width:76%;opacity:.35;color:var(--c)}
.qCard .crown{position:absolute;left:6px;top:6px;font-size:18px;line-height:1;color:#ffd88a;text-shadow:0 1px 4px #000}
.qCard .role{position:absolute;right:6px;top:6px;width:26px;height:26px;display:grid;place-items:center;border-radius:50%;border:1px solid var(--c);background:rgba(0,0,0,.6);color:var(--c);font:700 13px/1 Rajdhani}
.qCard .nm{padding:6px 4px 2px;text-align:center;font:700 clamp(12px,1.3vw,18px)/1.05 Rajdhani;letter-spacing:.03em;text-transform:uppercase;background:var(--c);color:#14100a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qCard .lv{padding:0 4px 4px;text-align:center;font:600 11px/1.2 Rajdhani;letter-spacing:.16em;background:var(--c);color:rgba(20,16,10,.8)}
.qCard .rd{padding:7px 4px 9px;text-align:center;font:700 13px/1 Rajdhani;letter-spacing:.2em;color:#7ff0b0}
.qCard .rd.w{color:rgba(232,220,192,.5);animation:qPulse 1.4s ease-in-out infinite}
.qCard.empty{--c:rgba(232,220,192,.3);border-style:dashed;background:rgba(10,8,8,.55);box-shadow:none}
.qCard.empty .pt{display:grid;place-items:center;font:700 clamp(34px,5vw,60px)/1 Cinzel,serif;color:rgba(232,220,192,.25);background:none}
.qCard.empty .nm,.qCard.empty .lv{background:none;color:rgba(232,220,192,.5)}
@keyframes qPulse{50%{opacity:.35}}
#qLobby .qlDock{display:flex;align-items:center;gap:22px;padding:12px 16px 12px 22px;background:rgba(10,9,10,.88);border:1px solid rgba(255,216,138,.4);border-radius:4px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
#qLobby .qlDock .spin{width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,216,138,.25);border-top-color:#ffd88a;animation:qSpin .9s linear infinite}
#qLobby .qlDock b{font-size:20px;letter-spacing:.1em;color:#ffd88a}
#qLobby .qlDock small{display:block;font-size:12px;opacity:.65;letter-spacing:.1em;text-transform:uppercase}
#qLobby .qlCancel{padding:11px 22px;min-height:44px;border:1px solid #ff6a4a;background:rgba(120,30,20,.55);color:#ffd8cc;font:700 15px Rajdhani;letter-spacing:.2em;text-transform:uppercase;cursor:pointer}
#qLobby .qlCancel.go{border-color:#ffd88a;background:rgba(60,40,14,.6);color:#ffd88a}
#qLobby .qlCancel:hover{background:rgba(170,40,26,.75)}
@media (max-height:520px){#qLobby{gap:8px;padding:10px 14px}#qLobby h2{font-size:22px}.qCard{aspect-ratio:3/4}.qCard .rd{padding:4px 2px 5px;font-size:11px}#qLobby .qlDock{padding:6px 10px 6px 14px}}
@media (max-height:520px){#lobby .maps{grid-template-columns:repeat(4,1fr)}#lobby .maps button{padding:5px 6px;font-size:12px}#lobby .box h4{margin-bottom:4px}#lobby .inv .url{display:none}#lobby .side{gap:8px}}
`;

class Lobby {
  constructor() {
    this.built = false; this.cache = {}; this.tipI = Math.floor(Math.random() * TIPS.length); this.tipT = 0;
    this.lastT = performance.now();
    requestAnimationFrame(() => this.loop());
  }
  get menus() { return G.game?.menus; }
  build() {
    if (this.built || !document.body) return; this.built = true;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', `<div id="qPill"><span class="spin"></span><div><b id="qMode">Finding a match</b><div class="q-sub" id="qSub"></div></div><button id="qCancel">Cancel</button></div>
      <div id="qLobby"><button class="backArrow" data-l="qcancel" aria-label="Cancel queue" title="Cancel queue">${BACK_SVG}</button></div><div id="lobby"></div><div id="rdy"><div class="c" id="rdyC"></div></div>
      <div id="ctlFirst"><div class="c" id="ctlFirstC"></div></div>`);
    $('qCancel').addEventListener('click', () => { G.audio?.play('ui'); this.cancel(); });
    $('lobby').addEventListener('click', (e) => this.click(e));
    $('qLobby').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (!b) return; if (b.dataset.l === 'qcancel') { G.audio?.play('ui'); this.cancel(); } else if (b.dataset.l === 'range') { G.audio?.play('ui'); this.startRange(); } });
    $('lobby').addEventListener('change', (e) => this.change(e));
    $('rdy').addEventListener('pointerdown', (e) => { if (e.target.closest('.acc') && !this.accepted) { this.accepted = true; G.audio?.play('unlock'); this.L()?.ready?.(true); } });
    $('ctlFirst').addEventListener('click', () => this.closeCtl());
    // #52 phones: the first touch is often a stick or look drag that never becomes a click. Close on any
    // pointerdown/touchstart (capture, no preventDefault, so the drag still reaches the touch controls), and on
    // touch let touches pass through the card while it fades
    const anyDown = () => { if ($('ctlFirst').classList.contains('on')) this.closeCtl(); };
    window.addEventListener('pointerdown', anyDown, true); window.addEventListener('touchstart', anyDown, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => { if (this.rdyOn && !this.accepted && (e.code === 'Enter' || e.code === 'KeyY')) { e.preventDefault(); e.stopImmediatePropagation(); this.accepted = true; G.audio?.play('unlock'); this.L()?.ready?.(true); } }, true);
    window.addEventListener('keydown', (e) => { if ($('ctlFirst').classList.contains('on')) { e.preventDefault(); this.closeCtl(); } }, true);
    // loading tip under the load bar
    const lt = $('loadTip'); if (lt && !$('loadHint')) { lt.insertAdjacentHTML('afterend', `<div id="loadHint">${esc(TIPS[this.tipI])}</div>`); }
  }
  tip() { return TIPS[this.tipI % TIPS.length]; }
  // ---- lobby state: G.lobby (gameplay 58), else derived from G.net rooms (main-063) ----
  L() {
    if (G.lobbyApi || G.lobby !== undefined) return G.lobby || null;
    const n = G.net; if (!n?.active || !n.room || G.pvp) return null;
    const mode = n.pvp || this.menus?.onMode || '3v3', cap = CAP[mode] || 6;
    return { state: 'room', mode, private: !n.pub, room: n.room, inviteUrl: n.inviteLink?.() || '', size: cap, me: n.id,
      slots: (n.roster || []).map((p) => ({ id: p.id, name: p.name, team: p.team || null, ready: true, host: p.slot === 0 })), fallback: true,
      leave: () => n.leave(), start: () => G.game?.startPvp?.(mode) };
  }
  // ---- actions from the title ----
  quick(mode) {
    // G.lobbyApi (gameplay 58) is always there, even when G.lobby is null: quick() / queue(mode) / create(mode) / join(code)
    const A = G.lobbyApi;
    if (A) { this.offline = false; if (mode) A.queue(mode); else A.quick(); return; }
    // main-063 path: quick-join a public room of this mode through G.net
    const n = G.net, m = this.menus;
    if (!n?.serverUrl?.()) { this.offline = true; m?.showMenu(); return; }
    n.join({ quick: true, name: n.savedName?.(), mode: mode || m?.onMode || '3v3' });
  }
  // no server: Net has no URL, the last join failed, or gameplay 58 says the socket is down
  isOffline() { const n = G.net; if (G.lobbyApi) return G.lobbyApi.online === false; return !n?.serverUrl?.() || (!!n?.error && !n?.room) || !!this.offline; }
  // a mode pick (1v1 / 3v3 / 5v5) always lands on the queue page. No server: a local "offline" queue page with the same cards.
  queueMode(mode) {
    this.menus && (this.menus.onMode = mode);
    if (this.isOffline()) { this.qOff = { mode, t0: performance.now() }; this.menus?.hideAll(); return; }
    this.qOff = null; this.quick(mode);
  }
  offL() { const o = this.qOff; return { state: 'queue', mode: o.mode, size: CAP[o.mode] || 2, queue: { elapsed: (performance.now() - o.t0) / 1000 }, offline: true, me: 'me' }; }
  cancel() { if (this.qOff) { this.qOff = null; this.menus?.showMenu(); return; } const L = this.L(); if (L?.cancel) L.cancel(); else if (L?.leave) L.leave(); else G.net?.leave?.(); this.menus?.showMenu(); }
  startRange() {
    this.qOff = null;
    const g = G.game;
    // gameplay 57: G.game.enterRange(mapId?, { theme?, drill? }) works offline; first visit runs the drill
    if (g?.enterRange) { this.menus?.hideAll(); g.enterRange(); }
    else if (G.rangeUI?.demo) G.rangeUI.demo();
  }
  click(e) {
    const b = e.target.closest('[data-l]'); if (!b) return;
    G.audio?.play('ui');
    const L = this.L(), a = b.dataset.l;
    if (a === 'vote') L?.vote?.(b.dataset.map);
    else if (a === 'ready') L?.ready?.(!L.slots?.find((s) => s.id === L.me)?.ready);
    else if (a === 'team') L?.switchTeam?.();
    else if (a === 'side') L?.switchTeam?.(b.dataset.to);
    else if (a === 'move') L?.moveTeam?.(isNaN(+b.dataset.id) ? b.dataset.id : +b.dataset.id, b.dataset.to === 'N' ? null : b.dataset.to);
    else if (a === 'addbot') L?.addBot?.(b.dataset.to || null);
    else if (a === 'rmbot') L?.removeBot?.(isNaN(+b.dataset.id) ? b.dataset.id : +b.dataset.id);
    else if (a === 'start') L?.start?.();
    else if (a === 'leave') { L?.leave?.(); this.menus?.showMenu(); }
    else if (a === 'copy') { const u = L?.inviteUrl; if (u) navigator.clipboard?.writeText(u).catch(() => {}); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy invite link'; }, 1400); }
    else if (a === 'range') this.startRange();
  }
  change(e) {
    const el = e.target.closest('[data-set]'); if (!el) return;
    const L = this.L(); const k = el.dataset.set, v = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.type === 'number' ? +el.value : el.value;
    L?.setSettings?.({ [k]: v });
  }
  // ---- render ----
  set(id, html) { if (this.cache[id] !== html) { this.cache[id] = html; $(id).innerHTML = html; } }
  loop() {
    requestAnimationFrame(() => this.loop());
    const now = performance.now(), dt = (now - this.lastT) / 1000; this.lastT = now;
    this.build(); if (!this.built) return;
    this.tipT += dt; if (this.tipT > 7) { this.tipT = 0; this.tipI++; const h = $('loadHint'); if (h) h.textContent = this.tip(); }
    let L = this.L(); if (L) this.qOff = null; else if (this.qOff) L = this.offL();
    const st = G.game?.state, inMatch = !!G.pvp || !!G.range;
    const q = L && L.state === 'queue' && (!G.pvp || !!G.range); // the range sets G.pvp too (practice): keep the pill over it
    // queue pill: over the title, and over the range while queued from there
    // full queue lobby on the title; the small pill only while queued from the practice range
    const ql = !!q && !G.range && st === 'menu';
    $('qPill').classList.toggle('on', !!q && !ql);
    if (ql !== this.qlOn) {
      this.qlOn = ql; $('qLobby').classList.toggle('on', ql);
      if (ql) { this.menus?.hideAll(); this.cache.qLobby = null; }
      else if (!inMatch && st === 'menu' && !this.menus?.current && !(L && ['room', 'ready', 'starting'].includes(L.state))) this.menus?.showMenu();
    }
    if (ql) this.renderQueue(L);
    if (q) {
      const qq = L.queue || {};
      $('qMode').textContent = `Finding a match · ${mmss(qq.elapsed)}`;
      $('qSub').textContent = `${MODE_LABEL[L.mode] || L.mode}${qq.estimate ? ` · est. ${mmss(qq.estimate)}` : ''} · ${qq.inQueue ?? 1} in queue` + (G.range && !document.body.classList.contains('touch') ? ' · X to cancel' : '');
    }
    // lobby screen while in a formed or private room (not during a match)
    const lob = !!L && !inMatch && (L.state === 'room' || L.state === 'ready' || L.state === 'starting');
    if (lob !== this.lobOn) { this.lobOn = lob; $('lobby').classList.toggle('on', lob); if (lob) { this.menus?.hideAll(); this.cache.lobby = null; this.lobTip = this.tip(); } else if (!inMatch && st === 'menu' && !this.menus?.current) this.menus?.showMenu(); }
    if (lob) this.renderLobby(L);
    // ready check / starting countdown
    const rd = !!L && (!G.pvp || !!G.range) && (L.state === 'ready' || L.state === 'starting');
    $('rdy').classList.toggle('on', rd); this.rdyOn = rd && L.state === 'ready';
    if (!rd || L.state !== 'ready') this.accepted = false;
    if (rd) this.renderReady(L);
    // title line under PLAY
    if (st === 'menu' && this.menus?.current === 'menu') this.renderTitle(L);
    // first-time controls: first live round or first range visit
    // (not while the range drill runs: the drill teaches the same keys step by step, #48)
    if (!this.ctlShown && !rd && ((G.pvp && G.pvp.phase === 'live' && !G.range) || (G.range && !G.range.drill && !G.range.queued)) && !loadData('seenControls', false)) this.showCtl();
  }
  // queue lobby: one tall card per seat. Filled = me + my party (or G.lobby.slots when gameplay sends them); the rest wait as "?".
  renderQueue(L) {
    const mode = L.mode; let size = Math.max(2, L.size || CAP[mode] || 2); size += size % 2; const qq = L.queue || {};
    const pt = G.lobbyApi?.party, myId = G.net?.uid || G.net?.id, myName = G.net?.savedName?.() || 'You';
    let list;
    if (L.slots?.length) list = L.slots.map((s) => ({ id: s.id, name: s.name, lead: !!s.host, ping: s.ping, me: s.id === L.me }));
    else if (pt?.members?.length) list = pt.members.map((m) => ({ id: m.id, name: m.name, lead: m.id === pt.leader, me: m.id === myId }));
    else list = [{ id: 'me', name: myName, me: true }];
    const cards = list.slice(0, size).map((p) => {
      const s = p.me ? null : G.net?.peers?.get(p.id)?.s, look = p.me ? G.locker?.S?.eq?.look : s?.lk, lvl = p.me ? G.locker?.level : s?.xl;
      const el = look ? LOOK_EL[look] : null, col = ELEMENTS[el]?.css || '#ffd88a', img = look && LART.looks?.[look];
      return `<div class="qCard ${p.me ? 'me' : ''}" style="--c:${col}"><div class="pt">${img ? `<img src="${img}" alt="" draggable="false">` : '<svg class="sil" viewBox="0 0 100 100"><path fill="currentColor" d="M10 100C12 72 30 64 50 64s38 8 40 36z"/><circle fill="currentColor" cx="50" cy="38" r="19"/></svg>'}${p.lead && list.length > 1 ? '<span class="crown" title="Party leader">&#9818;</span>' : ''}<span class="role" title="${esc(ELNAME[el] || 'Role picked in the match')}">${el ? esc(ELEMENTS[el].name[0]) : '?'}</span></div>
        <div class="nm">${esc(p.name || 'Player')}</div><div class="lv">${lvl ? `LVL ${lvl | 0}` : p.me ? 'YOU' : '&nbsp;'}${p.ping != null ? ` · ${p.ping} ms` : ''}</div><div class="rd">&#10003; READY</div></div>`;
    });
    while (cards.length < size) cards.push(`<div class="qCard empty"><div class="pt">?</div><div class="nm">${L.offline ? "Empty" : "Searching"}</div><div class="lv">&nbsp;</div><div class="rd w">${L.offline ? 'OFFLINE' : 'FINDING PLAYER'}</div></div>`);
    const net = G.net, ping = net?.ping ?? net?.latency, party = pt ? `Party ${pt.members?.length || 1}/5` : 'Solo';
    const html = `<h2>${esc(MODE_LABEL[mode] || mode)} queue</h2>
      <div class="qlBar"><span class="qlChip">${esc(MODE_LABEL[mode] || mode)}</span><span class="qlMeta">${esc(party)}${ping ? ` · ${Math.round(ping)} ms` : ''}</span></div>
      <div class="qlSub">Lobby · ${Math.min(list.length, size)}/${size} players</div>
      <div class="qlCards" style="--n:${size / 2}"><div class="qlTeam"><small>Your team</small><div class="qlRow">${cards.slice(0, size / 2).join('')}</div></div><div class="qlVs">VS</div><div class="qlTeam"><small>Enemy team</small><div class="qlRow">${cards.slice(size / 2).join('')}</div></div></div>
      <div class="qlDock">${L.offline ? '' : '<span class="spin"></span>'}<div><b id="qlT"></b><small id="qlS"></small></div>${L.offline ? '<button class="qlCancel go" data-l="range">Practice range</button>' : ''}<button class="qlCancel" data-l="qcancel">${L.offline ? 'Back' : 'Cancel queue'}</button></div>`;
    this.set('qLobby', html + `<button class="backArrow" data-l="qcancel" aria-label="Cancel queue" title="Cancel queue">${BACK_SVG}</button>`);
    if (L.offline) { this.patch('qlT', 'Server offline'); this.patch('qlS', "Can't reach the Slinger server, so no match can be found. Warm up in the practice range."); return; }
    this.patch('qlT', `Searching for match… ${mmss(qq.elapsed)}`);
    this.patch('qlS', `${qq.estimate ? `Estimated ${mmss(qq.estimate)} · ` : ''}${qq.inQueue ?? 1} in queue`);
  }
  renderTitle(L) {
    const m = this.menus; if (!m) return;
    const off = this.isOffline(), mode = m.onMode;
    const pt = G.lobbyApi?.party, ptLead = pt && pt.members?.find((x) => x.id === pt.leader), ptWait = !off && pt && L?.state !== 'queue' && pt.leader !== (G.net?.uid || G.net?.id); // UI 30: party members wait for the leader
    const sub = off ? 'Server offline · bots or practice' : ptWait ? `Party · ${ptLead?.name || 'the leader'} starts the search` : L?.state === 'queue' ? 'In queue' : (mode === 'quick' ? 'Quick match · any mode' : `Queue · ${MODE_LABEL[mode] || mode}`) + (pt && !ptWait ? ` · party of ${pt.members?.length || 1}` : '') + (G.lobbyApi?.inQueue ? ` · ${G.lobbyApi.inQueue} searching` : '');
    const k = sub + off;
    if (this.cache.playTag !== k) {
      this.cache.playTag = k; $('playTag').textContent = sub; $('playLbl').textContent = 'Play';
      // offline: PLAY still opens the Play screen (bots, range); the online mode chips step back
      $('modeRow').style.display = off ? 'none' : ''; $('offline').style.display = off ? '' : 'none';
    }
    document.querySelectorAll('#modeRow [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  }
  renderLobby(L) {
    const me = L.me, mode = L.mode, size = L.size || CAP[mode] || 6, slots = L.slots || [];
    const teamed = mode !== '1v1' && mode !== 'duelrot' && slots.some((s) => s.team);
    const per = teamed ? Math.ceil(size / 2) : size, myTeam = slots.find((s) => s.id === me)?.team || 'A';
    const slotRow = (s) => s ? `<div class="slot full ${s.id === me ? 'me' : ''}">${s.host ? '<span class="host">★</span>' : ''}${esc(s.name)}${s.id === me ? ' <small style="opacity:.6">(you)</small>' : ''}${s.ping != null ? `<span class="ping" data-pid="${esc(s.id)}"></span>` : ''}${s.bot ? '<span class="botTag">BOT</span>' : ''}${s.bench ? '<span class="rd">Sits out</span>' : ''}<span class="rd ${s.ready && !s.bot ? 'ok' : ''}">${L.state === 'room' && !L.fallback && !s.bot ? (s.ready ? 'Ready' : 'Not ready') : ''}</span>${s.bot && L.removeBot ? `<button class="mv" data-l="rmbot" data-id="${esc(s.id)}" title="Remove bot">✕</button>` : ''}</div>` : '<div class="slot empty">Open seat</div>';
    const col = (list, n) => { const out = list.map(slotRow); while (out.length < n) out.push(slotRow(null)); return out.join(''); };
    let teams;
    if (L.teamPick && mode !== '1v1' && mode !== 'duelrot') {
      // gameplay 61 private rooms: pick a side (Join), the host moves anyone (arrow), guests are frozen when locked
      const host0 = slots.find((x) => x.id === me)?.host, locked = !!L.teamLocked, sideN = Math.max(1, Math.ceil(size / 2));
      const mv = (sl, to) => host0 && L.moveTeam && sl.id !== me ? `<button class="mv" data-l="move" data-id="${esc(sl.id)}" data-to="${to}" title="Move to ${to === 'A' ? 'Side A' : to === 'B' ? 'Side B' : 'no side'}">${to === 'A' ? '◀' : to === 'B' ? '▶' : '✕'}</button>` : '';
      const pickRow = (sl, side) => slotRow(sl).replace('</div>', `${side === 'A' ? mv(sl, 'B') : side === 'B' ? mv(sl, 'A') : mv(sl, 'A') + mv(sl, 'B')}</div>`);
      const side = (t) => { const list = slots.filter((x) => x.team === t), out = list.map((x) => pickRow(x, t)); while (out.length < sideN) out.push(slotRow(null)); return out.join(''); };
      const mine = slots.find((x) => x.id === me)?.team || null, free = slots.filter((x) => !x.team);
      const addB = (t) => L.addBot && slots.length < size ? `<button class="pk" data-l="addbot" data-to="${t}">+ Bot</button>` : '';
      const join = (t) => mine === t ? '<span class="pk on">You</span>' : `<button class="pk" data-l="side" data-to="${t}" ${locked ? 'disabled' : ''}>Join</button>`;
      teams = `<div class="teams pick"><div class="team A"><h3>Side A ${join('A')}${addB('A')}</h3>${side('A')}</div><div class="team B"><h3>Side B ${join('B')}${addB('B')}</h3>${side('B')}</div></div>`
        + (free.length ? `<div class="nopick"><h3>No side yet <small>${locked ? 'the host places you' : 'fill the smaller side at Start'}</small></h3>${free.map((x) => pickRow(x, null)).join('')}</div>` : '')
        + (locked ? '<div class="bench">The host has locked the teams.</div>' : '');
    } else if (teamed) {
      const [a, b] = myTeam === 'B' ? ['B', 'A'] : ['A', 'B'];
      teams = `<div class="teams"><div class="team A"><h3>Your team</h3>${col(slots.filter((s) => s.team === a), per)}</div><div class="team B"><h3>Enemy team</h3>${col(slots.filter((s) => s.team === b), per)}</div></div>`;
    } else teams = `<div class="teams solo ${size > 5 ? 'big' : ''}"><div class="team N"><h3>Players · ${slots.length}/${size}</h3>${col(slots, size)}</div></div>`;
    const bench = L.bench?.length ? `<div class="bench">Sitting out this round: ${L.bench.map((id) => esc(slots.find((s) => s.id === id)?.name || id)).join(', ')} (next round rotates in)</div>` : '';
    const inv = L.room ? `<div class="box"><h4>${L.private ? 'Private room' : 'Room'}</h4><div class="inv"><div class="qr">${this.qr(L.inviteUrl)}</div><div><div class="code">${esc(L.room)}</div><div class="url">${esc(L.inviteUrl || '')}</div><button class="lbtn ghost" data-l="copy">Copy invite link</button></div></div></div>` : '';
    let maps = '';
    if (L.maps?.length) {
      const tot = Math.max(1, L.maps.reduce((s, m) => s + (m.votes || 0), 0));
      maps = `<div class="box"><h4>Map vote<span id="lbVT"></span></h4><div class="maps">${L.maps.map((m) => `<button data-l="vote" data-map="${esc(m.id)}" class="${L.myVote === m.id ? 'on' : ''}">${esc(m.name)}${m.votes ? `<span class="v">${m.votes}</span>` : ''}<span class="bar" style="width:${Math.round((m.votes || 0) / tot * 100)}%"></span></button>`).join('')}</div></div>`;
    } else if (L.nextMap) maps = `<div class="box"><h4>Next map</h4><div style="font:700 20px Cinzel,serif">${esc(this.mapName(L.nextMap))}</div><div style="opacity:.65;font-size:14px;margin-top:4px">${esc(MAP_INFO[L.nextMap]?.line || '')}</div></div>`;
    const meS = slots.find((s) => s.id === me), host = !!meS?.host;
    const S = L.settings;
    const sets = host && L.private && S ? `<div class="box"><h4>Room settings</h4><div class="set">
      <span>Mode</span><select data-set="mode">${['auto', '1v1', '2v2', '3v3', '5v5'].map((v) => `<option ${S.mode === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <span>Rounds</span><input type="number" min="3" max="7" data-set="rounds" value="${S.rounds ?? 5}">
      <span>Mana Deviation speed</span><input type="range" min="0.5" max="1.5" step="0.1" data-set="karmaSpeed" value="${S.karmaSpeed ?? 1}">
      <span>Deviation Tide</span><input type="checkbox" data-set="tide" ${S.tide ? 'checked' : ''}>
      ${L.teamPick ? `<span>Lock teams</span><input type="checkbox" data-set="teamLock" ${S.teamLock ? 'checked' : ''}>
      <span>Uneven teams</span><input type="checkbox" data-set="uneven" ${S.uneven === true ? 'checked' : ''} title="Nobody sits out: 3 players play 2v1, 5 play 3v2">` : ''}
    </div></div>` : '';
    const filled = slots.length, need = L.minToStart || size;
    const up = L.upgrade, status = L.state === 'starting' ? 'Starting…' : up ? `Grew to ${MODE_LABEL[up.to] || up.to}${up.added ? ` · ${up.added} joined` : ''}` : filled >= size ? 'Room full' : `Waiting for players · ${filled}/${size}`;
    const ready = meS?.ready;
    const btns = [
      L.fallback ? '' : `<button class="lbtn ${ready ? 'ok' : ''}" data-l="ready">${ready ? 'Ready ✓' : 'Ready up'}</button>`,
      host && L.start && (L.fallback || filled >= need) ? `<button class="lbtn" data-l="start" ${filled < Math.min(need, 2) ? 'disabled' : ''}>Start match</button>` : '',
      (L.teamPick ? L.switchTeam && !L.teamLocked && slots.find((x) => x.id === me)?.team : teamed && L.switchTeam && !G.lobbyApi) ? '<button class="lbtn ghost" data-l="team">Switch side</button>' : '',
      L.addBot && slots.length < size ? '<button class="lbtn ghost" data-l="addbot">Add bot</button>' : '',
      '<button class="lbtn ghost" data-l="range">Practice while waiting</button>',
    ].join('');
    // the tip and timers change often; rebuild only when the structure changes
    const html = `<div class="lb-hd"><button class="backArrow inl" data-l="leave" aria-label="Leave" title="Leave">${BACK_SVG}</button><h2>${L.private ? 'Private room' : 'Lobby'}</h2><span class="lb-mode">${esc(MODE_LABEL[mode] || mode)}${L.preview && L.preview !== mode ? ` · plays ${esc(L.preview)}` : ''}</span><span class="lb-st">${esc(status)}</span></div>
      <div>${teams}${bench}</div><div class="side">${inv}${maps}${sets}</div>
      <div class="foot"><span class="tip">Tip: ${esc(this.lobTip || this.tip())}</span>${btns}</div>`;
    // #49: only rebuild when the structure changes (seats, ready, votes, buttons); timers and pings are patched in
    // place, so a click never lands on a node that was replaced between mousedown and mouseup
    this.set('lobby', html);
    this.patch('lbVT', L.voteTimeLeft != null ? ` · ${Math.ceil(L.voteTimeLeft)}s` : '');
    $('lobby').querySelectorAll('.ping[data-pid]').forEach((e) => { const sl = slots.find((x) => String(x.id) === e.dataset.pid); const t = sl?.ping != null ? `${sl.ping} ms` : ''; if (e.textContent !== t) e.textContent = t; });
  }
  renderReady(L) {
    const slots = L.slots || [], me = slots.find((s) => s.id === L.me), done = !!(this.accepted || me?.ready), touch = document.body.classList.contains('touch');
    if (L.state === 'starting') this.set('rdyC', `<h2>Match starting</h2><p>${esc(MODE_LABEL[L.mode] || L.mode)}${L.nextMap ? ' · ' + esc(this.mapName(L.nextMap)) : ''}</p><div class="count" id="rdyCnt"></div>`);
    else this.set('rdyC', `<h2>Match found</h2><p>${esc(MODE_LABEL[L.mode] || L.mode)} · ${slots.length} players</p>
        <div class="bar"><i id="rdyBar"></i></div>
        <button class="acc ${done ? 'done' : ''}">${done ? 'Accepted' : 'Accept'}</button>${done || touch ? '' : '<p style="margin:8px 0 0;font-size:12px">or press Enter</p>'}
        <div class="who" id="rdyWho">${slots.map(() => '<i></i>').join('')}</div>`);
    // #49: the button above is only rebuilt when it changes state; the live parts are patched
    if (L.state === 'starting') { this.patch('rdyCnt', String(Math.max(0, Math.ceil(L.countdown ?? 0)))); return; }
    const rc = L.readyCheck || { timeLeft: 10, total: 10 }, bar = $('rdyBar');
    const tf = `scaleX(${Math.max(0, Math.min(1, rc.timeLeft / (rc.total || 10))).toFixed(3)})`; if (bar && bar.style.transform !== tf) bar.style.transform = tf;
    const pips = $('rdyWho')?.children; if (pips) slots.forEach((s2, i) => pips[i]?.classList.toggle('ok', !!s2.ready));
  }
  patch(id, text) { const e = $(id); if (e && e.textContent !== text) e.textContent = text; }
  mapName(id) { return { practice_range: 'Practice Range', crucible2: 'The Crucible (Lava)', reliquary_bridge: 'Reliquary Bridge', cryo_spire_deck: 'Cryo-Spire Deck', halcyon_atrium: 'Halcyon Atrium', sluiceway: 'The Sluiceway', aegis_kiln: 'Aegis Kiln', sanctum_concourse: 'Sanctum Concourse', ossuary_spire: 'Ossuary Spire', helios_relay: 'Helios Relay' }[id] || id; }
  qr(url) { if (!url) return ''; if (this.qrFor !== url) { this.qrFor = url; try { this.qrS = qrSVG(url, 3); } catch { this.qrS = ''; } } return this.qrS; }
  // ---- first-time controls ----
  showCtl() {
    this.ctlShown = true;
    const touch = document.body.classList.contains('touch'), ld = G.pvp?.rules === 'lastdose'; // #50: serums only exist in Last Dose
    const th = G.pvp?.players?.find((p) => p.id === G.pvp.me)?.theme || G.range?.theme || 'vanguard', T = THEMES[th];
    const c = ELEMENTS[T?.element]?.css || '#ffd88a';
    const k = (key, name, what) => `<div class="k"><kbd>${key}</kbd><b>${name}</b><span>${what}</span></div>`;
    const sk = (s) => esc(String(T?.skills?.[s] || '').split(/[:(]/)[0].trim());
    const keys = touch
      ? [k('FIRE', 'Primary', sk('lmb')), k('Q', 'Skill', sk('q')), k('E', 'Utility', sk('e')), k('F', 'Ultimate', sk('f')), ld ? k(Input.touch ? 'SERUM' : 'G', 'Serum', 'Inject to lower Mana Deviation') : k(Input.touch ? 'VIAL' : 'H', 'Vial', 'Drink a healing vial (2 a round)'), k('Left stick', 'Move', G.range ? 'Drag right side to look' : 'Half push walks quietly · drag right to look')]
      : [k('LMB', 'Primary', sk('lmb')), k('Q', 'Skill', sk('q')), k('E', 'Utility', sk('e')), k('F', 'Ultimate', sk('f')), ld ? k('G', 'Serum', 'Inject to lower Mana Deviation') : k('H', 'Vial', 'Drink a healing vial (2 a round)'), (G.range ? k('Shift · Space', 'Move', 'Sprint and jump') : k('Shift · C · Space', 'Move', 'Sprint, quiet walk, jump'))]; // gameplay 65: hold C = quiet walk (PvP only; the range uses C for cooldowns)
    this.set('ctlFirstC', `<h2 style="color:${c}">${esc(T?.name || 'Your role')}</h2><div class="g">${keys.join('')}</div><div class="x">${touch ? 'Tap' : 'Press any key'} to fight · Controls are in the pause menu</div>`);
    $('ctlFirst').classList.add('on');
    this.ctlAt = performance.now();
  }
  closeCtl() { if (performance.now() - (this.ctlAt || 0) < 400) return; $('ctlFirst').classList.remove('on'); saveData('seenControls', true); }
}

export const lobbyUI = new Lobby();
G.lobbyUI = lobbyUI;

// ---- ?lobbydemo=queue|room|ready: local mock of G.lobby for screenshots ----
const LD = new URLSearchParams(location.search).get('lobbydemo');
if (LD) {
  const NAMES = ['Ana', 'Kael', 'Sable', 'Oren', 'Nadia', 'Wren'];
  const mk = () => {
    const L = {
      state: LD === 'queue' ? 'queue' : LD === 'ready' ? 'ready' : 'room', mode: '3v3', private: LD === 'room' || LD === 'pick', teamPick: LD === 'pick', preview: LD === 'pick' ? '3v2' : null, room: 'KQRT', inviteUrl: 'http://192.168.1.4:8787/?room=KQRT',
      queue: { inQueue: 5, elapsed: 0, estimate: 25 }, size: 6, minToStart: 2, me: 'p0',
      slots: NAMES.slice(0, LD === 'pick' ? 5 : 4).map((n, i) => ({ id: 'p' + i, name: n, team: LD === 'pick' && i === 4 ? null : i % 2 ? 'B' : 'A', ready: i % 3 === 1, host: i === 0, ping: 20 + i * 9 })),
      readyCheck: { timeLeft: 10, total: 10 }, maps: [{ id: 'halcyon_atrium', name: 'Halcyon Atrium', votes: 2 }, { id: 'sluiceway', name: 'The Sluiceway', votes: 1 }, { id: 'aegis_kiln', name: 'Aegis Kiln', votes: 0 }],
      myVote: 'halcyon_atrium', voteTimeLeft: 14, settings: { mode: 'auto', map: null, rounds: 5, karmaSpeed: 1, tide: true, uneven: 'rotation' },
      cancel() { G.lobby = null; },
      leave() { G.lobby = null; }, ready(on) { L.slots[0].ready = on; }, vote(id) { L.maps.forEach((m) => { if (m.id === L.myVote) m.votes--; }); L.myVote = id; L.maps.find((m) => m.id === id).votes++; },
      switchTeam(t) { L.slots[0].team = t !== undefined ? t : L.slots[0].team === 'A' ? 'B' : 'A'; }, moveTeam(id, t) { const x = L.slots.find((q) => q.id === id); if (x) x.team = t; }, start() { L.state = 'starting'; L.countdown = 3; }, setSettings(o) { Object.assign(L.settings, o); },
    };
    return L;
  };
  G.lobbyApi = { quick() { G.lobby = mk(); G.lobby.state = 'queue'; }, queue(m) { G.lobby = mk(); G.lobby.state = 'queue'; G.lobby.mode = m; }, create(m) { G.lobby = mk(); G.lobby.state = 'room'; G.lobby.private = true; G.lobby.mode = m; }, join() { G.lobby = mk(); G.lobby.state = 'room'; } };
  const go = () => { if (window.__slinger?.game?.state !== 'menu') return setTimeout(go, 300); G.lobby = mk(); };
  setTimeout(go, 300);
  setInterval(() => { const L = G.lobby; if (!L) return; if (L.state === 'queue') L.queue.elapsed += 0.25; if (L.state === 'ready') L.readyCheck.timeLeft = Math.max(0, L.readyCheck.timeLeft - 0.25); if (L.state === 'starting') L.countdown = Math.max(0, L.countdown - 0.25); if (L.voteTimeLeft > 0) L.voteTimeLeft -= 0.25; }, 250);
}
