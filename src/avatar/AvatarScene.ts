import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { VRM } from '@pixiv/three-vrm';
import {
  CHROMA_BLUE_HEX,
  CHROMA_GREEN_HEX,
  STUDIO_DARK_HEX,
  VCAM_PROFILES,
} from '../constants/presets';
import type {
  BackdropSettings,
  FramingPreset,
  FramingSettings,
  LightingSettings,
  PerformanceMode,
  VirtualCamResolution,
} from '../types/studio';
import { disposeVrm } from './vrmLoader';
import { VrmRigController, type RigUpdateInput } from './vrmRig';

const FRAMING_OFFSETS: Record<FramingPreset, { z: number; yOffset: number }> = {
  closeup: { z: 0.65, yOffset: -0.02 },
  bust: { z: 1.05, yOffset: 0.08 },
  half_body: { z: 1.55, yOffset: 0.2 },
};

const BACKDROP_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const LINEAR_TO_SRGB_GLSL = /* glsl */ `
  vec3 linearToSrgb(vec3 linearCol) {
    vec3 c = clamp(linearCol, 0.0, 1.0);
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }
`;

const ACES_FILMIC_GLSL = /* glsl */ `
  vec3 acesFilmic(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
`;

const READBACK_POST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uExposure;
  varying vec2 vUv;

  ${ACES_FILMIC_GLSL}
  ${LINEAR_TO_SRGB_GLSL}

  void main() {
    vec4 tex = texture2D(uTexture, vUv);
    if (tex.a <= 0.0001) discard;
    vec3 linearCol = tex.rgb / tex.a;
    vec3 mapped = acesFilmic(linearCol * uExposure);
    vec3 srgbCol = linearToSrgb(mapped);
    gl_FragColor = vec4(srgbCol, tex.a);
  }
`;

/**
 * Parses a #RRGGBB (or #RGB) hex string directly into normalized [0, 1] sRGB floats
 * without applying sRGB->linear gamma conversion.
 */
export function parseHexToSrgbRgb(hex: string): [number, number, number] {
  const clean = (hex || '').trim().replace(/^#/, '');
  let r = 0x0b;
  let g = 0x0e;
  let b = 0x14;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  }
  return [r / 255, g / 255, b / 255];
}

const BACKDROP_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform vec2 uImageSize;
  uniform float uFitMode; // 0.0 = cover, 1.0 = contain
  uniform float uBlurPx;
  uniform vec3 uFallbackColor;
  varying vec2 vUv;

  ${LINEAR_TO_SRGB_GLSL}

  vec2 computeUv(vec2 uv) {
    float canvasAspect = uResolution.x / max(uResolution.y, 1.0);
    float imageAspect = uImageSize.x / max(uImageSize.y, 1.0);
    vec2 scale = vec2(1.0);
    if (uFitMode < 0.5) {
      // cover
      if (canvasAspect > imageAspect) {
        scale.y = imageAspect / canvasAspect;
      } else {
        scale.x = canvasAspect / imageAspect;
      }
    } else {
      // contain
      if (canvasAspect > imageAspect) {
        scale.x = canvasAspect / imageAspect;
      } else {
        scale.y = imageAspect / canvasAspect;
      }
    }
    return (uv - 0.5) * scale + 0.5;
  }

  void main() {
    vec2 uv = computeUv(vUv);
    vec3 col;
    if (uFitMode >= 0.5 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) {
      col = uFallbackColor;
    } else if (uBlurPx <= 0.1) {
      col = texture2D(uTexture, clamp(uv, 0.0, 1.0)).rgb;
    } else {
      vec2 texel = (uBlurPx / max(uResolution, vec2(1.0))) * 0.45;
      vec4 acc = texture2D(uTexture, clamp(uv, 0.0, 1.0)) * 0.22;
      acc += texture2D(uTexture, clamp(uv + vec2(texel.x, 0.0), 0.0, 1.0)) * 0.13;
      acc += texture2D(uTexture, clamp(uv - vec2(texel.x, 0.0), 0.0, 1.0)) * 0.13;
      acc += texture2D(uTexture, clamp(uv + vec2(0.0, texel.y), 0.0, 1.0)) * 0.13;
      acc += texture2D(uTexture, clamp(uv - vec2(0.0, texel.y), 0.0, 1.0)) * 0.13;
      acc += texture2D(uTexture, clamp(uv + texel, 0.0, 1.0)) * 0.065;
      acc += texture2D(uTexture, clamp(uv - texel, 0.0, 1.0)) * 0.065;
      acc += texture2D(uTexture, clamp(uv + vec2(texel.x, -texel.y), 0.0, 1.0)) * 0.065;
      acc += texture2D(uTexture, clamp(uv + vec2(-texel.x, texel.y), 0.0, 1.0)) * 0.065;
      col = acc.rgb;
    }
    gl_FragColor = vec4(linearToSrgb(col), 1.0);
  }
`;

