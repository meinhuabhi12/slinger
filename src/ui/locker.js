// Locker screen (title menu -> Locker), rebuilt from the mockups (UI 40). Draws G.locker (src/pvp/progress.js, contract
// PVP_PROGRESS.md): level / XP / stats header, six tabs (element skins, hand wraps, titles, avatar, bloom & veins,
// challenges), a card grid on the left and a live preview panel on the right. Card art is CSS/SVG only.
// Hover or tap a card = preview it; click = equip (unlocked) or show how to unlock it (locked). Back / Esc returns.
// "New" dots come from G.locker.fresh(); the screen only rebuilds when G.locker.version changes.
import { G } from '../game/ctx.js';
import { ELEMENTS, ELEMENT_ORDER } from '../player/elements.js';
import { THEMES } from '../player/themes.js';
import { WRAPS } from '../pvp/progress.js';
import { CHARACTERS } from '../player/characters.js';
import { LART } from './lockerart-data.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const LOCK_SVG = '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>';
const LOGO = '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="none" stroke="#c9a14a" stroke-width="1.5"/><path d="M24 4 L28 20 L44 24 L28 28 L24 44 L20 28 L4 24 L20 20Z" fill="#e0b860" stroke="#8a6a2a"/></svg>';
const HAND_SVG = (band) => `<svg viewBox="0 0 120 140"><path class="hand" d="M38 132 C30 112 22 96 14 80 C10 72 18 66 25 72 L38 88 L36 30 C36 22 47 22 47 30 L49 66 L50 18 C50 9 62 9 62 18 L63 64 L66 24 C67 15 78 16 77 25 L76 68 L82 38 C84 30 94 32 92 40 L88 84 C86 104 80 120 76 132 Z"/><path class="vein" d="M56 124 C55 104 57 90 56 70 M56 92 C50 84 46 78 43 60 M57 98 C64 88 70 80 71 62 M56 112 C66 106 76 98 84 82"/><circle class="orb" cx="57" cy="118" r="5"/>${band ? '<path class="band" d="M37 112 L79 112 L77 128 L40 128Z"/>' : ''}</svg>`;
const TREE_SVG = '<svg viewBox="0 0 120 120"><circle cx="60" cy="58" r="50" class="sph"/><path d="M60 104 V62 M60 78 L44 62 M60 72 L78 54 M60 90 L46 80" class="trunk"/><circle cx="60" cy="40" r="22" class="leaf"/><circle cx="42" cy="52" r="14" class="leaf"/><circle cx="78" cy="50" r="15" class="leaf"/></svg>';
const BUST_SVG = '<svg viewBox="0 0 100 100"><path class="bust" d="M10 100 C12 72 30 64 50 64 C70 64 88 72 90 100Z"/><circle class="bust" cx="50" cy="38" r="19"/><path class="hair" d="M30 36 C30 14 70 14 70 36 C64 26 36 26 30 36Z"/></svg>';
// NINJA's painted card art (lockerart-data.js); falls back to the CSS/SVG art when a key has no picture
const pic = (g, k, cls = '') => LART[g]?.[k] ? `<img class="pic ${cls}" src="${LART[g][k]}" alt="" draggable="false">` : '';
// look preview: Kael gets NINJA's full preview painting, the others their portrait
const lookPic = (it) => !it || it.def ? '' : it.id === 'kael' && LART.bust ? `<img class="pic big wide" src="${LART.bust}" alt="" draggable="false">` : pic('looks', it.id, 'big');
const ROLE = {}; for (const t of Object.values(THEMES)) ROLE[t.element] = t.name;
const LOOK_EL = { kael: 'ember', sable: 'storm', oren: 'frost', nadia: 'tide', wren: null, elite_kael: null, revenant_sable: null, patient_zero: 'ember' };
const LOOK_BLURB = { kael: 'Patient Zero survivor · Halcyon defector', sable: 'Sergeant · storm-handed conductor', oren: 'Doctor · the quiet warden', nadia: 'Medic · mender of the line', wren: 'Engineer · tinkers with everything', elite_kael: 'Gilded Vanguard · level 30', revenant_sable: 'Back from the dark · level 36', patient_zero: 'Where the cure began · level 40' };
const rgb = (h) => { const m = Math.max(...h); return '#' + h.map((v) => Math.round((v / m) * 255).toString(16).padStart(2, '0')).join(''); };
const BLOOM_STD = '#7fe08a', VEIN_STD = '#ff9a5a';

const TABS = [
  { id: 'skins', label: 'Element skins', kinds: ['skin'] },
  { id: 'wraps', label: 'Hand wraps', kinds: ['wrap'] },
  { id: 'titles', label: 'Titles', kinds: ['title'] },
  { id: 'looks', label: 'Avatar', kinds: ['look'] },
  { id: 'bloom', label: 'Bloom & veins', kinds: ['bloom', 'veins'] },
  { id: 'challenges', label: 'Challenges', kinds: [] },
];
const PV_TITLE = { skins: 'Gauntlet preview', wraps: 'Preview showcase', titles: 'Player identity preview', looks: 'Avatar preview', bloom: 'Tree & vein preview', challenges: 'Challenge rewards & progression' };

