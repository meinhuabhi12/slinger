// PvP UI: mode-aware overlays for rounds. Pure view: it reads G.pvp every frame and calls hooks on it.
// Gameplay/netcode owns G.pvp; see PVP_UI.md for the state contract. `?pvpdemo=3v3` runs a local mock match.
import { G } from '../game/ctx.js';
import { THEMES, THEME_ORDER } from '../player/themes.js';
import { ELEMENTS } from '../player/elements.js';
import { skillIcon } from './icons.js';
import { Input } from '../engine/input.js';
import { MAP_INFO } from './lobby.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
export const PVP_MODES = { '1v1': { size: 1, target: 5, label: 'Duel' }, '3v3': { size: 3, target: 7, label: '3v3' }, '5v5': { size: 5, target: 7, label: '5v5' } };
// how many of one team may share a theme (plan §2): duel any, 3v3 no duplicates, 5v5 max 2
export const themeLimit = (mode) => (mode === '1v1' ? 99 : mode === '3v3' ? 1 : 2);
const short = (s) => String(s).split(/[:(]/)[0].trim();
const UNLOCK_KIND = { skin: 'Element skin', wrap: 'Hand wrap', title: 'Title', bloom: 'Spawn bloom', veins: 'Veins', look: 'Avatar' };
const col = (th) => (th && THEMES[th] ? ELEMENTS[THEMES[th].element].css : '#e8dcc0');
const FEED_LIFE = 6;

const CSS = `
#pvp{position:fixed;inset:0;pointer-events:none;z-index:12;font-family:Rajdhani,sans-serif;color:var(--ink,#f3ece0);--ally:var(--team-ally,#7cc8ff);--foe:var(--team-foe,#ff5d52)}
#pvp .hide{display:none!important}
#pvpTop{position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px}
#pvpTop .sc{font:700 30px/1 Cinzel,serif;min-width:40px;text-align:center;text-shadow:0 2px 8px #000}
#pvpTop .sc.a{color:var(--ally)}#pvpTop .sc.b{color:var(--foe)}
#pvpTop .clock{min-width:96px;padding:6px 12px 5px;text-align:center;background:linear-gradient(180deg,rgba(14,12,12,.82),rgba(14,12,12,.6));border:1px solid rgba(232,220,192,.22);border-radius:3px}
#pvpTop .clock b{display:block;font:700 26px/1 Rajdhani,sans-serif;letter-spacing:.06em}
#pvpTop .clock small{display:block;font-size:11px;letter-spacing:.24em;text-transform:uppercase;opacity:.65;margin-top:2px}
#pvpTop .clock.frz b{color:#ffd88a}#pvpTop .clock.frz small{color:#ffd88a;opacity:.9}
#pvpTop .clock.low b{color:#ff6a4a;animation:pvpPulse 1s infinite}
#pvpTop .pips{display:flex;gap:4px}#pvpTop .pips.a{flex-direction:row-reverse}
#pvpTop .pip{width:11px;height:18px;border-radius:2px;background:currentColor;box-shadow:0 0 6px currentColor;transform:skewX(-12deg)}
#pvpTop .pips.a{color:var(--ally)}#pvpTop .pips.b{color:var(--foe)}
#pvpTop .pips .pip.turned{background:#a866ff!important;opacity:1;box-shadow:0 0 6px #a866ff}#pvpTop .pips b.alive{font:700 15px/1 Rajdhani,sans-serif;margin:0 4px;min-width:10px;text-align:center}
#pvpFeed .kf .turnd.rg{color:#ff8a5a}
#pvpFeed .kf .turnd{color:#c9a6ff;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:.9em}
.pvpSB .mvpb{font-style:normal;font-size:10px;letter-spacing:.14em;padding:1px 5px;margin-left:6px;background:#ffd36a;color:#1c1408;border-radius:2px}
#pvpTop .pip.dead{background:transparent;box-shadow:none;border:1px solid currentColor;opacity:.4}
#pvpUlt{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:5px 10px;background:rgba(12,10,10,.6);border:1px solid rgba(232,220,192,.16);border-radius:3px}
#pvpUlt kbd{font:700 12px Rajdhani;padding:1px 6px;border:1px solid rgba(232,220,192,.4);border-radius:2px}
#pvpUlt .up{display:flex;gap:4px}#pvpUlt .up i{width:12px;height:12px;transform:rotate(45deg);border:1.5px solid rgba(232,220,192,.45)}
#pvpUlt .up i.on{background:var(--uc,#ffd88a);border-color:var(--uc,#ffd88a);box-shadow:0 0 6px var(--uc,#ffd88a)}
#pvpUlt .lb{font:700 12px Rajdhani;letter-spacing:.2em;text-transform:uppercase;opacity:.7}
#pvpUlt.ready{border-color:var(--uc,#ffd88a);box-shadow:0 0 16px color-mix(in srgb,var(--uc,#ffd88a) 45%,transparent)}#pvpUlt.ready .lb{opacity:1;color:var(--uc,#ffd88a);animation:pvpPulse 1s infinite}
#pvpFeed{position:absolute;top:14px;right:16px;display:grid;gap:4px;justify-items:end}
#pvpFeed .kf{display:flex;align-items:center;gap:7px;padding:4px 10px;font-weight:600;font-size:15px;background:rgba(12,10,10,.7);border-right:3px solid transparent;animation:pvpIn .2s ease-out;transition:opacity .4s}
#pvpFeed .kf.me{border-right-color:#ffd88a;background:rgba(40,30,14,.78)}
#pvpFeed .kf .a{color:var(--ally)}#pvpFeed .kf .b{color:var(--foe)}
#pvpFeed .kf .sk-ico{width:18px;height:18px}
#pvpFeed .kf .hs{width:15px;height:15px;color:#ffd88a}
#pvpHit{position:absolute;left:50%;top:50%;width:30px;height:30px;margin:-15px;opacity:0}
#pvpHit i{position:absolute;left:50%;top:50%;width:3px;height:9px;margin:-4px -1px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.55)}
#pvpHit i:nth-child(1){transform:rotate(45deg) translateY(-10px)}#pvpHit i:nth-child(2){transform:rotate(135deg) translateY(-10px)}
#pvpHit i:nth-child(3){transform:rotate(225deg) translateY(-10px)}#pvpHit i:nth-child(4){transform:rotate(315deg) translateY(-10px)}
#pvpHit.on{animation:pvpHm 1s ease-out}
#pvpHit.head{width:40px;height:40px;margin:-20px}#pvpHit.head i{background:#ffd23a;height:10px;box-shadow:0 0 6px #ffb000}
#pvpHit.head::after{content:"";position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-5px;border:2px solid #ffd23a;transform:rotate(45deg)}
#pvpHit.head.on{animation:pvpHm 1s ease-out}
#pvpHit.kill i{background:#ff3a2a;height:11px}
#pvpDmg{position:absolute;left:50%;top:50%}
#pvpDmg span{position:absolute;font:700 17px/1 Rajdhani,sans-serif;color:#fff;text-shadow:0 1px 3px #000;animation:pvpDn 1s ease-out forwards;white-space:nowrap}
#pvpDmg span.head{color:#ffd23a;font-size:21px}
#pvpBanner{position:absolute;left:0;right:0;top:24%;text-align:center;font:700 44px/1 Cinzel,serif;letter-spacing:.12em;text-shadow:0 3px 14px #000;opacity:0}
#pvpBanner small{display:block;font:600 15px/1.4 Rajdhani,sans-serif;letter-spacing:.3em;text-transform:uppercase;opacity:.8;margin-top:8px}
#pvpBanner.on{animation:pvpBan 2.2s ease-out forwards}
#pvpObj{position:absolute;left:50%;top:76px;translate:-50% 0;padding:4px 12px;font:700 13px/1.2 Rajdhani,sans-serif;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;background:rgba(12,8,8,.72);border:1px solid var(--oc,rgba(232,220,192,.3));color:var(--oc,#f3ece0)}
#pvpObj.oRing{--oc:#ff8a5a}#pvpObj.oRing.oHot{background:rgba(90,20,10,.8);animation:pvpPulse 1s infinite}#pvpObj.oClaim{--oc:#ffd88a}
#pvpCall{position:absolute;left:0;right:0;top:104px;text-align:center;font:700 26px/1 Cinzel,serif;letter-spacing:.14em;text-shadow:0 2px 10px #000;opacity:0;color:var(--cc,#f3ece0)}
#pvpCall small{display:block;font:600 13px/1.4 Rajdhani,sans-serif;letter-spacing:.28em;text-transform:uppercase;opacity:.8;margin-top:4px}
#pvpCall.on{animation:pvpCall 2s ease-out forwards}
@keyframes pvpCall{0%{opacity:0;transform:scale(1.25)}12%{opacity:1;transform:scale(1)}75%{opacity:1}100%{opacity:0}}
#pvp .rmvp{display:inline-flex;align-items:center;gap:10px;margin:2px auto 10px;padding:6px 14px;border:1px solid rgba(255,216,138,.45);background:rgba(255,216,138,.08);animation:rmvp 1.2s ease-out}
#pvp .rmvp small{display:block;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#ffd88a}#pvp .rmvp b{display:block;font:700 18px/1.1 Cinzel,serif}#pvp .rmvp span{font-size:13px;opacity:.75}#pvp .rmvp .ic{width:22px;height:22px}#pvp .rmvp .ic svg{width:100%;height:100%}
@keyframes rmvp{0%{box-shadow:0 0 0 0 rgba(255,216,138,.8);transform:scale(.9);opacity:0}30%{opacity:1;transform:scale(1.04)}100%{box-shadow:0 0 0 18px rgba(255,216,138,0);transform:scale(1)}}
#pvp .scrn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(8,7,8,.55),rgba(8,7,8,.88));pointer-events:auto}
#pvp .card{width:min(900px,94vw);text-align:center;max-height:none;overflow:visible}
#pvp h2{font:700 30px/1.1 Cinzel,serif;letter-spacing:.1em;margin:0}
#pvp .sub{opacity:.7;letter-spacing:.22em;text-transform:uppercase;font-size:13px;margin:6px 0 14px}
#pvp .ring{display:inline-grid;place-items:center;width:58px;height:58px;border-radius:50%;font:700 24px/1 Rajdhani;border:2px solid rgba(232,220,192,.25);background:conic-gradient(#ffd88a calc(var(--p)*1turn),transparent 0) border-box;-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));position:absolute}
#pvp .timer{position:relative;width:58px;height:58px;margin:0 auto 8px;display:grid;place-items:center;font:700 24px/1 Rajdhani}
#pvp .timer.low{color:#ff6a4a}
#pvpCards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;text-align:left}
#pvpCards .pc{position:relative;padding:12px 12px 10px;background:linear-gradient(180deg,rgba(28,24,22,.92),rgba(14,12,12,.92));border:1px solid rgba(232,220,192,.18);border-top:3px solid var(--c);border-radius:3px;cursor:pointer;color:inherit;font:inherit;transition:transform .12s,border-color .12s}
#pvpCards .pc:hover:not(:disabled){transform:translateY(-2px)}
#pvpCards .pc.sel{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 0 22px color-mix(in srgb,var(--c) 40%,transparent)}
#pvpCards .pc:disabled{cursor:not-allowed;opacity:.42;filter:grayscale(.7)}
#pvpCards .pc .hd{display:flex;align-items:center;gap:8px}
#pvpCards .pc .hd .sk-ico{width:30px;height:30px;color:var(--c)}
#pvpCards .pc .nm{font:700 19px/1 Cinzel,serif}
#pvpCards .pc .el{font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:var(--c)}
#pvpCards .pc .job{font-size:14px;opacity:.75;margin:7px 0 6px;min-height:2.4em}
#pvpCards .pc ul{list-style:none;margin:0;padding:0;display:grid;gap:3px;font-size:14px}
#pvpCards .pc li{display:flex;align-items:center;gap:6px}
#pvpCards .pc li .sk-ico{width:16px;height:16px;color:var(--c);flex:none}
#pvpCards .pc li kbd{font:600 11px Rajdhani;min-width:28px;text-align:center;padding:1px 3px;border:1px solid rgba(232,220,192,.3);border-radius:2px;opacity:.75}
#pvpCards .pc .key{position:absolute;top:8px;right:10px;font-size:12px;opacity:.5}
#pvpCards .pc .tk{display:inline-block;margin:6px 0 0;padding:1px 6px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;font-size:11px;color:#0c1418;background:var(--ally);border-radius:2px}
#pvpMates{display:flex;justify-content:center;gap:8px;margin:12px 0 10px;flex-wrap:wrap}
#pvpMates .m{padding:5px 10px;border:1px solid rgba(124,200,255,.3);background:rgba(20,30,40,.5);font-weight:600;font-size:14px;border-radius:2px}
#pvpMates .m.lk{border-color:var(--c);color:var(--c)}
#pvpMates .m em{font-style:normal;opacity:.6;font-weight:500}
#pvp .btn2{pointer-events:auto;font:700 16px Rajdhani;letter-spacing:.2em;text-transform:uppercase;padding:10px 26px;color:#1a120c;background:#ffd88a;border:0;border-radius:2px;cursor:pointer}
#pvp .btn2:disabled{opacity:.35;cursor:default}#pvp .btn2.ghost{background:transparent;color:inherit;border:1px solid rgba(232,220,192,.35)}
#pvp .row{display:flex;gap:10px;justify-content:center;margin-top:14px}
#pvp .lk-note{font-size:13px;opacity:.6;margin-top:6px;letter-spacing:.1em}
.pvpSB{width:100%;border-collapse:collapse;font-size:15px;margin-top:4px}
.pvpSB th{font-weight:600;font-size:11px;letter-spacing:.2em;text-transform:uppercase;opacity:.55;padding:3px 8px;text-align:right}
.pvpSB th:first-child,.pvpSB td:first-child{text-align:left}
.pvpSB td{padding:5px 8px;text-align:right;font-weight:600;border-top:1px solid rgba(232,220,192,.08)}
.pvpSB tr.tA td:first-child{border-left:3px solid var(--ally)}.pvpSB tr.tB td:first-child{border-left:3px solid var(--foe)}
.pvpSB tr.tA{background:linear-gradient(90deg,rgba(124,200,255,.1),transparent 70%)}.pvpSB tr.tB{background:linear-gradient(90deg,rgba(255,93,82,.1),transparent 70%)}
.pvpSB tr.me td{color:#ffd88a}.pvpSB tr.dead td{opacity:.5}
.pvpSB td .who{display:inline-flex;align-items:center;gap:6px}.pvpSB td .sk-ico{width:16px;height:16px}
.pvpSB td.mvp::after{content:" ★";color:#ffd88a}
.pvpSB tr.gap td{border:0;padding:4px}
#pvpRound .card,#pvpTab .card{width:min(560px,92vw);background:rgba(12,10,10,.86);border:1px solid rgba(232,220,192,.16);padding:16px 18px;border-radius:3px}
#pvpTab{background:transparent!important;pointer-events:none!important}
#pvpRound{background:radial-gradient(ellipse at center,rgba(8,7,8,.25),rgba(8,7,8,.6))!important;pointer-events:none!important}
#pvp .res{font:700 34px/1 Cinzel,serif;letter-spacing:.14em}#pvp .res.win{color:var(--ally)}#pvp .res.lose{color:var(--foe)}
#pvp .big{font:700 22px/1 Cinzel,serif;margin:6px 0 2px}#pvp .big .a{color:var(--ally)}#pvp .big .b{color:var(--foe)}
#pvpMatch .card{width:min(640px,94vw)}#pvpMatch .res{font-size:52px}
#pvp .ic{display:inline-flex}#pvp .ic .sk-ico{color:inherit;filter:drop-shadow(0 0 3px currentColor)}
#pvpPick{background:radial-gradient(ellipse at 60% 50%,rgba(8,7,8,.45),rgba(8,7,8,.9))!important}
#pvp .card.ag{width:min(980px,96vw);text-align:left}
#pvp .ag-hd{display:flex;align-items:center;gap:16px;margin-bottom:12px}#pvp .ag-hd .timer{margin:0;flex:none}#pvp .ag-hd .sub{margin:4px 0 0}
#pvp .ag-map{margin:4px 0 0;font-size:14px;opacity:.6;font-style:italic}
#pvp .ag-body{display:grid;grid-template-columns:220px 1fr;gap:16px;margin-bottom:12px}
#pvpMates{display:flex;flex-direction:column;gap:6px;margin:0}
#pvpMates .m{display:flex;align-items:center;gap:10px;padding:8px 10px;border:0;border-left:3px solid rgba(124,200,255,.35);background:linear-gradient(90deg,rgba(124,200,255,.1),rgba(124,200,255,.02));font-weight:600;font-size:16px;border-radius:0}
#pvpMates .m .sk-ico{width:26px;height:26px;color:var(--c)}#pvpMates .m .pl{width:26px;height:26px;border:1px dashed rgba(232,220,192,.3);border-radius:50%}
#pvpMates .m div{display:flex;flex-direction:column;line-height:1.1}#pvpMates .m em{font-size:12px;letter-spacing:.14em;text-transform:uppercase}
#pvpMates .m.lk{border-left-color:var(--c);color:inherit}#pvpMates .m.lk em{color:var(--c);opacity:1}
#pvpMates .m.me{background:linear-gradient(90deg,rgba(255,216,138,.16),rgba(255,216,138,.02))}
#pvpMates h5{margin:0 0 2px;font:700 11px Rajdhani;letter-spacing:.3em;text-transform:uppercase;color:var(--ally)}
#pvpDetail{position:relative;min-height:236px;padding:14px 18px;background:linear-gradient(135deg,color-mix(in srgb,var(--c,#e8dcc0) 16%,rgba(16,14,14,.92)),rgba(12,10,10,.92) 60%);border:1px solid color-mix(in srgb,var(--c,#e8dcc0) 40%,transparent);overflow:hidden}
#pvpDetail .big-ico{position:absolute;right:-20px;top:-16px;opacity:.12}#pvpDetail .big-ico .sk-ico{width:220px;height:220px;color:var(--c)}
#pvpDetail .rn{font:700 40px/1 Cinzel,serif;letter-spacing:.06em;color:var(--c)}#pvpDetail .re{font-size:13px;letter-spacing:.3em;text-transform:uppercase;opacity:.75;margin:4px 0 2px}
#pvpDetail .rj{font-size:17px;opacity:.85;margin:2px 0 12px}
#pvpDetail .sks{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;position:relative}
#pvpDetail .skr{display:flex;gap:10px;align-items:flex-start}#pvpDetail .skr>div{display:flex;flex-direction:column;gap:2px;min-width:0}
#pvpDetail .skr .sk-ico{flex:none;width:30px;height:30px;color:var(--c);padding:2px;border:1px solid color-mix(in srgb,var(--c) 50%,transparent);background:rgba(0,0,0,.3)}
#pvpDetail .skr b{font-size:16px}#pvpDetail .skr b kbd{font:700 10px Rajdhani;padding:0 4px;margin-right:6px;border:1px solid rgba(232,220,192,.4);border-radius:2px;vertical-align:2px}
#pvpDetail .skr span{font-size:13px;opacity:.7;line-height:1.25}
#pvpDetail.none{display:grid;place-items:center;opacity:.6;font-size:18px;letter-spacing:.12em}
#pvpCards{grid-template-columns:repeat(4,1fr)}
#pvpCards .pc{display:flex;align-items:center;gap:10px;padding:10px 12px}
#pvpCards .pc .job,#pvpCards .pc ul{display:none}
#pvpCards .pc .tk{margin:0 0 0 auto}
#pvp .ag-ft{display:flex;align-items:center;gap:14px;margin-top:12px}#pvp .ag-ft #pvpComp{flex:1;font-size:14px;opacity:.75}#pvp .ag-ft #pvpComp b{color:#ffd88a}
#pvp .card.ag .lk-note{text-align:right}
@media (max-height:620px){#pvp .ag-body{grid-template-columns:180px 1fr}#pvpDetail{min-height:0}#pvpDetail .rn{font-size:30px}}
@media (max-height:500px){#pvpPick .card.ag{zoom:.74}#pvp .ag-map,#pvpPick .lk-note{display:none}#pvp .ag-hd{margin-bottom:6px}#pvp .ag-body{grid-template-columns:150px 1fr;margin-bottom:8px}#pvpDetail{padding:10px 12px}#pvpDetail .rn{font-size:26px}#pvpDetail .re{margin-bottom:8px}#pvp .ag-ft{margin-top:8px}}
#pvp .mvpc{display:flex;align-items:center;gap:14px;margin:4px auto 12px;padding:10px 18px;width:max-content;max-width:100%;text-align:left;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,rgba(14,12,12,.9)),rgba(14,12,12,.9));border:1px solid color-mix(in srgb,var(--c) 55%,transparent);box-shadow:0 0 30px color-mix(in srgb,var(--c) 25%,transparent);animation:pvpIn .5s ease-out}
#pvp .mvpc .sk-ico{width:44px;height:44px;color:var(--c)}#pvp .mvpc small{display:block;font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:#ffd88a}
#pvp .mvpc b{display:block;font:700 26px/1.05 Cinzel,serif}#pvp .mvpc span{font-size:14px;opacity:.8}
#pvp .xpb{margin:0 auto 12px;width:min(420px,100%);text-align:left}
#pvp .xpb .xl{display:flex;align-items:baseline;gap:10px;font-size:15px}#pvp .xpb .xl span{margin-left:auto;color:#ffd88a;font-weight:700}
#pvp .xpb .xl em{font-style:normal;font-weight:700;letter-spacing:.2em;text-transform:uppercase;font-size:12px;color:#7ff0b0;animation:pvpPulse 1s infinite}
#pvp .xpb .xt{position:relative;height:8px;margin:4px 0 2px;background:rgba(255,255,255,.1);overflow:hidden}
#pvp .xpb .xt i{position:absolute;left:0;top:0;bottom:0}#pvp .xpb .xt .now{background:linear-gradient(90deg,#ffb860,#ffd88a);width:var(--w);animation:xpFill 1.4s cubic-bezier(.2,.8,.2,1) .4s both}
#pvp .xpb .xt .was{background:rgba(255,216,138,.5);z-index:1}
#pvp .xpb.up .xt .now{background:linear-gradient(90deg,#7ff0b0,#c8ffe4)}
#pvp .xpb .xn{font-size:12px;opacity:.55;text-align:right}
#pvp .xpb .xls{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:12px;color:rgba(243,236,224,.6);margin-top:2px}#pvp .xpb .xls b{color:#ffd88a;font-weight:600}
#pvp .xpb .xun{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px;padding:6px 8px;border:1px solid rgba(127,240,176,.35);background:rgba(127,240,176,.07);font-size:13px}
#pvp .xpb .xun small{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#7ff0b0;margin-right:2px}
#pvp .xpb .xun span{color:#f3ece0}#pvp .xpb .xun span i{font-style:normal;font-size:11px;opacity:.55;margin-left:4px}
#pvp .xpb .xun em{margin-left:auto;font-style:normal;font-size:11px;opacity:.55}
.pvpSB .lv{display:inline-block;min-width:20px;padding:0 4px;margin-right:6px;font-size:11px;line-height:16px;text-align:center;border:1px solid rgba(255,216,138,.4);color:#ffd88a;font-weight:600;vertical-align:1px}
.pvpSB .lv.max{background:#ffd166;color:#1a1208;border-color:#ffd166}
.pvpSB .pt{margin-left:8px;font-size:11px;color:rgba(243,236,224,.5);font-weight:400}.pvpSB .pt.gold{color:#ffd166}
@keyframes xpFill{from{width:0}}
#pvpRecap{position:absolute;left:50%;bottom:120px;translate:-50% 0;width:min(420px,90vw);padding:12px 16px 10px;background:linear-gradient(180deg,rgba(18,10,10,.9),rgba(12,10,10,.86));border:1px solid rgba(255,93,82,.35);border-top:3px solid var(--rc,#ff5d52);animation:pvpIn .3s ease-out}
#pvpRecap .rh{display:flex;align-items:center;gap:12px}#pvpRecap .rh .sk-ico{width:38px;height:38px;color:var(--rc)}
#pvpRecap small{display:block;font-size:11px;letter-spacing:.28em;text-transform:uppercase;opacity:.6}
#pvpRecap b{display:block;font:700 24px/1.1 Cinzel,serif}#pvpRecap .rs{font-size:14px;opacity:.8}
#pvpRecap .hp{margin-left:auto;text-align:right;font:700 20px/1 Rajdhani}#pvpRecap .hp small{font-size:10px}
#pvpRecap table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}#pvpRecap td{padding:3px 4px;border-top:1px solid rgba(232,220,192,.08);text-align:right}#pvpRecap td:first-child{text-align:left}
#pvpRecap td>span{display:inline-flex;vertical-align:-2px;margin-right:6px}#pvpRecap td .sk-ico{width:14px;height:14px;color:inherit}#pvpRecap .rh .ic .sk-ico{color:var(--rc)}
#pvpRecap .hd{color:#ffd23a}
#pvpProt{position:absolute;left:50%;top:calc(50% + 46px);translate:-50% 0;padding:3px 10px;font:700 12px/1 Rajdhani;letter-spacing:.18em;text-transform:uppercase;color:#cfefff;background:rgba(30,60,90,.7);border:1px solid rgba(160,220,255,.5);border-radius:2px}
#pvpHit.prot i{background:#9ad8ff;height:7px}#pvpHit.prot::after{content:"Protected";position:absolute;left:50%;top:26px;translate:-50% 0;font:700 11px Rajdhani;letter-spacing:.16em;text-transform:uppercase;color:#9ad8ff;white-space:nowrap}
@media (max-height:500px){#pvpRecap{zoom:.75;bottom:90px}}
#pvpSpec{position:absolute;left:50%;bottom:96px;translate:-50% 0;min-width:min(380px,92vw);padding:8px 14px 9px;background:rgba(10,8,10,.78);border:1px solid rgba(232,220,192,.2);border-top:2px solid var(--sc,#e8dcc0);text-align:center;pointer-events:none;animation:pvpIn .3s ease-out}
#pvpSpec .sh{display:flex;align-items:center;justify-content:center;gap:10px}
#pvpSpec small{display:block;text-align:left;font:700 11px Rajdhani;letter-spacing:.3em;text-transform:uppercase;opacity:.6}
#pvpSpec b{display:block;text-align:left;font:700 20px/1.1 Cinzel,serif}#pvpSpec .ic{width:26px;height:26px;color:var(--sc)}#pvpSpec .ic svg{width:100%;height:100%}
#pvpSpec .rl{font-size:13px;opacity:.7}#pvpSpec .n{font:600 12px Rajdhani;opacity:.55}
#pvpSpec .lf{height:4px;margin:6px auto 5px;width:min(260px,70%);background:rgba(255,255,255,.12)}#pvpSpec .lf i{display:block;height:100%;background:var(--sc);transform-origin:left}
#pvpSpec .ks{font:600 12px Rajdhani;letter-spacing:.06em;opacity:.7}#pvpSpec .ks kbd{font:inherit;padding:0 5px;border:1px solid rgba(232,220,192,.35);margin:0 3px}
#pvpSpec.free{--sc:#9fd8ff}
@media (max-height:500px){#pvpSpec{zoom:.8;bottom:80px}#pvpCall{zoom:.75;top:76px}#pvpObj{zoom:.8;top:56px}}
@keyframes pvpPulse{50%{opacity:.55}}
@keyframes pvpIn{from{transform:translateX(20px);opacity:0}}
@keyframes pvpHm{0%{opacity:1;transform:scale(1.35)}12%{opacity:1;transform:scale(1)}65%{opacity:1}100%{opacity:0}}
@keyframes pvpDn{0%{opacity:1;transform:translateY(0) scale(1.15)}100%{opacity:0;transform:translateY(-34px) scale(.95)}}
@keyframes pvpBan{0%{opacity:0;transform:scale(1.1)}12%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}
body.pvp #objective,body.pvp #waypoint,body.pvp #locCard,body.pvp #team,body.pvp #allyMarks,body.pvp #altarCard,body.pvp #waitCard,body.pvp #bossbar,body.pvp #compass,body.pvp #subtitle,body.pvp #hint,body.pvp #hitmarker,body.pvp #wrath{display:none!important}
@media (max-height:620px){#pvp .card{zoom:.82}#pvpTop{zoom:.82}#pvpFeed{zoom:.85}#pvpUlt{zoom:.85}}
@media (max-height:500px){#pvpMatch.m5 .card,#pvpRound.m5 .card{zoom:.56}#pvp .card{zoom:.7}#pvpPick .card{zoom:.64}#pvpMatch .card,#pvpRound .card{zoom:.62}#pvpMatch .res{font-size:40px}.pvpSB td{padding:3px 8px}#pvp .timer{margin-bottom:2px}#pvp .sub{margin:4px 0 8px}#pvpTop{zoom:.72}#pvpFeed{zoom:.75}#pvpUlt{zoom:.75;bottom:12px}#pvpCards .pc .job{display:none}#pvpBanner{zoom:.75}
  #pvpMatch .row .btn2,#pvpRound .row .btn2{min-height:68px;font-size:19px;padding-left:26px;padding-right:26px}#pvpPick #pvpLock{min-height:66px;min-width:160px}}
`;
const HTML = `
<div id="pvpTop"><div class="pips a" id="pvpPipsA"></div><div class="sc a" id="pvpScA">0</div>
  <div class="clock" id="pvpClock"><b id="pvpTime">1:40</b><small id="pvpRnd">Round 1</small></div>
  <div class="sc b" id="pvpScB">0</div><div class="pips b" id="pvpPipsB"></div></div>
<div id="pvpFeed"></div>
<div id="pvpUlt" class="hide"><kbd>F</kbd><div class="up" id="pvpUltP"></div><span class="lb" id="pvpUltL">Ultimate</span></div>
<div id="pvpHit"><i></i><i></i><i></i><i></i></div><div id="pvpDmg"></div>
<div id="pvpBanner"></div><div id="pvpRecap" class="hide"></div><div id="pvpProt" class="hide"></div><div id="pvpSpec" class="hide"></div><div id="pvpCall"></div><div id="pvpObj" class="hide"></div>
<div id="pvpPick" class="scrn hide"><div class="card ag">
  <div class="ag-hd"><div class="timer" id="pvpPickT"><span class="ring" id="pvpPickR"></span><span id="pvpPickN">15</span></div>
    <div><h2>Choose your role</h2><p class="sub" id="pvpPickSub"></p><p class="ag-map" id="pvpPickMap"></p></div></div>
  <div class="ag-body"><div id="pvpMates"></div><div id="pvpDetail"></div></div>
  <div id="pvpCards"></div>
  <div class="ag-ft"><span id="pvpComp"></span><button class="btn2" id="pvpLock" disabled>Lock in</button></div>
  <div class="lk-note" id="pvpLkNote">Click a role or press 1-5, then Enter</div>
</div></div>
<div id="pvpRound" class="scrn hide"><div class="card" id="pvpRoundC"></div></div>
<div id="pvpTab" class="scrn hide"><div class="card" id="pvpTabC"></div></div>
<div id="pvpMatch" class="scrn hide"><div class="card" id="pvpMatchC"></div></div>`;

class PvpUI {
  constructor() {
    this.seen = new Map(); // feed id -> first-seen time
    this.tab = false; this.built = false; this.sel = null; this.cache = {};
    requestAnimationFrame(() => this.loop());
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
  }
  build() {
    if (this.built) return; this.built = true;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = document.createElement('div'); root.id = 'pvp'; root.innerHTML = HTML; document.body.appendChild(root);
    $('pvpCards').addEventListener('click', (e) => { const b = e.target.closest('.pc'); if (b && !b.disabled) this.choose(b.dataset.th); });
    $('pvpLock').addEventListener('click', () => this.lock());
    root.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) this.call({ again: 'onRematch', queue: 'onQueue' }[a.dataset.act] || 'onLeave'); });
    this.registerSounds();
  }
  registerSounds() {
    const A = G.audio; if (!A?.S || A.S.pvpHead) return;
    A.S.pvpHit = function (t, o) { this._osc('triangle', 2400, 1800, t, 0.05, o, 0.25); };
    A.S.pvpHead = function (t, o) { this._osc('sine', 2900, 2900, t, 0.22, o, 0.4); this._osc('sine', 4350, 4300, t + 0.01, 0.18, o, 0.18); this._noise(t, 0.04, o, { type: 'highpass', f0: 6000, peak: 0.3 }); };
    A.S.pvpKill = function (t, o) { this._osc('sine', 180, 90, t, 0.18, o, 0.6); this._osc('triangle', 1600, 1600, t + 0.04, 0.2, o, 0.25); };
  }
  call(name, ...a) { const P = G.pvp; if (P && typeof P[name] === 'function') P[name](...a); }
  me() { const P = G.pvp; return P?.players?.find((p) => p.id === P.me); }
  // ---- input ----
  key(e, down) {
    const P = G.pvp; if (!P) return;
    if (e.code === 'Tab') { e.preventDefault(); this.tab = down && P.phase === 'live'; return; }
    if (!down || P.phase !== 'pick') return;
    const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (i >= 0) { const th = THEME_ORDER[i]; if (this.allowed(th)) this.choose(th); }
    if (e.code === 'Enter') this.lock();
  }
  taken(th) { // teammates (not me) who picked th
    const P = G.pvp;
    return (P.players || []).filter((p) => p.team === P.myTeam && p.id !== P.me && p.theme === th && p.locked);
  }
  allowed(th) { return this.taken(th).length < themeLimit(G.pvp.mode); }
  choose(th) {
    const m = this.me(); if (!m || m.locked) return;
    this.sel = th; m.theme = th; G.audio?.play('ui'); this.call('onPick', th);
  }
  lock() {
    const m = this.me(); if (!m || m.locked || !this.sel || !this.allowed(this.sel)) return;
    m.locked = true; G.audio?.play('unlock'); this.call('onLock', this.sel);
    if (window.__slinger?.game?.state === 'playing') { this.wantsCursor = false; Input.cursorFree = false; Input.lock(true); } // click/Enter is a user gesture: grab the mouse back for the round
  }
  // ---- game -> UI events ----
  // server-confirmed hit on an enemy: { dmg, head, kill }
  hit({ dmg = 0, head = false, kill = false, prot = false } = {}) {
    this.build();
    const el = $('pvpHit'); el.className = ''; void el.offsetWidth;
    // prot: the shot landed on a spawn-protected player (gameplay 59): pale marker, no damage
    el.className = 'on' + (prot ? ' prot' : head ? ' head' : '') + (kill ? ' kill' : '');
    if (prot) { G.audio?.play('pvpHit'); return; }
    G.audio?.play(kill ? 'pvpKill' : head ? 'pvpHead' : 'pvpHit');
    if (dmg > 0) {
      const s = document.createElement('span'); s.className = head ? 'head' : ''; s.textContent = Math.round(dmg);
      s.style.left = (18 + Math.random() * 14) + 'px'; s.style.top = (-30 - Math.random() * 14) + 'px';
      $('pvpDmg').appendChild(s); setTimeout(() => s.remove(), 1050);
    }
  }
  banner(a, b) { const el = $('pvpBanner'); el.innerHTML = `${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  // ---- render ----
  set(id, html) { if (this.cache[id] !== html) { this.cache[id] = html; $(id).innerHTML = html; } }
  loop() {
    requestAnimationFrame(() => this.loop());
    const P = G.pvp;
    if (!P) { this.wantsCursor = false; Input.cursorFree = false; if (this.built && this.on) { $('pvp').classList.add('hide'); document.body.classList.remove('pvp'); this.on = false; } return; }
    this.build();
    if (!this.on) { $('pvp').classList.remove('hide'); document.body.classList.add('pvp'); this.on = true; this.cache = {}; }
    if (P.phase !== this.phase) this.enter(P.phase, this.phase);
    this.phase = P.phase;
    if (this.wantsCursor && Input.locked) Input.unlock(); // a late lock (arena finished loading after the pick screen came up) must not keep aim mode
    const show = (id, v) => $(id).classList.toggle('hide', !v);
    const live = P.phase === 'live' || P.phase === 'round';
    show('pvpTop', live); show('pvpFeed', live); show('pvpPick', P.phase === 'pick');
    show('pvpRound', P.phase === 'round'); show('pvpMatch', P.phase === 'match');
    $('pvpMatch').classList.toggle('m5', P.mode === '5v5'); $('pvpRound').classList.toggle('m5', P.mode === '5v5'); show('pvpTab', this.tab && P.phase === 'live');
    if (live) { this.top(P); this.feed(P); }
    if (P.phase === 'live') this.callouts(P);
    this.objChip(P);
    this.recapProt(P, live);
    this.ult(P, P.phase === 'live');
    if (P.phase === 'pick') this.pick(P);
    if (P.phase === 'round') this.set('pvpRoundC', this.roundCard(P));
    if (P.phase === 'match') this.set('pvpMatchC', this.matchCard(P));
    if (this.tab && P.phase === 'live') this.set('pvpTabC', `<p class="sub">${esc(P.map || '')} · ${esc(PVP_MODES[P.mode]?.label || P.mode)} · first to ${this.target(P)}</p>${this.board(P, false)}`);
  }
  // gameplay 59: death recap (G.pvp.recap, set while I'm dead) and spawn protection (G.pvp.prot seconds left)
  recapProt(P, live) {
    const R = live && !P.practice && !P.spec?.on ? P.recap : null;
    $('pvpRecap').classList.toggle('hide', !R);
    if (R) {
      const k = R.killer, th = k?.theme, c = R.cause === 'karma' ? '#a866ff' : col(th);
      $('pvpRecap').style.setProperty('--rc', c);
      const part = R.part === 'head' ? ' · headshot' : '';
      const head = R.cause === 'karma' ? `<span class="ic" style="color:#a866ff">${skillIcon('mender', 'q')}</span><div><small>Drained</small><b>Mana Deviation drained your life</b><span class="rs">${R.serums != null ? `${R.serums} serum${R.serums === 1 ? '' : 's'} left` : ''}</span></div>`
        : R.cause === 'ring' ? `<div><small>Down</small><b>Caught by the ring</b><span class="rs">Stay inside the circle as it closes</span></div>`
        : R.cause === 'self' || !k ? `<div><small>Down</small><b>You took yourself out</b></div>`
        : `<span class="ic">${skillIcon(th, R.slot || 'lmb')}</span><div><small>Killed by</small><b>${esc(k.name)}</b><span class="rs">${th ? THEMES[th].name : ''}${R.slot ? ' · ' + esc(short(THEMES[th]?.skills?.[R.slot] || R.slot)) : ''}${part}${k.dist != null ? ` · ${Math.round(k.dist)} m` : ''}</span></div><div class="hp"><small>Their life</small>${k.alive === false ? 'dead' : `${Math.round(k.hp ?? 0)}/${Math.round(k.max ?? 100)}`}</div>`;
      const log = (R.log || []).slice(0, 4).map((r) => `<tr><td><span style="color:${col(r.theme)}">${skillIcon(r.theme, r.slot || 'lmb')}</span>${esc(r.name)}</td><td>${Math.round(r.dmg || 0)} dmg</td><td>${r.hits || 0} hit${r.hits === 1 ? '' : 's'}${r.heads ? ` · <span class="hd">${r.heads} head</span>` : ''}</td></tr>`).join('');
      this.set('pvpRecap', `<div class="rh">${head}</div>${log ? `<table>${log}</table>` : ''}`);
    }
    this.specBar(P, live);
    const pr = live && P.prot > 0 && P.phase === 'live';
    $('pvpProt').classList.toggle('hide', !pr);
    if (pr) { const t = `Spawn protection ${P.prot.toFixed(1)}s`; if (this.cache.prot !== t) { this.cache.prot = t; $('pvpProt').textContent = t; } }
  }
  // gameplay 61 spectating: G.pvp.spec = { on, mode follow|free, id, name, theme, team, hp, max, alive, index, count, canFree }.
  // Built when the watched player / mode changes; the life bar is patched in place.
  specBar(P, live) {
    const S = live && !P.practice ? P.spec : null, on = !!S?.on;
    $('pvpSpec').classList.toggle('hide', !on); if (!on) return;
    const free = S.mode === 'free', touch = document.body.classList.contains('touch'), bench = !!(P.benched || S.canFree);
    const el = $('pvpSpec'); el.classList.toggle('free', free);
    if (!free) el.style.setProperty('--sc', col(S.theme));
    const keys = free ? (touch ? 'Free cam' : '<kbd>WASD</kbd> move <kbd>Space</kbd><kbd>C</kbd> up / down <kbd>Shift</kbd> fast <kbd>V</kbd> follow a player')
      : touch ? 'Tap to switch player' : `<kbd>LMB</kbd> next <kbd>RMB</kbd> previous${S.canFree ? ' <kbd>V</kbd> free cam' : ''}`;
    const head = free ? `<div class="sh"><div><small>${bench ? 'Sitting out' : 'Spectating'}</small><b>Free cam</b></div></div>`
      : `<div class="sh"><span class="ic">${skillIcon(S.theme, 'f')}</span><div><small>${bench ? 'Sitting out · watching' : 'Watching'}</small><b>${esc(S.name || '')}</b></div><span class="rl">${S.theme && THEMES[S.theme] ? THEMES[S.theme].name : ''}${S.count > 1 ? `<span class="n"> · ${(S.index ?? 0) + 1}/${S.count}</span>` : ''}</span></div><div class="lf"><i id="pvpSpecLf"></i></div>`;
    this.set('pvpSpec', `${head}<div class="ks">${keys}</div>`);
    const lf = $('pvpSpecLf'); if (lf) { const t = `scaleX(${Math.max(0, Math.min(1, (S.alive === false ? 0 : S.hp || 0) / (S.max || 100))).toFixed(3)})`; if (lf.style.transform !== t) lf.style.transform = t; }
  }
  enter(ph, prev) {
    const P = G.pvp;
    // the pick and match screens need a cursor; wantsCursor stops main.js from pausing on unlock
    this.wantsCursor = ph === 'pick' || ph === 'match';
    Input.cursorFree = this.wantsCursor;
    if (this.wantsCursor) Input.lockFailed = false; // an earlier refused re-lock must not leave the cursor steering the view
    if (ph === 'live' || ph === 'freeze') { if (G.player) G.player.pitch = 0; if (!Input.locked && !Input.touch) window.__slinger?.game?.menus?.lockFallback?.(true); } // round start: level view, and a 'click to capture the mouse' hint if the lock was refused
    if (this.wantsCursor) Input.unlock();
    if (ph === 'pick') this.sel = this.me()?.theme || null;
    if (ph === 'live') { this.alive = null; this.roundFeed = (P.feed || []).reduce((m, f) => Math.max(m, f.id || 0), 0); }
    if (ph === 'live' && prev && prev !== 'live') this.banner(`Round ${P.round}`, P.round === 1 ? 'Eliminate the enemy team' : this.isMatchPoint(P));
  }
  target(P) { return P.target || PVP_MODES[P.mode]?.target || 7; }
  // UI 34 announcer callouts: one short line under the score bar when a team's alive count drops to 1 or 0.
  // Written only on the event (alive counts are compared each frame, no DOM writes otherwise).
  callout(a, b, c) { const el = $('pvpCall'); el.style.setProperty('--cc', c || '#f3ece0'); el.innerHTML = `${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  callouts(P) {
    if (P.practice || !P.players?.length) return;
    const [a, b] = this.sides(P), pl = P.players, mine = pl.filter((p) => p.team === a), them = pl.filter((p) => p.team === b);
    const up = (l) => l.filter((p) => p.alive !== false).length, now = { a: up(mine), b: up(them) }, was = this.alive;
    this.alive = now; if (!was) return;
    if (now.b === 0 && was.b > 0 && them.length > 1) this.callout('Team wiped', 'Enemy team eliminated', 'var(--ally)');
    else if (now.b === 1 && was.b > 1) this.callout('One enemy left', '', 'var(--foe)');
    if (now.a === 1 && was.a > 1 && mine.length > 1 && now.b > 0) {
      const last = mine.find((p) => p.alive !== false);
      if (last?.id === P.me) this.callout('Last one standing', `${now.b} enem${now.b === 1 ? 'y' : 'ies'} left · it's on you`, '#ffd88a');
      else this.callout('Last one standing', last?.name || '', 'var(--ally)');
    }
  }
  // gameplay 66/67: one chip under the score bar. Duel ring: "Ring closes in N s" -> "Ring closing · N s" ->
  // "Ring closed". Last Dose early claim: "Claim the Tree: +1 ult · N s" while my team hasn't claimed.
  objChip(P) {
    let t = '', cls = '';
    const R = P.ring, C = P.claim;
    if (P.phase === 'live' && !P.practice && R) {
      if (R.in > 0) { t = `Ring closes in ${Math.ceil(R.in)} s`; cls = R.in <= 5 ? 'oRing oHot' : 'oRing'; }
      else if (R.end > 0) { t = `Ring closing · ${Math.ceil(R.end)} s`; cls = 'oRing oHot'; }
      else { t = 'Ring closed · stay inside'; cls = 'oRing oHot'; }
    } else if (P.phase === 'live' && !P.practice && C && C.left > 0 && !C[P.myTeam]) { t = `Claim the Tree: +${C.ult || 1} ult · ${Math.ceil(C.left)} s`; cls = 'oClaim'; }
    const k = t + cls; if (this.cache.obj === k) return; this.cache.obj = k;
    const el = $('pvpObj'); el.classList.toggle('hide', !t); el.className = t ? cls : 'hide'; el.textContent = t;
  }
  // round MVP: most takedowns this round (feed since the round began), ties by first to get there
  roundMvp(P) {
    const n = new Map(); for (const f of P.feed || []) if (f.id > (this.roundFeed || 0) && f.killer != null && f.cause !== 'turned') n.set(f.killer, (n.get(f.killer) || 0) + 1);
    let best = null; for (const [id, k] of n) if (!best || k > best.k) best = { id, k };
    const p = best && (P.players || []).find((x) => x.id === best.id); if (!p) return '';
    // the round card is rebuilt every second (countdown): keep the flash running instead of restarting it
    if (this.rmvpFor !== this.roundFeed) { this.rmvpFor = this.roundFeed; this.rmvpAt = performance.now(); }
    const d = Math.min(5, (performance.now() - this.rmvpAt) / 1000).toFixed(2);
    return `<div class="rmvp" style="--c:${col(p.theme)};animation-delay:-${d}s"><span class="ic" style="color:${col(p.theme)}">${skillIcon(p.theme, 'f')}</span><div style="text-align:left"><small>Round MVP</small><b>${esc(p.name)}</b></div><span>${best.k} takedown${best.k === 1 ? '' : 's'}</span></div>`;
  }
  isMatchPoint(P) { const t = this.target(P) - 1; return P.score?.A === t || P.score?.B === t ? 'Match point' : ''; }
  // my team is always drawn on the left in ally colour
  sides(P) { const a = P.myTeam || 'A'; return [a, a === 'A' ? 'B' : 'A']; }
  top(P) {
    const [a, b] = this.sides(P), pl = P.players || [];
    $('pvpScA').textContent = P.score?.[a] ?? 0; $('pvpScB').textContent = P.score?.[b] ?? 0;
    const t = Math.max(0, P.phase === 'live' ? P.timeLeft ?? 0 : 0), fz = P.phase === 'live' && P.freeze > 0;
    // optional G.pvp.freeze: seconds of pre-round lock while phase is 'live'
    $('pvpTime').textContent = fz ? `0:0${Math.ceil(P.freeze)}` : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    $('pvpClock').classList.toggle('low', P.phase === 'live' && !fz && t <= 10);
    $('pvpClock').classList.toggle('frz', !!fz);
    $('pvpRnd').textContent = fz ? 'Get ready' : `Round ${P.round || 1}`;
    // pips per player (turned = purple) plus an alive count
    const pips = (tm) => { const ps = pl.filter((p) => p.team === tm); return ps.map((p) => `<i class="pip ${p.turned ? 'turned' : p.alive === false ? 'dead' : ''}"></i>`).join('') + `<b class="alive">${ps.filter((p) => p.alive !== false).length}</b>`; };
    this.set('pvpPipsA', pips(a)); this.set('pvpPipsB', pips(b));
  }
  // optional G.pvp.ult / ultMax: one pip per point (1 per kill, 1 per round), glows when ready
  ult(P, on) {
    const max = P.ultMax | 0, el = $('pvpUlt');
    el.classList.toggle('hide', !on || max <= 0); if (!on || max <= 0) return;
    const n = Math.min(max, Math.max(0, P.ult | 0)), ready = n >= max;
    el.style.setProperty('--uc', col(this.me()?.theme));
    el.classList.toggle('ready', ready);
    this.set('pvpUltP', Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''));
    $('pvpUltL').textContent = ready ? 'Ult ready' : `${n}/${max}`;
  }
  feed(P) {
    const now = performance.now() / 1000, pl = P.players || [], [a] = this.sides(P);
    const by = (id) => pl.find((p) => p.id === id) || { name: '?', team: '' };
    const rows = (P.feed || []).filter((f) => { if (!this.seen.has(f.id)) this.seen.set(f.id, now); return now - this.seen.get(f.id) < FEED_LIFE; }).slice(-5);
    const hs = '<svg class="hs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="10" r="6"/><path d="M9 21h6M12 16v5"/><circle cx="12" cy="10" r="1.5" fill="currentColor"/></svg>';
    this.set('pvpFeed', rows.map((f) => {
      const k = by(f.killer), v = by(f.victim), mine = f.killer === P.me || f.victim === P.me;
      const tc = (p) => (p.team === a ? 'a' : 'b');
      if (f.cause === 'ring') return `<div class="kf ${mine ? 'me' : ''}"><span class="${tc(v)}">${esc(v.name)}</span><span class="turnd rg">the ring</span></div>`;
      if (f.cause === 'turned' || !f.killer) return `<div class="kf ${mine ? 'me' : ''}"><span class="${tc(v)}">${esc(v.name)}</span><span class="turnd">drained</span></div>`;
      return `<div class="kf ${mine ? 'me' : ''}"><span class="${tc(k)}">${esc(k.name)}</span><span class="ic" style="color:${col(f.theme || k.theme)}">${skillIcon(f.theme || k.theme, f.slot || 'lmb')}</span>${f.head ? hs : ''}<span class="${tc(v)}">${esc(v.name)}</span></div>`;
    }).join(''));
  }
  pick(P) {
    const t = Math.max(0, P.timeLeft ?? 0), tot = P.pickTime || 15, m = this.me(), lim = themeLimit(P.mode);
    $('pvpPickN').textContent = Math.ceil(t); $('pvpPickR').style.setProperty('--p', (t / tot).toFixed(3));
    $('pvpPickT').classList.toggle('low', t <= 5);
    const rule = P.mode === '1v1' ? 'Any role' : P.mode === '3v3' ? 'One of each role per team' : 'Up to two of a role per team';
    $('pvpPickSub').textContent = `${P.map || 'Arena'} · ${PVP_MODES[P.mode]?.label || P.mode} · ${rule}`;
    const mid = P.mapId || Object.keys(MAP_INFO).find((k) => String(P.map || '').toLowerCase().includes(k));
    $('pvpPickMap').textContent = MAP_INFO[mid]?.line || '';
    // role tiles (1-5)
    const cards = THEME_ORDER.map((th, i) => {
      const T = THEMES[th], tk = this.taken(th), full = tk.length >= lim && !(m?.theme === th && m?.locked);
      const sel = m?.theme === th;
      return `<button class="pc ${sel ? 'sel' : ''}" data-th="${th}" style="--c:${col(th)}" ${full || (m?.locked && !sel) ? 'disabled' : ''}>
        ${skillIcon(th, 'f')}<div><div class="nm">${T.name}</div><div class="el">${ELEMENTS[T.element].name}</div></div>
        ${tk.length ? `<div class="tk">Taken</div>` : `<span class="key">${i + 1}</span>`}</button>`;
    }).join('');
    this.set('pvpCards', cards);
    // the highlighted role in full: job + all four skills with their descriptions
    const th = this.sel || m?.theme, T = th && THEMES[th];
    const KEY = { lmb: 'LMB', rmb: 'RMB', q: 'Q', e: 'E', f: 'F' }, TAG = { lmb: 'Primary', rmb: 'Secondary', q: 'Skill', e: 'Utility', f: 'Ultimate' };
    const desc = (txt) => { const s2 = String(txt), i = s2.search(/[:(]/); return i < 0 ? '' : s2.slice(i).replace(/^[:\s]+/, '').replace(/^\(|\)$/g, '').replace(/\(([^)]*)\)/, '$1'); };
    this.set('pvpDetail', T ? `<div class="big-ico">${skillIcon(th, 'f')}</div><div class="rn">${T.name}</div><div class="re">${ELEMENTS[T.element].name} · ${esc(T.job)}</div><div class="rj"></div>
      <div class="sks">${['lmb', 'q', 'e', 'f'].map((s) => `<div class="skr">${skillIcon(th, s)}<div><b><kbd>${KEY[s]}</kbd>${esc(short(T.skills[s]))}</b><span>${esc((desc(T.skills[s]) || TAG[s]).trim())}</span></div></div>`).join('')}</div>` : 'Pick a role below');
    $('pvpDetail').style.setProperty('--c', col(th)); $('pvpDetail').classList.toggle('none', !T);
    // your team down the left
    const mates = (P.players || []).filter((p) => p.team === P.myTeam);
    this.set('pvpMates', `<h5>Your team</h5>` + mates.map((p) => `<div class="m ${p.locked ? 'lk' : ''} ${p.id === P.me ? 'me' : ''}" style="--c:${col(p.theme)}">${p.theme ? skillIcon(p.theme, 'f') : '<span class="pl"></span>'}<div>${esc(p.name)}${p.id === P.me ? ' (you)' : ''}<em>${p.theme ? (p.locked ? THEMES[p.theme].name : THEMES[p.theme].name + '?') : 'Choosing'}</em></div></div>`).join(''));
    // team composition hint (3v3 / 5v5)
    let comp = '';
    if (P.mode !== '1v1') {
      const has = new Set(mates.filter((p) => p.theme && (p.locked || p.id === P.me)).map((p) => p.theme));
      const miss = THEME_ORDER.filter((x) => !has.has(x)), why = { mender: 'nobody heals', vanguard: 'no damage lead', warden: 'no walls or slows', conductor: 'no reveal', bulwark: 'no cover or soak' };
      comp = miss.length && miss.length < THEME_ORDER.length ? `Team still needs: ${miss.map((x) => `<b>${THEMES[x].name}</b> (${why[x]})`).join(', ')}` : miss.length ? '' : 'Full team: every role covered';
    }
    this.set('pvpComp', comp);
    const lk = $('pvpLock'), can = !!(m && !m.locked && this.sel && this.allowed(this.sel));
    lk.disabled = !can; lk.textContent = m?.locked ? 'Locked in' : 'Lock in';
    $('pvpLkNote').textContent = m?.locked ? 'Waiting for the others' : 'Click a role or press 1-4, then Enter. No pick when time runs out = random role.';
  }
  // gameplay 60: level chip before the name, title (if any) after it
  who(p, name) {
    const lv = p?.lvl ? `<span class="lv${p.lvl >= 40 ? ' max' : ''}">${p.lvl}</span>` : '';
    return `${lv}${esc(name)}${p?.title && p.title !== 'Recruit' ? `<small class="pt${p.title === 'Slinger' ? ' gold' : ''}">${esc(p.title)}</small>` : ''}`;
  }
  board(P, final) {
    if (P.rules === 'lastdose' && P.stats?.length) return this.ldBoard(P, final);
    const [a, b] = this.sides(P), pl = P.players || [];
    const best = Math.max(0, ...pl.map((p) => p.k || 0));
    const row = (p) => `<tr class="t${p.team === a ? 'A' : 'B'} ${p.id === P.me ? 'me' : ''} ${!final && p.alive === false ? 'dead' : ''}">
      <td class="${final && best > 0 && p.k === best ? 'mvp' : ''}"><span class="who"><span class="ic" style="color:${col(p.theme)}">${skillIcon(p.theme, 'f')}</span>${this.who(p, p.name)}</span></td>
      <td>${p.k || 0}</td><td>${p.d || 0}</td><td>${p.a || 0}</td><td>${((p.k || 0) / Math.max(1, p.d || 0)).toFixed(1)}</td></tr>`;
    const team = (tm) => pl.filter((p) => p.team === tm).sort((x, y) => (y.k || 0) - (x.k || 0)).map(row).join('');
    return `<table class="pvpSB"><tr><th>Player</th><th>K</th><th>D</th><th>A</th><th>K/D</th></tr>${team(a)}<tr class="gap"><td colspan="5"></td></tr>${team(b)}</table>`;
  }
  // Last Dose scoreboard: kills, assists, deaths, serums taken, times turned, damage; MVP = P.mvp
  ldBoard(P, final) {
    const [a] = this.sides(P), pl = P.players || [], th = (id) => pl.find((p) => p.id === id)?.theme;
    const row = (s) => `<tr class="t${s.team === a ? 'A' : 'B'} ${s.id === P.me ? 'me' : ''}">
      <td class="${s.id === P.mvp ? 'mvp' : ''}"><span class="who"><span class="ic" style="color:${col(th(s.id))}">${skillIcon(th(s.id), 'f')}</span>${this.who(pl.find((p) => p.id === s.id), s.name)}${s.id === P.mvp ? ' <em class="mvpb">MVP</em>' : ''}</span></td>
      <td>${s.k || 0}</td><td>${s.a || 0}</td><td>${s.d || 0}</td><td>${s.serumsTaken || 0}</td><td>${s.turned || 0}</td><td>${Math.round(s.dmg || 0)}</td></tr>`;
    const team = (tm) => P.stats.filter((s) => (s.team === a) === (tm === a)).sort((x, y) => (y.k || 0) - (x.k || 0) || (y.dmg || 0) - (x.dmg || 0)).map(row).join('');
    return `<table class="pvpSB ld"><tr><th>Player</th><th>K</th><th>A</th><th>D</th><th title="Serums taken">Serums</th><th title="Times drained to death by Mana Deviation">Drained</th><th>Dmg</th></tr>${team(a)}<tr class="gap"><td colspan="7"></td></tr>${team(a === 'A' ? 'B' : 'A')}</table>`;
  }
  roundCard(P) {
    const [a, b] = this.sides(P), won = P.roundWinner === a;
    const why = P.roundReason === 'draw' ? 'Both teams fell together: no point' : P.roundReason === 'time' ? 'Time ran out: more life left' : won ? 'Enemy team eliminated' : 'Your team was eliminated';
    const next = Math.max(0, Math.ceil(P.timeLeft ?? 0));
    return `<div class="res ${won ? 'win' : 'lose'}">${won ? 'Round won' : 'Round lost'}</div><p class="sub">${why}</p>${this.roundMvp(P)}
      <div class="big"><span class="a">${P.score?.[a] ?? 0}</span> &nbsp;:&nbsp; <span class="b">${P.score?.[b] ?? 0}</span></div>
      <p class="sub">${this.isMatchPoint(P) ? 'Match point · ' : ''}Round ${(P.round || 1) + 1} in ${next}s</p>${this.board(P, false)}`;
  }
  matchCard(P) {
    const [a, b] = this.sides(P), won = P.winner === a, pl = P.players || [];
    // MVP: P.mvp (Last Dose), else the top killer
    const st = P.stats?.length ? P.stats : pl, best = [...st].sort((x, y) => (y.k || 0) - (x.k || 0) || (y.dmg || 0) - (x.dmg || 0))[0];
    const mvp = st.find((x) => x.id === P.mvp) || (best && best.k > 0 ? best : null), mth = mvp && pl.find((p) => p.id === mvp.id)?.theme;
    const mvpHtml = mvp ? `<div class="mvpc ${mvp.team === a ? 'a' : 'b'}" style="--c:${col(mth)}"><span class="ic">${skillIcon(mth, 'f')}</span><div><small>Match MVP</small><b>${esc(mvp.name)}</b><span>${mth ? THEMES[mth].name + ' · ' : ''}${mvp.k || 0} / ${mvp.d || 0} / ${mvp.a || 0}${mvp.dmg ? ` · ${Math.round(mvp.dmg)} dmg` : ''}</span></div></div>` : '';
    // optional G.pvp.xp = { level, xp, need, gain, levelUp } (gameplay 60 progression)
    const X = P.xp; let xp = '';
    if (X) {
      const to = Math.min(1, (X.xp || 0) / Math.max(1, X.need || 1)), from = Math.max(0, Math.min(to, ((X.xp || 0) - (X.gain || 0)) / Math.max(1, X.need || 1)));
      xp = `<div class="xpb ${X.levelUp ? 'up' : ''}"><div class="xl"><b>Level ${X.level || 1}</b>${X.levelUp ? '<em>Level up!</em>' : ''}<span>+${Math.round(X.gain || 0)} XP</span></div><div class="xt"><i class="was" style="width:${(X.levelUp ? 0 : from * 100).toFixed(1)}%"></i><i class="now" style="--w:${(to * 100).toFixed(1)}%"></i></div><div class="xn">${X.max ? 'Max level' : `${Math.round(X.xp || 0)} / ${Math.round(X.need || 0)}`}</div>${(X.lines || []).length ? `<div class="xls">${X.lines.map((l) => `<span>${esc(l.label)} <b>+${l.xp}</b></span>`).join('')}</div>` : ''}${(X.unlocks || []).length ? `<div class="xun"><small>Unlocked</small>${X.unlocks.slice(0, 6).map((u) => `<span>${esc(u.name)}<i>${UNLOCK_KIND[u.kind] || u.kind}</i></span>`).join('')}${X.unlocks.length > 6 ? `<span>+${X.unlocks.length - 6} more</span>` : ''}<em>In your Locker</em></div>` : ''}</div>`;
    }
    const queueBtn = typeof P.onQueue === 'function' ? '<button class="btn2" data-act="queue">Back to queue</button>' : '';
    return `<div class="res ${won ? 'win' : 'lose'}">${won ? 'Victory' : 'Defeat'}</div>
      <div class="big"><span class="a">${P.score?.[a] ?? 0}</span> &nbsp;:&nbsp; <span class="b">${P.score?.[b] ?? 0}</span></div>
      <p class="sub">${esc(P.map || '')} · ${esc(PVP_MODES[P.mode]?.label || P.mode)}</p>${mvpHtml}${xp}${this.board(P, true)}
      <div class="row"><button class="btn2 ${queueBtn ? 'ghost' : ''}" data-act="again">Rematch</button>${queueBtn}<button class="btn2 ghost" data-act="leave">Leave</button></div>`;
  }
}

