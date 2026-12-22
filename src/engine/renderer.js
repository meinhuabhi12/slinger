// Renderer + post-processing chain: scene -> hands overlay -> bloom -> grade -> output -> FXAA
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDamage: { value: 0 },
    uLow: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 0.5, 0.2) },
    uSat: { value: 1.0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uVig: { value: 1.0 },
    uFade: { value: 0 },
    uWarp: { value: 0 },
    uWarpColor: { value: new THREE.Color(1, 0.45, 0.15) },
    uShock: { value: 0 },
    uGlitch: { value: 0 },
    uAspect: { value: 1.78 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uDamage, uLow, uFlash, uSat, uVig, uFade, uWarp, uShock, uGlitch, uAspect;
    uniform vec3 uFlashColor, uTint, uWarpColor;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 uv = vUv;
      // karma / heat haze rippling in from the screen edges
      float edgeW = smoothstep(0.04, 0.3, r2);
      uv += uWarp * edgeW * 0.007 * vec2(sin(vUv.y * 38.0 + uTime * 3.1), cos(vUv.x * 33.0 - uTime * 2.7));
      // shockwave ring expanding from the centre (Wrath)
      float ring = 0.0;
      if (uShock > 0.0) {
        vec2 ca2 = c * vec2(uAspect, 1.0);
        float d = length(ca2);
        ring = 1.0 - smoothstep(0.0, 0.09, abs(d - uShock * 1.15));
        uv -= (c / (length(c) + 1e-4)) * ring * 0.035 * (1.0 - uShock);
      }
      // digital glitch: horizontal slices jump sideways
      float gl = 0.0;
      if (uGlitch > 0.001) {
        float row = floor(uv.y * 46.0 + floor(uTime * 23.0) * 0.37);
        gl = step(1.0 - uGlitch * 0.4, hash(vec2(row, floor(uTime * 24.0))));
        uv.x += gl * (hash(vec2(row * 1.7, floor(uTime * 31.0))) - 0.5) * 0.06 * uGlitch;
      }
      float ca = 0.0012 + uDamage * 0.008 + uGlitch * 0.014 + uWarp * edgeW * 0.004 + ring * 0.01;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      col += uWarpColor * (edgeW * uWarp * 0.1 + ring * (1.0 - uShock) * 0.35);
      col = mix(col, col * vec3(0.85, 0.95, 1.2) + uWarpColor * 0.04, gl * 0.35);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat) * uTint;
      float vig = 1.0 - smoothstep(0.12, 0.75, r2 * uVig * 1.6);
      col *= mix(0.35, 1.0, vig);
      float edge = smoothstep(0.08, 0.45, r2);
      float pulse = uLow * (0.55 + 0.45 * sin(uTime * 5.0));
      col = mix(col, col * 0.35 + vec3(0.35, 0.0, 0.0), clamp(edge * (uDamage * 1.2 + pulse * 0.8), 0.0, 0.9));
      col += uFlashColor * uFlash * (0.25 + edge);
      float n = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime * 7.0) * 100.0);
      col += (n - 0.5) * 0.025 * (0.15 + l);
      col *= 1.0 - uFade;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