const CSS = `
#locker{padding:2vh 2vw;background:radial-gradient(ellipse at 70% 20%,rgba(255,200,120,.10),transparent 55%),linear-gradient(180deg,rgba(6,5,6,.82),rgba(6,5,6,.93))}
#locker .card.lk{width:min(1360px,98vw);height:min(94vh,860px);max-height:96vh;display:flex;flex-direction:column;padding:clamp(12px,1.8vw,26px);background:none;border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;overflow:hidden}
#locker .lkHead{display:flex;gap:clamp(12px,2vw,28px);align-items:center;flex:none}
#locker .lkLogo{display:flex;align-items:center;gap:10px;padding-right:clamp(12px,2vw,28px);border-right:1px solid rgba(201,161,74,.35)}
#locker .lkLogo svg{width:clamp(34px,4vw,52px);height:auto}#locker .lkLogo h2{margin:0;font:700 clamp(26px,3.6vw,48px) Cinzel,serif;color:#e8c878;letter-spacing:.04em;text-shadow:0 2px 12px rgba(0,0,0,.7)}
#locker .lkLvl{flex:none;width:clamp(52px,5.4vw,72px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;position:relative;background:conic-gradient(#ffd88a var(--p),rgba(255,255,255,.12) 0);box-shadow:0 0 22px rgba(255,190,90,.25)}
#locker .lkLvl::before{content:'';position:absolute;inset:4px;border-radius:50%;background:radial-gradient(#3a2c18,#120d0d);border:1px solid #c9a14a}
#locker .lkLvl b{position:relative;font:700 clamp(22px,2.6vw,34px) Cinzel,serif;color:#ffe2a8;line-height:1}
#locker .lkWho{flex:1;min-width:0}#locker .lkWho h3{margin:0;font:700 clamp(18px,2.2vw,28px) Cinzel,serif;color:var(--bone);letter-spacing:.03em;text-transform:uppercase}#locker .lkWho h3.gold{color:#ffd166}
#locker .lkBar{height:7px;border:1px solid rgba(201,161,74,.55);border-radius:4px;margin:6px 0 4px;max-width:560px;background:rgba(0,0,0,.4);overflow:hidden}#locker .lkBar i{display:block;height:100%;background:linear-gradient(90deg,#b8832e,#ffd88a)}
#locker .lkMeta{font-size:clamp(11px,1.1vw,14px);color:var(--dim);text-transform:uppercase;letter-spacing:.03em}#locker .lkMeta b{color:var(--ink)}
#locker .lkStats{flex:none;display:flex;gap:clamp(10px,1.6vw,22px);text-align:center;padding:8px clamp(12px,1.6vw,22px);border:1px solid rgba(201,161,74,.55);background:rgba(10,8,8,.55);font-size:11px;letter-spacing:.04em;color:var(--dim);text-transform:uppercase}
#locker .lkStats b{display:block;font:700 clamp(20px,2.4vw,30px) Cinzel,serif;color:var(--ink)}
#locker .lkTabs{display:flex;gap:6px;margin:clamp(10px,1.6vh,18px) 0 0;border-bottom:1px solid rgba(201,161,74,.3);overflow-x:auto;scrollbar-width:none;flex:none;padding-bottom:0}
#locker .lkTabs button{position:relative;background:none;border:0;border-left:2px solid rgba(201,161,74,.4);border-right:2px solid rgba(201,161,74,.4);border-radius:6px;color:#cdbf9f;padding:8px clamp(12px,1.5vw,22px);margin-bottom:-1px;min-height:42px;font:600 clamp(13px,1.35vw,18px) Rajdhani,sans-serif;letter-spacing:.05em;text-transform:uppercase;cursor:pointer;white-space:nowrap}
#locker .lkTabs button:hover{color:#fff;border-color:#e0b860}
#locker .lkTabs button.on{color:#fff;border-color:#f0c868;box-shadow:inset 0 -3px 0 #f0c868,0 0 14px rgba(240,200,104,.18)}
#locker .nd{display:inline-block;width:7px;height:7px;border-radius:50%;background:#7ff0b0;box-shadow:0 0 8px #7ff0b0;margin-left:6px;vertical-align:middle}
#locker .lkMain{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) clamp(280px,32%,440px);gap:clamp(12px,2vw,28px);padding-top:clamp(10px,1.6vh,18px)}
#locker .lkPane{overflow:auto;padding:2px 6px 4px 2px;min-height:0}
#locker .lkPane h4{margin:0 0 8px;font:700 clamp(13px,1.3vw,17px) Rajdhani,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--c,#e8dcc0)}
#locker .lkPane h4 small{letter-spacing:0;text-transform:none;color:var(--dim);font-weight:500;margin-left:6px}
#locker .lkGrp{margin:0 0 clamp(8px,1.4vh,16px)}
#locker .lkGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(6px,.9vw,12px)}
#locker .lkGrid.six{grid-template-columns:repeat(6,minmax(0,1fr))}#locker .lkGrid.four{grid-template-columns:repeat(4,minmax(0,1fr))}
#locker .lkI{width:100%;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:stretch;min-height:44px;padding:0;background:linear-gradient(160deg,rgba(40,36,40,.85),rgba(18,16,20,.9));border:1px solid rgba(232,220,192,.25);border-radius:5px;color:var(--ink);font:inherit;cursor:pointer;text-align:left;transition:border-color .12s,box-shadow .12s,transform .12s}
#locker .lkI:hover,#locker .lkI.pv{border-color:#f0c868;box-shadow:0 0 14px rgba(240,200,104,.25)}
#locker .lkI.eq{border-color:#f0b050;background:linear-gradient(160deg,rgba(90,60,24,.7),rgba(30,20,12,.9));box-shadow:0 0 18px rgba(240,160,60,.3),inset 0 0 0 1px rgba(255,200,120,.35)}
#locker .lkI.eq::after{content:'EQUIPPED';position:absolute;top:9px;right:-28px;transform:rotate(45deg);width:100px;text-align:center;background:#c9a14a;color:#1a1208;font:700 9px Rajdhani,sans-serif;letter-spacing:.1em;padding:1px 0}
.pic{display:block;max-width:none}
#locker .lkI .art.pic{width:100%;height:auto;object-fit:cover;aspect-ratio:1.05;background:none;border-radius:0;box-shadow:none}
#locker .lkI.sk .art.pic{width:clamp(40px,4.4vw,64px);height:clamp(40px,4.4vw,64px);aspect-ratio:1;flex:none;object-fit:cover;border-radius:10px;box-shadow:0 0 0 1px rgba(255,255,255,.12)}
#locker .lkI.av .art.pic{aspect-ratio:1.18;object-position:50% 20%}
#locker .lkPv .stage .pic.big{width:auto;height:auto;max-width:100%;max-height:100%;object-fit:contain;border-radius:8px;filter:none;box-shadow:0 0 28px color-mix(in srgb,var(--c,#e8a050) 35%,transparent)}
#locker .lkPv .stage .pic.big.wide{width:100%;object-fit:cover}
#locker .lkI.lock .art{filter:brightness(.62) saturate(.8)}
#locker .lkI .lki{position:absolute;top:7px;right:8px;width:14px;height:14px;color:rgba(243,236,224,.6);z-index:2}#locker .lkI .lki svg{width:100%;height:100%;display:block}
#locker .lkI.eq .lki{display:none}
#locker .lkI.no{animation:lkNo .35s}@keyframes lkNo{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
#locker .lkI .nd{position:absolute;top:8px;left:8px;margin:0;z-index:2}
#locker .lkI b{font:700 clamp(12px,1.25vw,16px) Rajdhani,sans-serif;letter-spacing:.03em;text-transform:uppercase;line-height:1.15}
#locker .lkI span{font-size:clamp(11px,1.05vw,14px);color:var(--dim);text-transform:uppercase}#locker .lkI.eq span{color:#ffd88a}
/* wide skin card */
#locker .lkI.sk{flex-direction:row;align-items:center;gap:10px;padding:10px 12px}#locker .lkI.sk .art{flex:none;width:clamp(34px,3.6vw,52px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff 0,var(--c) 34%,transparent 74%);box-shadow:0 0 18px var(--c)}
#locker .lkI.sk .art.std{border-radius:8px;background:linear-gradient(160deg,var(--c),#16110f);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2),0 0 14px var(--c)}
#locker .lkI.sk.eq{border-color:var(--c);box-shadow:0 0 18px color-mix(in srgb,var(--c) 45%,transparent),inset 0 0 0 1px color-mix(in srgb,var(--c) 50%,transparent)}
#locker .lkI.sk div{display:flex;flex-direction:column;min-width:0}
/* tall cards (wraps, bloom, veins, avatar) */
#locker .lkI.tall .art{display:block;aspect-ratio:1.05;width:100%}
#locker .lkI.tall .ft{display:flex;flex-direction:column;align-items:center;text-align:center;padding:7px 4px 8px;background:rgba(8,8,12,.7);border-top:1px solid rgba(232,220,192,.15)}
#locker .wr-art{display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--r) 30%,#14121a),#0e0d12 75%)}
#locker .wr-art i{display:block;width:52%;aspect-ratio:1.1;border-radius:14px 14px 18px 18px;transform:rotate(-24deg);background:repeating-linear-gradient(55deg,var(--c) 0 9px,color-mix(in srgb,var(--c) 60%,#000) 9px 12px);box-shadow:0 0 0 3px var(--r),0 8px 18px rgba(0,0,0,.6),0 0 22px color-mix(in srgb,var(--r) 55%,transparent)}
#locker .wr-art.std i{--c:#b8a98a;--r:#6a604c}
#locker .bl-art,#locker .vn-art{display:grid;place-items:center;background:radial-gradient(circle,color-mix(in srgb,var(--c) 26%,#10100f),#0c0c0e 78%)}
#locker .bl-art svg{width:68%;filter:drop-shadow(0 0 10px var(--c))}#locker .sph{fill:color-mix(in srgb,var(--c) 22%,transparent);stroke:var(--c);stroke-width:2.5}#locker .trunk{stroke:#8a6a4a;stroke-width:5;fill:none;stroke-linecap:round}#locker .leaf{fill:color-mix(in srgb,var(--c) 70%,#2a7a3a)}
#locker .vn-art svg{width:62%;filter:drop-shadow(0 0 8px var(--c))}
#locker .vn-art .hand,#locker .lkPv .hand{fill:#241a1c;stroke:color-mix(in srgb,var(--c) 70%,#fff);stroke-width:2}#locker .vn-art .vein,#locker .lkPv .vein{fill:none;stroke:var(--c);stroke-width:2.4;stroke-linecap:round}#locker .vn-art .orb,#locker .lkPv .orb{fill:var(--c)}
#locker .lkPv .band{fill:var(--r,#8a8a8a);opacity:.9}
#locker .av-art{display:grid;place-items:end center;background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--c) 40%,#141218),#0c0b10 80%);position:relative}
#locker .av-art svg{width:78%;filter:drop-shadow(0 0 8px var(--c))}#locker .bust{fill:#2a2630;stroke:var(--c);stroke-width:1.6}#locker .hair{fill:var(--h,#1a1410)}
#locker .lkI.av .ft{align-items:flex-start;text-align:left;padding-left:10px}
#locker .lkI.av b i{font-style:normal;color:var(--c);margin-right:4px}
/* titles */
#locker .lkI.tt{padding:12px 6px 8px;align-items:center;gap:8px;background:linear-gradient(160deg,rgba(30,28,34,.9),rgba(14,13,17,.95))}
#locker .plaque{display:grid;place-items:center;width:92%;min-height:clamp(34px,4.2vw,48px);padding:0 14px;background:linear-gradient(180deg,#f4e4b4,#c9a455);color:#1c1408;font:700 clamp(12px,1.4vw,18px) Rajdhani,sans-serif;letter-spacing:.04em;text-transform:uppercase;clip-path:polygon(7% 0,93% 0,100% 50%,93% 100%,7% 100%,0 50%);text-align:center;line-height:1.05}
#locker .lkI.tt.gold .plaque{background:linear-gradient(180deg,#fff0b8,#e0a830)}
#locker .lkI.tt.lock .plaque{filter:grayscale(.3) brightness(.7)}
#locker .lkI.tt span{text-align:center;padding:0 4px;font-size:clamp(10px,1vw,13px)}
/* preview */
#locker .lkPv{position:relative;display:flex;flex-direction:column;min-height:0;border:1px solid rgba(201,161,74,.6);background:radial-gradient(circle at 50% 38%,color-mix(in srgb,var(--c,#e8a050) 20%,transparent),transparent 68%),rgba(10,9,12,.78);box-shadow:inset 0 0 0 4px rgba(10,9,12,.8),inset 0 0 0 5px rgba(201,161,74,.25)}
#locker .lkPv h3{margin:0;padding:12px 8px 8px;text-align:center;font:700 clamp(16px,1.8vw,24px) Cinzel,serif;color:#f0dcae;border-bottom:1px solid rgba(201,161,74,.3);letter-spacing:.02em}
#locker .lkPv .stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:10px}
#locker .lkPv .stage svg{max-height:100%;width:auto;height:min(100%,300px);filter:drop-shadow(0 0 14px var(--c,#e8a050))}
#locker .lkPv .stage.tree svg,#locker .lkPv .stage.tree.v svg{height:min(100%,260px)}
#locker .lkPv .ft{padding:10px 12px 14px;text-align:center;background:rgba(0,0,0,.4);border-top:1px solid rgba(201,161,74,.3)}
#locker .lkPv .ft small{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#d9b266}
#locker .lkPv .ft b{display:block;font:700 clamp(18px,2vw,28px) Cinzel,serif;color:#f0dcae;line-height:1.15;text-transform:uppercase}
#locker .lkPv .ft span{display:block;font-size:clamp(12px,1.1vw,15px);color:var(--dim);margin-top:3px}
#locker .lkPv.lockedpv .ft small{color:#ff9a8a}
#locker .idc{width:88%;margin:0 auto;text-align:center;padding:12px 10px;border:1px solid rgba(201,161,74,.55);background:rgba(20,16,12,.6)}
#locker .idc h5{margin:0 0 8px;font:700 clamp(15px,1.7vw,22px) Cinzel,serif;color:#f0dcae;word-break:break-word}
#locker .idc .plaque{margin:0 auto 10px;width:80%;min-height:46px;font-size:clamp(16px,2vw,26px)}
#locker .idc dl{display:grid;grid-template-columns:1fr 1fr;gap:3px 10px;margin:0;font-size:12px;color:var(--dim);text-align:left;text-transform:uppercase}#locker .idc dd{margin:0;color:var(--ink);font-weight:700;text-align:right}
#locker .ring{width:clamp(110px,11vw,150px);aspect-ratio:1;border-radius:50%;margin:0 auto;display:grid;place-items:center;background:conic-gradient(#f0c868 var(--p),rgba(255,255,255,.1) 0)}
#locker .ring div{width:84%;aspect-ratio:1;border-radius:50%;background:#14100c;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 clamp(24px,3vw,38px) Cinzel,serif;color:#f0dcae}#locker .ring small{font:500 11px Rajdhani,sans-serif;color:var(--dim);text-transform:uppercase;text-align:center}
#locker .ms{display:grid;gap:6px;width:92%;margin:0 auto 10px}
#locker .ms button{display:flex;align-items:center;gap:10px;text-align:left;padding:8px 12px;border:1px solid rgba(232,220,192,.25);border-radius:4px;background:rgba(255,255,255,.04);color:var(--ink);font:inherit;cursor:pointer}
#locker .ms button small{display:block;font-size:11px;color:var(--dim);text-transform:uppercase}#locker .ms button b{font:700 15px Rajdhani,sans-serif;text-transform:uppercase}
#locker .ms button.done{border-color:#7ff0b0;background:rgba(127,240,176,.08)}#locker .ms button.eq{border-color:#f0b050;background:rgba(240,160,60,.12)}
/* challenges */
#locker .lkCh{display:grid;gap:8px}
#locker .lkC{display:grid;grid-template-columns:44px 1fr minmax(120px,28%) 50px;gap:12px;align-items:center;padding:10px 0 10px 14px;border:1px solid rgba(201,161,74,.45);border-radius:5px;background:linear-gradient(90deg,rgba(40,32,24,.55),rgba(14,12,14,.7))}
#locker .lkC .ic{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(201,161,74,.6);color:#e0b860;font:700 16px Cinzel,serif}
#locker .lkC .tx b{font:700 clamp(15px,1.6vw,20px) Rajdhani,sans-serif;text-transform:uppercase;letter-spacing:.03em}#locker .lkC .tx p{margin:0;font-size:clamp(12px,1.15vw,15px);color:var(--dim)}
#locker .lkC .pr{font-size:12px;color:var(--dim);text-align:right}#locker .lkC .pr b{color:var(--ink)}
#locker .lkC .pb{height:6px;border:1px solid rgba(201,161,74,.5);border-radius:4px;margin-top:4px;overflow:hidden}#locker .lkC .pb i{display:block;height:100%;background:#f0b050}
#locker .lkC .rw{font-size:11px;color:var(--dim);text-transform:uppercase;text-align:center}#locker .lkC .rw b{display:block;color:var(--ink);font-size:14px}
#locker .lkC .ck{align-self:stretch;display:grid;place-items:center;border-left:1px solid rgba(201,161,74,.4);color:rgba(232,220,192,.3);font-size:24px}
#locker .lkC.done{border-color:rgba(127,240,176,.55)}#locker .lkC.done .ck{color:#7ff0b0}#locker .lkC.done .pb i{background:#7ff0b0}
#locker .lkC .rwd{display:grid;grid-template-columns:1fr;gap:2px}
#locker .lkFoot{display:flex;align-items:center;gap:14px;flex:none;padding-top:8px}
#locker .lkFoot .back{margin:0;display:inline-flex;align-items:center;gap:8px;padding:8px 22px;min-height:44px;border:2px solid #b8943f;border-radius:4px;background:linear-gradient(180deg,rgba(60,46,22,.8),rgba(24,18,10,.9));color:#f0dcae;font:700 18px Rajdhani,sans-serif;letter-spacing:.08em;text-transform:uppercase}
#locker .lkFoot .back:hover{color:#fff;border-color:#f0c868}
#locker .lkFoot .msg{font-size:14px;color:#ffd88a;min-height:1em}
#btnLocker .nd{display:inline-block;width:8px;height:8px;border-radius:50%;background:#7ff0b0;box-shadow:0 0 8px #7ff0b0;margin-left:8px;vertical-align:middle}
@media (max-width:1000px){#locker .lkMain{grid-template-columns:minmax(0,1fr) 250px}#locker .lkGrid.six{grid-template-columns:repeat(3,minmax(0,1fr))}#locker .lkGrid{grid-template-columns:repeat(2,minmax(0,1fr))}#locker .lkGrid.four{grid-template-columns:repeat(2,minmax(0,1fr))}#locker .lkStats{display:none}}
@media (max-width:720px),(max-height:520px){#locker .lkMain{grid-template-columns:1fr}#locker .lkPv{display:none}#locker .lkLogo h2{font-size:22px}#locker .lkLogo svg{display:none}#locker .lkC{grid-template-columns:36px 1fr 44px}#locker .lkC .pr,#locker .lkC .rwd{display:none}}
@media (max-height:520px){#locker .lkMeta{display:none}#locker .lkTabs button{min-height:36px;padding:4px 10px}#locker .lkGrid{grid-template-columns:repeat(4,minmax(0,1fr))}}
`;