export interface AvatarSceneCallbacks {
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onStats?: (stats: { renderFps: number; readbackFps: number; droppedFrames: number }) => void;
}

/**
 * Three.js + @pixiv/three-vrm broadcast studio renderer.
 * Supports lighting presets + custom Key/Fill/Rim lights, head-bone auto-framing,
 * Camera Lock, solid & shader-backed image backdrops (Cover/Contain + Blur),
 * 60/30 FPS performance modes, smart tray pause, WebGL context recovery,
 * and 480p/720p/1080p @ 30 FPS RGBA readback.
 */
export class AvatarScene {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private bgScene: THREE.Scene;
  private bgCamera: THREE.OrthographicCamera;
  private bgQuadGeometry: THREE.PlaneGeometry;
  private bgMaterial: THREE.ShaderMaterial;
  private bgTexture: THREE.Texture | null = null;
  private bgImageSize = new THREE.Vector2(16, 9);
  private renderStyle: '3d' | '2.5d' = '3d';
  private backdropSettings: BackdropSettings = {
    mode: 'studio_dark',
    lastChromaMode: 'chroma_green',
    customHex: '#00FF00',
    imageFit: 'cover',
    imageBlurPx: 0,
  };
  private currentVrm: VRM | null = null;
  private rig = new VrmRigController();
  private performanceMode: PerformanceMode = 'smooth_60';
  private readbackLinearTarget: THREE.WebGLRenderTarget | null = null;
  private readbackOutputTarget: THREE.WebGLRenderTarget | null = null;
  private readbackPostScene: THREE.Scene;
  private readbackPostCamera: THREE.OrthographicCamera;
  private readbackPostMaterial: THREE.ShaderMaterial;
  private readbackBuffer: Uint8Array | null = null;
  private readbackFlipBuffer: Uint8Array | null = null;
  private readbackWidth = 0;
  private readbackHeight = 0;
  private lastReadbackAt = 0;
  private renderFrames = 0;
  private readbackFrames = 0;
  private droppedFrames = 0;
  private statsWindowStart = performance.now();
  private lastHeadY = 1.5;
  private callbacks: AvatarSceneCallbacks;
  private contextLost = false;
  private disposed = false;
  private bgLoadSeq = 0;
  private _handleContextLost: (e: Event) => void;
  private _handleContextRestored: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: AvatarSceneCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.autoClear = false;
    this._applyPixelRatio();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 50);
    this.camera.position.set(0, 1.45, 1.05);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 3.5;
    this.controls.target.set(0, 1.42, 0);
    this.controls.update();

    // Studio 3-point lighting
    this.hemiLight = new THREE.HemisphereLight('#dce6ff', '#171d2b', 0.45);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#FFFFFF', 1.85);
    this.keyLight.position.set(1.6, 2.1, 2.0);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#DCE6FF', 0.85);
    this.fillLight.position.set(-1.8, 1.2, 1.6);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight('#818CF8', 1.2);
    this.rimLight.position.set(0.0, 2.0, -2.2);
    this.scene.add(this.rimLight);

    // Full-screen shader backdrop quad
    this.bgScene = new THREE.Scene();
    this.bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: BACKDROP_VERTEX_SHADER,
      fragmentShader: BACKDROP_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: null },
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uImageSize: { value: this.bgImageSize },
        uFitMode: { value: 0.0 },
        uBlurPx: { value: 0.0 },
        uFallbackColor: { value: new THREE.Color(STUDIO_DARK_HEX) },
      },
    });
    this.bgQuadGeometry = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(this.bgQuadGeometry, this.bgMaterial);
    this.bgScene.add(quad);

    // Full-screen ACESFilmic + linear-to-sRGB composite pass for readback FBOs (BUG-28)
    this.readbackPostScene = new THREE.Scene();
    this.readbackPostCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.readbackPostMaterial = new THREE.ShaderMaterial({
      vertexShader: BACKDROP_VERTEX_SHADER,
      fragmentShader: READBACK_POST_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: null },
        uExposure: { value: this.renderer.toneMappingExposure },
      },
    });
    const postQuad = new THREE.Mesh(this.bgQuadGeometry, this.readbackPostMaterial);
    this.readbackPostScene.add(postQuad);

    // WebGL context loss/restore recovery (ADR-36)
    this._handleContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.callbacks.onContextLost?.();
    };
    this._handleContextRestored = () => {
      this.contextLost = false;
      this._applyPixelRatio();
      this.callbacks.onContextRestored?.();
    };
    canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);
  }

  get isContextLost(): boolean {
    return this.contextLost;
  }

  get vrm(): VRM | null {
    return this.currentVrm;
  }

  get rigController(): VrmRigController {
    return this.rig;
  }

  private _applyPixelRatio(): void {
    const dpr =
      this.performanceMode === 'performance_30'
        ? 1
        : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
  }

  setPerformanceMode(mode: PerformanceMode): void {
    this.performanceMode = mode;
    this._applyPixelRatio();
  }

  /**
   * Switches between full perspective 3D rendering and flattened 2.5D parallax/cel framing.
   */
  setRenderStyle(style: '3d' | '2.5d'): void {
    if (this.renderStyle === style) return;
    this.renderStyle = style;
    this.camera.fov = style === '2.5d' ? 22 : 32;
    this.camera.updateProjectionMatrix();
    if (this.currentVrm) {
      this.applyFramingPreset(this.lastFramingPreset);
    }
  }

  private lastFramingPreset: FramingPreset = 'bust';

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.bgMaterial.uniforms.uResolution.value.set(w, h);
  }

  setVrm(nextVrm: VRM | null, framing?: FramingSettings): void {
    if (this.currentVrm && this.currentVrm !== nextVrm) {
      this.scene.remove(this.currentVrm.scene);
      disposeVrm(this.currentVrm);
    }
    this.currentVrm = nextVrm;
    this.rig.attach(nextVrm);
    if (nextVrm) {
      this.scene.add(nextVrm.scene);
      nextVrm.scene.updateMatrixWorld(true);
      const headNode = nextVrm.humanoid?.getNormalizedBoneNode('head');
      if (headNode) {
        const pos = new THREE.Vector3();
        headNode.getWorldPosition(pos);
        this.lastHeadY = pos.y > 0.2 ? pos.y : 1.5;
      } else {
        const box = new THREE.Box3().setFromObject(nextVrm.scene);
        this.lastHeadY = Number.isFinite(box.max.y) ? box.max.y - 0.12 : 1.5;
      }
      if (framing) {
        this.applyFraming(framing, true);
      } else {
        this.applyFramingPreset('bust');
      }
    }
  }

  applyLighting(settings: LightingSettings): void {
    this.renderer.toneMappingExposure = settings.exposure;
    this.keyLight.color.set(settings.key.color);
    this.keyLight.intensity = settings.key.intensity;
    this.fillLight.color.set(settings.fill.color);
    this.fillLight.intensity = settings.fill.intensity;
    this.rimLight.color.set(settings.rim.color);
    this.rimLight.intensity = settings.rim.intensity;
  }

  applyFramingPreset(preset: FramingPreset): void {
    this.lastFramingPreset = preset;
    const spec = FRAMING_OFFSETS[preset];
    const distScale = this.renderStyle === '2.5d' ? 1.48 : 1.0;
    const targetY = this.lastHeadY - spec.yOffset;
    this.controls.target.set(0, targetY, 0);
    this.camera.position.set(0, targetY + 0.03, spec.z * distScale);
    this.controls.update();
  }

  applyFraming(framing: FramingSettings, snapCamera = false): void {
    this.controls.enabled = !framing.locked;
    if (snapCamera) {
      this.applyFramingPreset(framing.preset);
    }
  }

  setBackdrop(settings: BackdropSettings): void {
    this.backdropSettings = { ...settings };
    this.bgMaterial.uniforms.uFitMode.value = settings.imageFit === 'contain' ? 1.0 : 0.0;
    this.bgMaterial.uniforms.uBlurPx.value = Math.max(0, Math.min(20, settings.imageBlurPx));
  }

  async setBackdropImageFromBytes(bytes: Uint8Array, mimeType: string): Promise<void> {
    const seq = ++this.bgLoadSeq;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    try {
      const loader = new THREE.TextureLoader();
      const texture = await loader.loadAsync(url);
      if (this.disposed || seq !== this.bgLoadSeq) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      if (this.bgTexture) {
        this.bgTexture.dispose();
      }
      this.bgTexture = texture;
      const img = texture.image as HTMLImageElement | undefined;
      if (img && img.width > 0 && img.height > 0) {
        this.bgImageSize.set(img.width, img.height);
      }
      this.bgMaterial.uniforms.uTexture.value = texture;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  clearBackdropImage(): void {
    this.bgLoadSeq += 1;
    if (this.bgTexture) {
      this.bgTexture.dispose();
      this.bgTexture = null;
    }
    this.bgMaterial.uniforms.uTexture.value = null;
  }

  private _getBackdropHex(): string {
    switch (this.backdropSettings.mode) {
      case 'chroma_green':
        return CHROMA_GREEN_HEX;
      case 'chroma_blue':
        return CHROMA_BLUE_HEX;
      case 'custom_hex':
        return this.backdropSettings.customHex || STUDIO_DARK_HEX;
      case 'studio_dark':
      case 'custom_image':
      default:
        return STUDIO_DARK_HEX;
    }
  }

  private _renderPass(width: number, height: number): void {
    const bgHex = this._getBackdropHex();
    const useImage = this.backdropSettings.mode === 'custom_image' && this.bgTexture !== null;

    this.renderer.setClearColor(bgHex, 1);
    this.renderer.clear(true, true, true);

    if (useImage) {
      this.bgMaterial.uniforms.uResolution.value.set(width, height);
      this.bgMaterial.uniforms.uFallbackColor.value.set(STUDIO_DARK_HEX);
      this.renderer.render(this.bgScene, this.bgCamera);
      this.renderer.clearDepth();
    }

    this.renderer.render(this.scene, this.camera);
  }

  step(rigInput: RigUpdateInput): void {
    if (this.contextLost) return;
    this.rig.update(rigInput);
    if (this.controls.enabled) {
      this.controls.update();
    }
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setRenderTarget(null);
    this._renderPass(size.x, size.y);
    this.renderFrames += 1;

    const now = performance.now();
    const elapsed = now - this.statsWindowStart;
    if (elapsed >= 1000) {
      const factor = 1000 / elapsed;
      this.callbacks.onStats?.({
        renderFps: Math.round(this.renderFrames * factor),
        readbackFps: Math.round(this.readbackFrames * factor),
        droppedFrames: this.droppedFrames,
      });
      this.renderFrames = 0;
      this.readbackFrames = 0;
      this.statsWindowStart = now;
    }
  }

  /**
   * Captures a top-to-bottom RGBA frame at the requested Virtual Cam profile
   * (480p30 / 720p30 / 1080p30) into a reusable buffer for FV01 framing.
   */
  readbackFrame(
    resolution: VirtualCamResolution,
    nowMs = performance.now(),
  ): { width: number; height: number; rgba: Uint8Array } | null {
    if (this.contextLost) return null;
    const profile = VCAM_PROFILES[resolution];
    const minInterval = 1000 / profile.fps - 1;
    if (nowMs - this.lastReadbackAt < minInterval) {
      return null;
    }
    this.lastReadbackAt = nowMs;

    const { width, height } = profile;
    if (
      this.readbackWidth !== width ||
      this.readbackHeight !== height ||
      !this.readbackLinearTarget ||
      !this.readbackOutputTarget
    ) {
      this.readbackLinearTarget?.dispose();
      this.readbackOutputTarget?.dispose();
      const useHalfFloat = Boolean(this.renderer.capabilities?.isWebGL2);
      this.readbackLinearTarget = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this.readbackOutputTarget = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      });
      const byteLen = width * height * 4;
      this.readbackBuffer = new Uint8Array(byteLen);
      this.readbackFlipBuffer = new Uint8Array(byteLen);
      this.readbackWidth = width;
      this.readbackHeight = height;
    }

    const prevAspect = this.camera.aspect;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    // Pass 1: Render 3D avatar into linear target with transparent background
    this.renderer.setRenderTarget(this.readbackLinearTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);

    // Pass 2: Composite sRGB backdrop + tone-mapped sRGB avatar into output target
    const useImage = this.backdropSettings.mode === 'custom_image' && this.bgTexture !== null;
    this.renderer.setRenderTarget(this.readbackOutputTarget);
    if (useImage) {
      this.bgMaterial.uniforms.uResolution.value.set(width, height);
      this.bgMaterial.uniforms.uFallbackColor.value.set(STUDIO_DARK_HEX);
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.clear(true, false, false);
      this.renderer.render(this.bgScene, this.bgCamera);
    } else {
      const [sr, sg, sb] = parseHexToSrgbRgb(this._getBackdropHex());
      this.renderer.setClearColor(
        new THREE.Color().setRGB(sr, sg, sb, THREE.LinearSRGBColorSpace),
        1,
      );
      this.renderer.clear(true, false, false);
    }
    this.readbackPostMaterial.uniforms.uTexture.value = this.readbackLinearTarget.texture;
    this.readbackPostMaterial.uniforms.uExposure.value = this.renderer.toneMappingExposure;
    this.renderer.render(this.readbackPostScene, this.readbackPostCamera);

    this.renderer.readRenderTargetPixels(
      this.readbackOutputTarget,
      0,
      0,
      width,
      height,
      this.readbackBuffer!,
    );
    this.renderer.setRenderTarget(null);
    this.renderer.setClearAlpha(1);

    this.camera.aspect = prevAspect;
    this.camera.updateProjectionMatrix();

    // Flip bottom-to-top WebGL pixels to top-to-bottom RGBA
    const rowBytes = width * 4;
    const src = this.readbackBuffer!;
    const dst = this.readbackFlipBuffer!;
    for (let y = 0; y < height; y++) {
      const srcOffset = (height - 1 - y) * rowBytes;
      dst.set(src.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
    }

    this.readbackFrames += 1;
    return { width, height, rgba: dst };
  }

  recordDroppedFrame(): void {
    this.droppedFrames += 1;
  }

  dispose(): void {
    this.disposed = true;
    this.bgLoadSeq += 1;
    this.canvas.removeEventListener('webglcontextlost', this._handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored);
    this.readbackLinearTarget?.dispose();
    this.readbackLinearTarget = null;
    this.readbackOutputTarget?.dispose();
    this.readbackOutputTarget = null;
    this.readbackPostMaterial.dispose();
    this.clearBackdropImage();
    this.bgQuadGeometry.dispose();
    this.bgMaterial.dispose();
    if (this.currentVrm) {
      this.scene.remove(this.currentVrm.scene);
      disposeVrm(this.currentVrm);
      this.currentVrm = null;
    }
    this.controls.dispose();
    this.renderer.dispose();
  }
}
