// Shared game context (singleton). Systems register themselves here.
export const G = {
  scene: null, camera: null, handScene: null, handCamera: null,
  renderer: null, audio: null, world: null, player: null, hands: null,
  enemies: null, spells: null, fx: null, lights: null, hud: null, director: null,
  level: null, levelRoot: null,
  time: 0, paused: true,
  difficulty: 'normal',
  settings: { sens: 1.0, touchSens: 1.0, invertY: false, sensY: 1, teamColors: 'default', footsteps: 1, fov: 80, quality: 'medium', autoQ: true, volume: 0.8, music: 0.6, showFps: false, shake: 1, minimap: true },
  stats: { kills: 0, shots: 0, hits: 0, time: 0, damageTaken: 0 },
};

export const DIFF = {
  story: { taken: 0.45, hp: 0.7, acc: 0.55, label: 'Story' },
  normal: { taken: 1.0, hp: 1.0, acc: 1.0, label: 'Slinger' },
  hard: { taken: 1.5, hp: 1.35, acc: 1.25, label: 'Nightmare' },
};

export function saveData(key, val) { try { localStorage.setItem('slinger_' + key, JSON.stringify(val)); } catch (e) { /* storage unavailable */ } }
export function loadData(key, def) { try { const v = localStorage.getItem('slinger_' + key); return v ? JSON.parse(v) : def; } catch (e) { return def; } }

// Vertical field of view to render with. A phone screen is physically small and much wider than 16:9, so at the
// desktop value opponents are specks: touch devices see a narrower slice (80 becomes about 61), so people look
// about 1.4x bigger. The Field of view setting still works on top of it.
export function viewFov() {
  const f = G.settings.fov;
  if (typeof document === 'undefined' || !document.body.classList.contains('touch')) return f;
  return (Math.atan(Math.tan((f * Math.PI) / 360) * 0.7) * 360) / Math.PI;
}