const RING_OF = Object.fromEntries(WRAPS.map((w) => [w.id, w.ring]));

export class LockerUI {
  constructor() { this.tab = 'skins'; this.ver = -1; this.built = false; this.sel = null; }
  L() { return G.locker || null; }
  init(menus) {
    this.menus = menus;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    $('locker').addEventListener('click', (e) => this.onClick(e));
    $('locker').addEventListener('pointerover', (e) => { const it = e.target.closest('.lkI'); if (it && it !== this.pvEl) { this.pvEl = it; this.preview(it.dataset.key); } });
    $('locker').addEventListener('pointerleave', () => { this.pvEl = null; this.preview(null); });
    addEventListener('keydown', (e) => { if (menus.current === 'locker' && (e.key === 'Escape' || e.key === 'Backspace')) { e.preventDefault(); menus.show('menu'); } });
    // poll only for changes made elsewhere (a level-up landing while the screen is open); cheap, no DOM writes
    setInterval(() => { const L = this.L(); if (L && menus.current === 'locker' && L.version !== this.ver) this.render(); }, 500);
  }
  open() { this.msg = ''; this.sel = null; this.render(); }
  // title button: "Level 12 · Tree Keeper" plus a dot when something new is unlocked
  title() {
    const L = this.L(), b = $('btnLocker'); if (!b) return;
    if (!L) { b.style.display = 'none'; return; }
    const k = `${L.level}|${L.title}|${L.fresh().length > 0}`;
    if (this.tCache === k) return; this.tCache = k;
    $('lkTag').innerHTML = `Level ${L.level} · ${esc(L.title)}${L.fresh().length ? '<i class="nd" title="New unlocks"></i>' : ''}`;
  }
  // the next thing the player will unlock, for the header ("Next unlock: Blue Flame at Level 2")
  next(C, lvl) {
    const all = [...C.skins, ...C.wraps, ...C.titles.filter((t) => t.level), ...C.blooms, ...C.veins, ...C.looks.filter((l) => l.level > 1)].filter((x) => x.level > lvl).sort((a, b) => a.level - b.level);
    return all[0] || null;
  }
  statusOf(x) { return x.equipped ? 'Equipped' : x.owned ? 'Unlocked' : x.unlock; }
  render() {
    const L = this.L(), box = $('lockerBody'); if (!L || !box) return;
    const keep = this.keepTab === this.tab ? $('lkPane')?.scrollTop || 0 : 0; this.keepTab = this.tab; // equip keeps the scroll
    const C = L.catalog(), fr = new Set(L.fresh()), S = L.stats, gold = L.titleId === 'grand_slinger';
    const p = L.max ? 1 : Math.min(1, L.xp / Math.max(1, L.need)), nx = this.next(C, L.level);
    const tabDot = (t) => t.kinds.some((k) => [...fr].some((f) => f.startsWith(k + ':')));
    const tabs = TABS.map((t) => `<button data-tab="${t.id}" role="tab" class="${t.id === this.tab ? 'on' : ''}">${t.label}${tabDot(t) ? '<i class="nd"></i>' : ''}</button>`).join('');
    this.idx = {}; this.C = C;
    const pane = this.pane(C, fr, L);
    box.innerHTML = `<div class="lkHead">
        <button class="backArrow inl" data-lkback aria-label="Back" title="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="lkLogo">${LOGO}<h2>Locker</h2></div>
        <div class="lkLvl" style="--p:${(p * 100).toFixed(1)}%"><b>${L.level}</b></div>
        <div class="lkWho"><h3 class="${gold ? 'gold' : ''}">${esc(L.title)}</h3>
          <div class="lkBar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
          <div class="lkMeta">${L.max ? '<b>Max level</b>' : `${Math.round(L.xp)} / ${Math.round(L.need)} XP to level ${L.level + 1}`}${nx ? ` · Next unlock: <b>${esc(nx.name)}</b> at level ${nx.level}` : ''}</div></div>
        <div class="lkStats"><div><b>${S.matches}</b>Matches</div><div><b>${S.wins}</b>Wins</div><div><b>${S.duelWins}</b>Duel wins</div></div>
      </div>
      <div class="lkTabs" role="tablist">${tabs}</div>
      <div class="lkMain"><div class="lkPane" id="lkPane">${pane}</div><div class="lkPv" id="lkPv"></div></div>
      <div class="lkFoot"><span class="msg" id="lkMsg">${esc(this.msg || '')}</span></div>`;
    if (keep) $('lkPane').scrollTop = keep;
    this.ver = L.version; this.pvEl = null;
    this.preview(null);
    // this tab's new dots have now been shown once: mark them seen (they stay on screen until the next rebuild)
    const kinds = TABS.find((t) => t.id === this.tab).kinds, mine = [...fr].filter((f) => kinds.some((k) => f.startsWith(k + ':')));
    if (mine.length) { L.seen(mine); this.ver = L.version; }
    this.tCache = null;
  }
  // one card. x = catalog item (or a synthetic default), kind of card decides the art
  card(x, fr, { cls = '', art, foot, key, attrs = '' }) {
    const lock = !x.def && !x.owned, k = key || (x.kind + ':' + (x.id ?? '~' + (x.element || '')));
    this.idx[k] = x;
    const dot = !x.def && fr.has(x.kind + ':' + x.id) ? '<i class="nd"></i>' : '';
    return `<button class="lkI ${cls} ${x.equipped ? 'eq' : ''} ${lock ? 'lock' : ''} ${this.sel === k ? 'pv' : ''}" data-key="${esc(k)}" data-k="${x.kind}" data-id="${x.def ? '' : esc(x.id)}"${x.element ? ` data-el="${x.element}"` : ''} ${attrs} aria-label="${esc(x.name)}">
      ${lock ? `<i class="lki">${LOCK_SVG}</i>` : ''}${dot}${art || ''}${foot}</button>`;
  }
  pane(C, fr, L) {
    const t = this.tab;
    if (t === 'skins') {
      return ELEMENT_ORDER.map((el) => {
        const E = ELEMENTS[el], list = C.skins.filter((s) => s.element === el), anyEq = list.some((s) => s.equipped);
        const std = { kind: 'skin', id: null, def: true, name: `Standard ${E.name}`, element: el, equipped: !anyEq, owned: true, css: E.css, level: 1 };
        const one = (x) => this.card(x, fr, { cls: 'sk', attrs: `style="--c:${x.css}"`, art: pic('skins', x.def ? el + '_std' : x.id, 'art') || `<i class="art ${x.def ? 'std' : ''}"></i>`, foot: `<div><b>${esc(x.def ? 'Standard' : x.name)}</b><span>${esc(x.def ? (x.equipped ? 'Equipped' : 'Default') : this.statusOf(x))}</span></div>` });
        return `<div class="lkGrp" style="--c:${E.css}"><h4>${E.name}<small>· ${ROLE[el] || ''}</small></h4><div class="lkGrid four">${one(std)}${list.map(one).join('')}</div></div>`;
      }).join('');
    }
    if (t === 'wraps') {
      const std = { kind: 'wrap', id: null, def: true, name: 'Standard wraps', equipped: !C.wraps.some((w) => w.equipped), owned: true, css: '#b8a98a', desc: 'Sturdy, rough-woven Halcyon field cloth. Standard issue.' };
      const one = (x) => this.card(x, fr, { cls: 'tall', art: pic('wraps', x.def ? 'std' : x.id, 'art') || (x.def ? '<div class="art wr-art std"><i></i></div>' : `<div class="art wr-art" style="--c:${x.css};--r:${hex(this.wrapRing(x.id))}"><i></i></div>`), foot: `<div class="ft"><b>${esc(x.name)}</b><span>${esc(x.def ? (x.equipped ? 'Equipped' : 'Default') : this.statusOf(x))}</span></div>` });
      return `<h4>Hand wraps · collectible items</h4><div class="lkGrid">${one(std)}${C.wraps.map(one).join('')}</div>`;
    }
    if (t === 'titles') {
      const one = (x) => this.card(x, fr, { cls: 'tt ' + (x.gold ? 'gold' : ''), art: `<div class="plaque">${esc(x.name)}</div>`, foot: `<span>${esc(x.id === 'recruit' ? (x.equipped ? 'Equipped' : 'Standard') : x.equipped ? 'Equipped' : x.owned ? 'Unlocked' : x.unlock)}</span>` });
      const lv = C.titles.filter((x) => !x.challenge), ch = C.titles.filter((x) => x.challenge);
      return `<h4>Player titles</h4><div class="lkGrid">${lv.map(one).join('')}${ch.map(one).join('')}</div>`;
    }
    if (t === 'looks') {
      const one = (x) => { const el = LOOK_EL[x.id], css = el ? ELEMENTS[el].css : '#c9a14a', hair = '#' + (Object.values(CHARACTERS).find((c) => c.id === x.id)?.look?.hair ?? 0x1a1410).toString(16).padStart(6, '0');
        x.css = css; x.hair = hair;
        return this.card(x, fr, { cls: 'tall av', attrs: `style="--c:${css};--h:${hair}"`, art: pic('looks', x.id, 'art') || `<div class="art av-art">${BUST_SVG}</div>`, foot: `<div class="ft"><b><i>&#9670;</i>${esc(x.name)}</b><span>${esc(this.statusOf(x))}</span></div>` }); };
      const seat = { kind: 'look', id: null, def: true, name: 'Room seat', equipped: !C.looks.some((l) => l.equipped), owned: true, css: '#c9a14a', hair: '#555' };
      return `<h4>Avatar looks</h4><div class="lkGrid">${this.card(seat, fr, { cls: 'tall av', attrs: 'style="--c:#c9a14a"', art: `<div class="art av-art">${BUST_SVG}</div>`, foot: `<div class="ft"><b>Room seat</b><span>${seat.equipped ? 'Equipped' : 'Changes each match'}</span></div>` })}${C.looks.map(one).join('')}</div>`;
    }
    if (t === 'bloom') {
      const stdB = { kind: 'bloom', id: null, def: true, name: 'Standard bloom', equipped: !C.blooms.some((b) => b.equipped), owned: true, css: BLOOM_STD, level: 1 };
      const bl = (x) => this.card(x, fr, { cls: 'tall', attrs: `style="--c:${x.css}"`, art: pic('blooms', x.def ? 'std' : x.id, 'art') || `<div class="art bl-art">${TREE_SVG}</div>`, foot: `<div class="ft"><b>${esc(x.name)}</b><span>${esc(x.def ? (x.equipped ? 'Equipped' : 'Default') : this.statusOf(x))}</span></div>` });
      const stdV = { kind: 'veins', id: null, def: true, name: 'Standard veins', equipped: !C.veins.some((v) => v.equipped), owned: true, css: VEIN_STD };
      const tints = { silver: '#c8d4ff', obsidian: '#ff5a24', gold: '#ffd166' };
      C.veins.forEach((v) => { v.css = tints[v.id]; });
      const vn = (x) => this.card(x, fr, { cls: 'tall', attrs: `style="--c:${x.css}"`, art: pic('veins', x.def ? 'std' : x.id, 'art') || `<div class="art vn-art">${HAND_SVG()}</div>`, foot: `<div class="ft"><b>${esc(x.name)}</b><span>${esc(x.def ? (x.equipped ? 'Equipped' : 'Default') : this.statusOf(x))}</span></div>` });
      return `<div class="lkGrp"><h4>Tree bloom colour</h4><div class="lkGrid six">${bl(stdB)}${C.blooms.map((b) => bl(b)).join('')}</div></div>
        <div class="lkGrp"><h4>Gold veins &amp; skin resin</h4><div class="lkGrid four">${vn(stdV)}${C.veins.map(vn).join('')}</div></div>`;
    }
    // challenges
    const list = L.challenges(), done = list.filter((c) => c.done).length;
    this.chDone = done; this.chN = list.length;
    return `<h4>Challenges<small>(${done} / ${list.length} completed)</small></h4><div class="lkCh">${list.map((c, i) => `<div class="lkC ${c.done ? 'done' : ''}"><i class="ic">${i + 1}</i>
      <div class="tx"><b>${esc(c.name)}</b><p>${esc(c.desc)}</p></div>
      <div><div class="pr"><b>${c.done ? c.goal : Math.floor(c.cur)}</b> / ${c.goal}</div><div class="pb"><i style="width:${Math.min(100, (c.cur / Math.max(1, c.goal)) * 100).toFixed(0)}%"></i></div></div>
      <div class="ck">${c.done ? '&#10003;' : ''}</div></div>`).join('')}</div>`;
  }
  wrapRing(id) { return RING_OF[id] ?? 0x9aa0a8; }
  // ---- preview panel ----
  playerName() { return (G.net?.savedName?.() || document.getElementById('onName')?.value || '').trim().slice(0, 24) || 'Player'; }
  equippedOf(tab) {
    const C = this.C, q = (l) => l.find((x) => x.equipped);
    if (tab === 'skins') return q(C.skins.filter((s) => s.element === 'ember')) || this.idx['skin:~ember'];
    if (tab === 'wraps') return q(C.wraps) || this.idx['wrap:~'];
    if (tab === 'looks') return q(C.looks) || this.idx['look:~'];
    if (tab === 'bloom') return q(C.blooms) || this.idx['bloom:~'];
    return null;
  }
  preview(key) {
    const pv = $('lkPv'), L = this.L(); if (!pv || !L) return;
    const t = this.tab, C = this.C || L.catalog(), S = L.stats;
    let x = key ? this.idx[key] : null, h = '', c = '#e8a050', locked = false;
    const foot = (tag, name, sub) => `<div class="ft"><small>${esc(tag)}</small><b>${esc(name)}</b><span>${esc(sub)}</span></div>`;
    const tag = (it, def = 'Current equipped') => !it ? def : it.equipped ? 'Current equipped' : it.owned || it.def ? 'Preview · unlocked' : 'Locked · ' + it.unlock;
    if (t === 'challenges') {
      const done = this.chDone ?? L.challenges().filter((q) => q.done).length, n = this.chN || 10, pc = Math.round((done / n) * 100);
      const ms = [['veteran', 3], ['halcyon_def', 6], ['grand_slinger', 10]].map(([id, k]) => { const ti = C.titles.find((q) => q.id === id); return `<button data-key="ms:${id}" data-k="title" data-id="${id}" class="${ti?.equipped ? 'eq' : ti?.owned ? 'done' : ''}"><div><small>${k} challenges</small><b>${esc(ti?.name || id)}</b></div></button>`; }).join('');
      pv.style.removeProperty('--c');
      pv.innerHTML = `<h3>${PV_TITLE[t]}</h3><div class="stage" style="flex-direction:column;gap:14px"><div class="ring" style="--p:${pc}%"><div>${pc}%<small>${done} / ${n} challenges<br>completed</small></div></div><h4 style="margin:0;text-align:center">Milestone rewards</h4><div class="ms">${ms}</div></div>`;
      return;
    }
    if (x?.kind === 'title' && key.startsWith('ms:')) x = null;
    const it = x || this.equippedOf(t);
    locked = !!it && !it.def && !it.owned;
    if (t === 'skins') {
      const el = it?.element || 'ember', E = ELEMENTS[el]; c = it?.css || E.css;
      h = `<div class="stage">${pic('skins', !it || it.def ? el + '_std' : it.id, 'big') || HAND_SVG()}</div>` + foot(tag(x), it?.def ? `${E.name} Standard Gauntlet` : `${it.name} Gauntlet`, `Element: ${E.name} · ${ROLE[el] || ''}${it && !it.def ? ' · ' + this.statusOf(it) : ''}`);
    } else if (t === 'wraps') {
      c = '#e8a050'; const r = it && !it.def ? hex(RING_OF[it.id] ?? 0x888888) : '#8a8070'; pv.style.setProperty('--r', r);
      h = `<div class="stage">${pic('wraps', !it || it.def ? 'std' : it.id, 'big') || HAND_SVG(true)}</div>` + foot(tag(x), it?.name || 'Standard wraps', it?.desc || (it && !it.def ? this.statusOf(it) : ''));
      c = it && !it.def ? it.css : '#e8a050';
    } else if (t === 'titles') {
      c = '#e8c070';
      const name = it?.name || L.title, nm = this.playerName(), ok = L.stats;
      h = `<div class="stage"><div class="idc"><h5>${esc(nm)}</h5><div class="plaque">${esc(name)}</div><dl><dt>Rank</dt><dd>${esc(L.title)} (lv ${L.level})</dd><dt>XP</dt><dd>${Math.round(L.xp)} / ${Math.round(L.need)}</dd><dt>Matches</dt><dd>${ok.matches}</dd><dt>Challenges</dt><dd>${L.challenges().filter((q) => q.done).length} / ${L.challenges().length}</dd></dl></div></div>` + foot(it ? tag(x) : 'Current equipped', name, it && !it.owned && it.unlock ? it.unlock : 'Shown under your name in matches');
    } else if (t === 'looks') {
      c = it?.css || '#c9a14a';
      const ch = it && !it.def ? Object.values(CHARACTERS).find((q) => q.id === it.id) : null;
      pv.style.setProperty('--h', it?.hair || '#1a1410');
      h = `<div class="stage">${lookPic(it) || BUST_SVG}</div>` + foot(tag(x), it?.def ? 'Room seat' : `${it.name}${it.id === 'kael' ? ' (standard)' : ''}`, ch ? `${ch.full} · ${LOOK_BLURB[it.id] || ''}` : 'The character for your seat in each match');
    } else if (t === 'bloom') {
      const isV = it?.kind === 'veins', eqB = C.blooms.find((b) => b.equipped), eqV = C.veins.find((v) => v.equipped);
      const bl = !isV && it ? it : eqB || { name: 'Standard bloom', css: BLOOM_STD }, vn = isV ? it : eqV;
      c = isV ? (it.css || VEIN_STD) : bl.css || BLOOM_STD;
      pv.style.setProperty('--c', c);
      h = `<div class="stage tree">${(isV ? pic('veins', it.def ? 'std' : it.id, 'big') : pic('blooms', !it || it.def ? 'std' : it.id, 'big')) || (isV ? HAND_SVG() : TREE_SVG)}</div>` + foot(tag(it), isV ? (it.def ? 'Standard veins' : it.name) : (bl.name || 'Standard bloom'), isV ? `Veins glow on your own hands${it.def ? '' : ' · ' + this.statusOf(it)}` : `Tree radius: 6 m · Bloom hue: ${bl.name || 'Standard green'}${vn ? ' · Veins: ' + vn.name : ''}`);
    }
    pv.style.setProperty('--c', c);
    pv.classList.toggle('lockedpv', locked);
    pv.innerHTML = `<h3>${PV_TITLE[t]}</h3>${h}`;
  }
  onClick(e) {
    const L = this.L(); if (!L) return;
    const back = e.target.closest('[data-lkback]');
    if (back) { e.preventDefault(); G.audio?.play('ui'); this.menus.show(this.menus.back || 'menu'); return; }
    const tb = e.target.closest('[data-tab]');
    if (tb) { e.preventDefault(); G.audio?.play('ui'); this.tab = tb.dataset.tab; this.msg = ''; this.sel = null; this.render(); $('lkPane')?.scrollTo?.(0, 0); return; }
    const ms = e.target.closest('.ms button');
    if (ms) { e.preventDefault(); G.audio?.play('ui'); const ok = L.equip('title', ms.dataset.id); this.say(ok ? '' : 'Finish more challenges to unlock this title'); if (ok) this.render(); return; }
    const it = e.target.closest('.lkI'); if (!it) return;
    e.preventDefault();
    this.sel = it.dataset.key; this.preview(it.dataset.key);
    if (it.classList.contains('lock')) { it.classList.remove('no'); void it.offsetWidth; it.classList.add('no'); this.say(`Locked · ${this.idx[it.dataset.key]?.unlock || 'keep levelling up'}`); return; }
    if (it.classList.contains('eq')) return;
    const k = it.dataset.k, id = it.dataset.id || null;
    const ok = L.equip(k, id, it.dataset.el);
    G.audio?.play('ui');
    this.msg = ok ? '' : 'Not unlocked yet';
    this.render();
  }
  say(t) { this.msg = t; const m = $('lkMsg'); if (m) m.textContent = t; }
}

export const lockerUI = new LockerUI();