export class Renderer {
  constructor(canvas) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // production: don't block on shader compile/link status (three queries GL logs synchronously otherwise); ?debug turns it back on
    r.debug.checkShaderErrors = typeof location !== 'undefined' && /[?&]debug/.test(location.search);
    this.r = r;
    this.quality = 'medium';
    this.composer = new EffectComposer(r);
    this.scenePass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.handPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.handPass.clear = false;
    this.handPass.clearDepth = true;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.55, 0.82);
    this.grade = new ShaderPass(GradeShader);
    this.output = new OutputPass();
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.scenePass);
    this.composer.addPass(this.handPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.output);
    this.composer.addPass(this.fxaa);
    this.U = this.grade.uniforms;
    this.bloomHold = false; this.bloomWanted = true; this.bloomFade = 1;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // phones can report the old size right after a rotation or going fullscreen: measure again once settled
    for (const [t, ev] of [[window, 'orientationchange'], [document, 'fullscreenchange']]) t.addEventListener(ev, () => setTimeout(() => this.resize(), 350));
  }
  setScenes(scene, camera, handScene, handCamera) {
    this.scenePass.scene = scene; this.scenePass.camera = camera;
    this.handPass.scene = handScene; this.handPass.camera = handCamera;
    this.handPass.enabled = !!handScene;
    this.camera = camera; this.handCamera = handCamera;
  }
  // Bloom is held off for the first title frame (its 8 programs are the biggest single block of shader compiles);
  // warmBloom() compiles them one per frame after the title is up, then fades bloom in.
  warmBloom() {
    if (this._bloomWarm) return this._bloomWarm;
    const b = this.bloom, mats = [b.materialHighPassFilter, ...(b.separableBlurMaterials || []), b.compositeMaterial, b.blendMaterial].filter(Boolean);
    const geo = new THREE.PlaneGeometry(2, 2), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._bloomWarm = new Promise((done) => {
      const step = () => {
        const m = mats.shift();
        if (m) { try { const prev = this.r.getRenderTarget(); this.r.setRenderTarget(this.composer.renderTarget1); this.r.compile(new THREE.Mesh(geo, m), cam); this.r.setRenderTarget(prev); } catch (e) { /* optimisation only */ } requestAnimationFrame(step); return; }
        geo.dispose(); this.bloomHold = false; this.bloomFade = 0; this.bloom.enabled = this.bloomWanted; done();
      };
      requestAnimationFrame(step);
    });
    return this._bloomWarm;
  }
  pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    if (this.prOverride) return Math.min(dpr, this.prOverride);
    if (this.quality === 'low') return Math.min(dpr, 1) * 0.75;
    if (this.quality === 'high') return Math.min(dpr, 1.75);
    return Math.min(dpr, 1.25);
  }
  // auto-quality level (engine/autoquality.js): pixel ratio cap, shadows, bloom, FXAA
  applyLevel(L) {
    this.quality = L.label; this.prOverride = L.pr;
    const shadows = !!L.shadows;
    if (this.r.shadowMap.enabled !== shadows) { this.r.shadowMap.enabled = shadows; this.needsMaterialUpdate = true; }
    this.bloomWanted = !!L.bloom; this.bloom.enabled = this.bloomWanted && !this.bloomHold;
    this.fxaa.enabled = L.fxaa;
    this.resize();
  }
  setQuality(q) {
    this.prOverride = 0; this.fxaa.enabled = true;
    this.quality = q;
    const shadows = q !== 'low';
    if (this.r.shadowMap.enabled !== shadows) {
      this.r.shadowMap.enabled = shadows;
      this.needsMaterialUpdate = true;
    }
    this.bloomWanted = q !== 'low'; this.bloom.enabled = this.bloomWanted && !this.bloomHold;
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.pixelRatio();
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
    if (this.U) this.U.uAspect.value = w / h;
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.handCamera) { this.handCamera.aspect = w / h; this.handCamera.updateProjectionMatrix(); }
    this.onResize?.(w, h, pr);
  }
  // one-shot effects: a shockwave ring from the centre, and a burst of glitch slices
  shock(color) { this.U.uShock.value = 0.001; if (color) this.U.uWarpColor.value.copy(color); }
  glitch(v) { this.U.uGlitch.value = Math.max(this.U.uGlitch.value, v); }
  tickFx(dt) {
    const U = this.U;
    if (U.uShock.value > 0) { U.uShock.value += dt * 1.35; if (U.uShock.value >= 1) U.uShock.value = 0; }
    U.uGlitch.value *= Math.pow(0.004, dt);
    if (U.uGlitch.value < 0.01) U.uGlitch.value = 0;
  }
  render(dt) {
    if (this.bloomFade < 1) { // fade bloom in after warmBloom() so it doesn't pop
      this.bloomFade = Math.min(1, this.bloomFade + (dt || 0.016) / 0.8);
      const s = this.bloom.strength; this.bloom.strength = s * this.bloomFade; this.composer.render(dt); this.bloom.strength = s; return;
    }
    this.composer.render(dt);
  }
}
