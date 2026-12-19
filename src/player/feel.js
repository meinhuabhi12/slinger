// Combat-feel tuning in one place (gameplay feel-1, from brainstorm/feel-spec.md). Change numbers here, not in the code.
export const FEEL = {
  // camera shake: amp(rad) = amp * trauma^pow; trauma decays `decay`/s. Per-source caps on what one event may add.
  shake: { amp: 0.03, pow: 1.5, decay: 1.4, cap: 0.7, damage: 0.45, cast: 0.3, blast: 0.35, ult: 0.5 },
  // recoil: camera pitch = recoil * pitch rad, decays exp(-decay*dt)
  recoil: { decay: 12, pitch: 0.02 },
  // primary fire kick per element (P.recoil add); primaries never add trauma
  kick: { ember: 0.8, storm: 0.35, frost: 0.9, tide: 0.4, earth: 1.1 },
  // Warden Ice Shards: faster and a little stronger (the precise primary)
  shard: { cd: 0.30, dmg: 34 },
  // Conductor Chain Arc: aim cone radius (m) added to enemy hit spheres; was 0.45
  arcCone: 0.25,
  // Fireball: the weight is on the impact, not the cast
  fireball: { kick: 3, castShake: 0, blastShake: 0.25, blastRange: 10 },
  thunderclapShake: 0.3,
  // a killed enemy holds still for this long before it burns away (victim only, never global time)
  killHitStop: 0.05,
  // hit sounds: body at bodyVol (pitch +-10%), headshot adds headTink, kill adds killThump; remote hits at remoteVol
  // feel-2: hit reaction tiers (feel-spec section 3). heavy = Fireball, Thunderclap, Frost Lance, or a headshot of
  // heavyHead+ damage: bigger knock, and it cancels a wind-up (attack/shot) with a short stagger. Bosses/brutes: no stagger.
  tiers: {
    light: { flinch: 0.35, knock: 0.6 },
    medium: { flinch: 0.7, head: 1.0, knock: 1.2 },
    heavy: { flinch: 1.0, knock: 5, stagger: 0.35 },
    heavyHead: 30,
  },
  // Flame Dash FOV punch: +deg over `in` s, back over `out` s
  dashFov: { deg: 6, in: 0.08, out: 0.2 },
  // Ember Bolts: each hand nudges the view sideways (rad), alternating left/right; decays with recoil.decay
  emberYaw: 0.004,
  // feel-3 nice-to-haves (feel-spec section 1): Tide heal chime pitch climbs per consecutive heal within chainGap s;
  // Beacon ping when a marked foe takes your damage (rate-limited); frozen foes shatter when killed
  healChime: { vol: 0.35, step: 0.06, max: 8, chainGap: 1.5 },
  chargeReady: { vol: 0.5 },
  markPing: { vol: 0.3, gap: 0.08 },
  shatter: { vol: 0.7, hitStop: 0.07 },
  sound: { bodyVol: 0.5, headVol: 0.5, killVol: 0.7, killTail: 0.4, remoteVol: 0.35, weakPitch: 1.05 },
};
