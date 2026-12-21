// Keyboard + mouse input with pointer lock (and a fallback when the frame refuses lock).
export const Input = {
  keys: new Set(),
  pressed: new Set(),
  dx: 0, dy: 0,
  left: false, right: false,
  leftPressed: false, rightPressed: false, rightReleased: false, leftReleased: false,
  wheel: 0,
  locked: false,
  lockFailed: false,
  enabled: false,
  canvas: null,
  lastMX: null, lastMY: null,
  onUnlock: null,
  touch: false, moveX: 0, moveZ: 0, sprint: false, // touch.js: analog stick (-1..1) and stick-sprint

  init(canvas) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (this.enabled && ['Space', 'Tab', 'KeyQ', 'KeyF', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.left = this.right = false; });
    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX; this.mouseY = e.clientY;
      if (!this.enabled) { this.lastMX = null; return; }
      if (this.locked) {
        const mx = e.movementX || 0, my = e.movementY || 0;
        // Chrome occasionally reports a huge spike on lock/unlock; drop those
        if (Math.abs(mx) < 400 && Math.abs(my) < 400) { this.dx += mx; this.dy += my; }
      } else if (this.lockFailed && !this.cursorFree) { // not on the pick/match screens: there the cursor is for clicking, it must not turn the camera
        // fallback: relative mouse movement while the cursor is over the game
        if (this.lastMX !== null) {
          const mx = e.clientX - this.lastMX, my = e.clientY - this.lastMY;
          if (Math.abs(mx) < 160 && Math.abs(my) < 160) { this.dx += mx; this.dy += my; }
        }
        this.lastMX = e.clientX; this.lastMY = e.clientY;
      }
    });
    document.addEventListener('mouseleave', () => { this.lastMX = null; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.lastMX = null;
      // the first lock request can be refused without a fresh click; retry on click
      if (!this.locked && !this.cursorFree && performance.now() - (this.lastTry || 0) > 2000) { this.lastTry = performance.now(); this.lock(); }
      if (e.button === 0) { this.left = true; this.leftPressed = true; }
      if (e.button === 2) { this.right = true; this.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { if (this.left) this.leftReleased = true; this.left = false; }
      if (e.button === 2) { if (this.right) this.rightReleased = true; this.right = false; }
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) { this.lockFailed = false; this.onLock?.(); }
      if (was && !this.locked) this.onUnlock?.();
    });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });
  },

  async lock(force) {
    if (this.locked) return true;
    if (this.cursorFree && !force) return true; // a menu screen (pick/match card) owns the mouse: do not grab it back
    if (this.touch) { this.locked = true; this.lockFailed = false; return true; } // touch play needs no pointer lock
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.then) await p;
      return true;
    } catch (e) {
      try {
        const p2 = this.canvas.requestPointerLock();
        if (p2 && p2.then) await p2;
        return true;
      } catch (e2) {
        this.lockFailed = true;
        return false;
      }
    }
  },
  // fallback turning: holding the cursor near the left/right edge keeps turning
  edgeTurn(dt) {
    if (this.locked || !this.lockFailed || !this.enabled || this.mouseX == null) return 0;
    const w = window.innerWidth, e = w * 0.07;
    if (this.mouseX < e) return -700 * dt * (1 - this.mouseX / e);
    if (this.mouseX > w - e) return 700 * dt * (1 - (w - this.mouseX) / e);
    return 0;
  },
  unlock() { if (this.touch) this.locked = false; if (document.pointerLockElement) document.exitPointerLock(); },

  down(code) { return this.keys.has(code); },
  hit(code) { return this.pressed.has(code); },
  endFrame() {
    this.pressed.clear();
    this.dx = this.dy = 0;
    this.leftPressed = this.rightPressed = this.rightReleased = this.leftReleased = false;
    this.wheel = 0;
  },
};