export const pvpUI = new PvpUI();
G.pvpUI = pvpUI;

// ---------------------------------------------------------------------------------------------
// Local mock match for UI review: ?pvpdemo=1v1|3v3|5v5, or G.pvpUI.demo('3v3') from the console.
// Fake bots pick roles, trade kills and land hits on a timer. Not used by real play.
const NAMES = ['Kael', 'Sable', 'Oren', 'Nadia', 'Wren', 'Iris', 'Bram', 'Juno', 'Vex', 'Moss'];
pvpUI.demo = function demo(mode = '3v3', opt = {}) {
  const n = PVP_MODES[mode]?.size || 3, players = [];
  for (let i = 0; i < n * 2; i++) players.push({ id: 'p' + i, name: i === 0 ? 'Ana' : NAMES[i], team: i < n ? 'A' : 'B', theme: null, locked: false, alive: true, k: 0, d: 0, a: 0 });
  const P = G.pvp = { mode, phase: 'pick', map: mode === '1v1' ? 'The Crucible' : 'The Vault', round: 1, target: PVP_MODES[mode].target, pickTime: 15, timeLeft: 15, roundTime: 100, score: { A: 0, B: 0 }, myTeam: 'A', me: 'p0', players, feed: [], ult: 0, ultMax: mode === '1v1' ? 4 : mode === '3v3' ? 5 : 6 };
  const lim = themeLimit(mode); let fid = 0, acc = 0;
  P.onRematch = () => pvpUI.demo(mode); P.onLeave = () => { clearInterval(P._iv); G.pvp = null; window.__slinger?.game?.menus?.showMenu?.(); };
  const botPick = (p) => { const ok = THEME_ORDER.filter((th) => players.filter((q) => q.team === p.team && q !== p && q.theme === th).length < lim); p.theme = ok[Math.floor(Math.random() * ok.length)]; p.locked = true; };
  const startRound = () => { players.forEach((p) => { p.alive = true; }); P.timeLeft = P.roundTime; P.phase = 'live'; };
  const step = 0.1;
  P._iv = setInterval(() => {
    if (G.pvp !== P) { clearInterval(P._iv); return; }
    if (opt.freeze) return;
    P.timeLeft -= step; acc += step;
    if (P.phase === 'pick') {
      players.forEach((p) => { if (p.id !== P.me && !p.locked && Math.random() < 0.012) botPick(p); });
      if (P.timeLeft <= 0) { players.forEach((p) => { if (!p.locked) botPick(p); }); startRound(); }
    } else if (P.phase === 'live') {
      if (acc > 1.6) {
        acc = 0;
        const alive = (t) => players.filter((p) => p.team === t && p.alive);
        const kt = Math.random() < 0.55 ? 'A' : 'B', ks = alive(kt), vs = alive(kt === 'A' ? 'B' : 'A');
        if (Math.random() < 0.5) pvpUI.hit({ dmg: Math.random() < 0.3 ? 40 : 20, head: Math.random() < 0.3 });
        if (ks.length && vs.length && Math.random() < 0.7) {
          const k = ks[Math.floor(Math.random() * ks.length)], v = vs[Math.floor(Math.random() * vs.length)];
          v.alive = false; v.d++; k.k++; const as = ks.find((p) => p !== k); if (as && Math.random() < 0.5) as.a++;
          P.feed.push({ id: ++fid, killer: k.id, victim: v.id, theme: k.theme, slot: ['lmb', 'rmb', 'q', 'f'][Math.floor(Math.random() * 4)], head: Math.random() < 0.3 });
          if (k.id === P.me) { pvpUI.hit({ dmg: 40, head: true, kill: true }); P.ult = Math.min(P.ultMax, P.ult + 1); }
        }
        const ea = alive('A').length, eb = alive('B').length;
        if (!ea || !eb) { P.roundWinner = ea ? 'A' : 'B'; P.roundReason = 'elim'; P.score[P.roundWinner]++; P.timeLeft = 5; P.phase = P.score[P.roundWinner] >= P.target ? 'match' : 'round'; if (P.phase === 'match') P.winner = P.roundWinner; }
      }
      if (P.phase === 'live' && P.timeLeft <= 0) { P.roundWinner = Math.random() < 0.5 ? 'A' : 'B'; P.roundReason = 'time'; P.score[P.roundWinner]++; P.timeLeft = 5; P.phase = P.score[P.roundWinner] >= P.target ? 'match' : 'round'; if (P.phase === 'match') P.winner = P.roundWinner; }
    } else if (P.phase === 'round' && P.timeLeft <= 0) { P.round++; P.ult = Math.min(P.ultMax, P.ult + 1); startRound(); }
  }, step * 1000);
  window.__slinger?.game?.menus?.hideAll?.();
  return P;
};
{
  const q = new URLSearchParams(location.search).get('pvpdemo');
  if (q) { const go = () => (window.__slinger?.game?.state === 'menu' ? pvpUI.demo(PVP_MODES[q] ? q : '3v3') : setTimeout(go, 300)); setTimeout(go, 300); }
}
