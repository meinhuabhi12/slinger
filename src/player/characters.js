// The five Slinger characters (NINJA 2026-12-08), now cosmetic PvP avatars with names; one per room slot.
// Everyone picks a role at the altar. Their story lines are archived with main-062 (archive/main-062-story/).
import { G } from '../game/ctx.js';

export const CHARACTERS = {
  2: {
    id: 'kael', look: { hair: 0x1a1410 }, name: 'Kael', full: 'Kael Arden', pod: 1,
  },
  1: {
    id: 'sable', look: { hair: 0x0c0c0c, suit: 0x2c3030 }, name: 'Sable', full: 'Sergeant Sable Okafor', pod: 2,
  },
  3: {
    id: 'oren', look: { hair: 0x6a5a4c, suit: 0x34323a }, name: 'Oren', full: 'Doctor Oren Hale', pod: 3,
  },
  0: {
    id: 'nadia', look: { hair: 0x3a2a1a, longHair: true }, name: 'Nadia', full: 'Nadia Reyes', pod: 4,
  },
  4: {
    id: 'wren', look: { hair: 0x8a4a28, longHair: true, suit: 0x2e3038 }, name: 'Wren', full: 'Wren Calloway', pod: 5,
  },
  // level unlocks from the Locker (gameplay 66): never a room-seat default
  5: { id: 'elite_kael', look: { hair: 0xd8b04a, suit: 0x6a5226 }, name: 'Elite Kael', full: 'Kael Arden (Elite)', pod: 1 },
  6: { id: 'revenant_sable', look: { hair: 0x16141c, suit: 0x2a2736 }, name: 'Revenant Sable', full: 'Sable Okafor (Revenant)', pod: 2 },
  7: { id: 'patient_zero', look: { hair: 0x7a746f, suit: 0x2e2f2a }, name: 'Patient Zero', full: 'Patient Zero', pod: 0 },
};
// my character: from my room slot, Kael when not in a room
export function me() {
  const n = G.net;
  return n?.active && n.ready ? charOfSlot(n.slot) : CHARACTERS[2];
}
// room slot 0,1,2,... -> Kael, Sable, Oren, Nadia, Wren, then round again (5v5 rooms have 10 slots)
const ORDER = [2, 1, 3, 0, 4];
export const charOfSlot = (slot) => CHARACTERS[ORDER[(slot ?? 0) % 5]];
// co-op: is this roster character played by someone in the squad? (solo Kael keeps the story NPCs)
export function inSquad(id) {
  const n = G.net;
  if (!n?.active || !n.started) return false;
  return (n.roster || []).some((p) => charOfSlot(p.slot)?.id === id);
}
// subtitle label for a story speaker: a character someone plays shows their player's name too
const SPEAKER = { 'Kael': 'kael', 'Sable': 'sable', 'Dr. Oren Hale': 'oren', 'Oren': 'oren', 'Nadia': 'nadia', 'Nadia Reyes': 'nadia', 'Wren': 'wren' };
export function speakerLabel(who) {
  const id = SPEAKER[who], n = G.net;
  if (!id || !n?.active || !n.started) return who;
  const p = (n.roster || []).find((r) => charOfSlot(r.slot)?.id === id);
  return p ? `${who} (${p.name})` : who;
}
// gameplay 60: avatar looks are pickable in the Locker (all five from the start); others see the look I pick
export const charById = (id) => Object.values(CHARACTERS).find((c) => c.id === id) || null;
