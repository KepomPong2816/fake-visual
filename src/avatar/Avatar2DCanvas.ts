import {
  CHROMA_BLUE_HEX,
  CHROMA_GREEN_HEX,
  STUDIO_DARK_HEX,
  VCAM_PROFILES,
} from '../constants/presets';
import type {
  BackdropSettings,
  EmotionOverrideId,
  FramingSettings,
  LightingSettings,
  VirtualCamResolution,
} from '../types/studio';
import { audioDbToRmsWeight, damp, type HeadPose } from '../vision/poseMath';

export interface Sprite2DSet {
  idle: string | null;
  talk: string | null;
  blink: string | null;
}

export interface Avatar2DRenderInput {
  dt: number;
  faceDetected: boolean;
  pose: HeadPose;
  inputDb: number;
  mouthOpen: number;
  blink: number;
  gazeX: number;
  gazeY: number;
  emotion: EmotionOverrideId | null;
  framing: FramingSettings;
  lighting: LightingSettings;
  backdrop: BackdropSettings;
}

/**
 * Pure HTML5 2D PNGTuber & lightweight reactive avatar canvas renderer.
 * Works on every device with ZERO WebGL requirement (GPL-3.0-safe procedural Bot-Mascot 2D
 * plus optional user-uploaded Idle / Talk / Blink PNG/WebP sprites).
 * Supports exact RGBA readback at 480p30 / 720p30 / 1080p30 for FV01 VCam/Recording/Streaming.
 */
export class Avatar2DCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readbackCanvas: HTMLCanvasElement | null = null;
  private readbackCtx: CanvasRenderingContext2D | null = null;
  private lastReadbackAt = 0;

  private timeSec = 0;
  private bounce = 0;
  private tiltX = 0;
  private tiltY = 0;
  private roll = 0;
  private idleBlinkLeft = 3.5;
  private blinkAnim = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
  }

  resize(width: number, height: number): void {
    this.canvas.width = Math.max(1, Math.floor(width));
    this.canvas.height = Math.max(1, Math.floor(height));
  }

  private backdropImg: HTMLImageElement | null = null;
  private backdropSeq = 0;
  private sprites: Record<'idle' | 'talk' | 'blink', HTMLImageElement | null> = {
    idle: null,
    talk: null,
    blink: null,
  };
  private spriteSeq: Record<'idle' | 'talk' | 'blink', number> = {
    idle: 0,
    talk: 0,
    blink: 0,
  };

  setBackdropImageUrl(url: string | null): void {
    const seq = ++this.backdropSeq;
    if (!url) {
      this.backdropImg = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (seq === this.backdropSeq) {
        this.backdropImg = img;
      }
    };
    img.onerror = () => {
      if (seq === this.backdropSeq) {
        this.backdropImg = null;
      }
    };
    img.src = url;
  }

  setSprites(urls: Sprite2DSet): void {
    (['idle', 'talk', 'blink'] as const).forEach((slot) => {
      const seq = ++this.spriteSeq[slot];
      const url = urls[slot];
      if (!url) {
        this.sprites[slot] = null;
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (seq === this.spriteSeq[slot]) {
          this.sprites[slot] = img;
        }
      };
      img.onerror = () => {
        if (seq === this.spriteSeq[slot]) {
          this.sprites[slot] = null;
        }
      };
      img.src = url;
    });
  }

  private _drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, b: BackdropSettings): void {
    if (b.mode === 'custom_image' && this.backdropImg && this.backdropImg.naturalWidth > 0) {
      ctx.save();
      ctx.fillStyle = STUDIO_DARK_HEX;
      ctx.fillRect(0, 0, w, h);
      if (b.imageBlurPx > 0) {
        ctx.filter = `blur(${b.imageBlurPx}px)`;
      }
      const iw = this.backdropImg.naturalWidth;
      const ih = this.backdropImg.naturalHeight;
      const ca = w / h;
      const ia = iw / ih;
      let dw = w;
      let dh = h;
      if (b.imageFit === 'cover') {
        if (ca > ia) dh = w / ia;
        else dw = h * ia;
      } else {
        if (ca > ia) dw = h * ia;
        else dh = w / ia;
      }
      ctx.drawImage(this.backdropImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
      return;
    }

    ctx.fillStyle =
      b.mode === 'chroma_green'
        ? CHROMA_GREEN_HEX
        : b.mode === 'chroma_blue'
          ? CHROMA_BLUE_HEX
          : b.mode === 'custom_hex'
            ? b.customHex || STUDIO_DARK_HEX
            : STUDIO_DARK_HEX;
    ctx.fillRect(0, 0, w, h);
  }

  private _renderToContext(ctx: CanvasRenderingContext2D, w: number, h: number, inp: Avatar2DRenderInput): void {
    this._drawBackdrop(ctx, w, h, inp.backdrop);

    const rms = audioDbToRmsWeight(inp.inputDb);
    const talking = rms > 0.14 || inp.mouthOpen > 0.18;
    const isBlinking = inp.blink > 0.5 || this.blinkAnim >= 0;

    const scaleBase =
      inp.framing.preset === 'closeup' ? 1.28 : inp.framing.preset === 'half_body' ? 0.78 : 1.0;

    const cx = w / 2 + this.tiltX * w * 0.045;
    const cy = h * 0.56 - this.bounce * h * 0.04 + this.tiltY * h * 0.03 + Math.sin(this.timeSec * 1.4) * h * 0.006;

    // Optional user-supplied PNGTuber sprites
    const activeSprite =
      (isBlinking && this.sprites.blink) ||
      (talking && this.sprites.talk) ||
      this.sprites.idle;

    if (activeSprite && activeSprite.naturalWidth > 0) {
      const targetH = h * 0.78 * scaleBase;
      const ratio = activeSprite.naturalWidth / activeSprite.naturalHeight;
      const dw = targetH * ratio;
      ctx.save();
      ctx.translate(cx, cy + h * 0.18);
      ctx.rotate(this.roll * 0.35);
      ctx.drawImage(activeSprite, -dw / 2, -targetH * 0.8, dw, targetH);
      ctx.restore();
      return;
    }

    // Procedural Cyberpunk/Broadcast Bot-Mascot 2D vector avatar
    const unit = Math.min(w, h) * 0.0038 * scaleBase;
    const rimColor = inp.lighting.rim.color || '#818CF8';
    const keyColor = inp.lighting.key.color || '#FFFFFF';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.roll * 0.45);

    // Subtle rim glow halo
    ctx.save();
    ctx.shadowColor = rimColor;
    ctx.shadowBlur = 24 * unit;
    ctx.fillStyle = '#141B29';
    // Shoulders / torso
    ctx.beginPath();
    ctx.ellipse(0, 74 * unit, 68 * unit, 44 * unit, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Chest emblem
    ctx.fillStyle = '#6366F1';
    ctx.beginPath();
    ctx.arc(0, 62 * unit, 9 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(28 * unit, 64 * unit, 3.5 * unit, 0, Math.PI * 2);
    ctx.fill();

    // Antenna
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 4 * unit;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -48 * unit);
    ctx.lineTo(0, -68 * unit);
    ctx.stroke();
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(0, -73 * unit, 7 * unit, 0, Math.PI * 2);
    ctx.fill();

    // Headset band & ear cups
    ctx.strokeStyle = '#6366F1';
    ctx.lineWidth = 10 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, 58 * unit, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    ctx.fillStyle = '#6366F1';
    ctx.beginPath();
    ctx.roundRect(-66 * unit, -18 * unit, 18 * unit, 40 * unit, 8 * unit);
    ctx.roundRect(48 * unit, -18 * unit, 18 * unit, 40 * unit, 8 * unit);
    ctx.fill();

    // Helmet shell
    ctx.fillStyle = '#252D40';
    ctx.strokeStyle = keyColor;
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.2 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, 48 * unit, 0, Math.PI * 2);
    ctx.fill();

    // Visor glass
    ctx.fillStyle = '#05070C';
    ctx.beginPath();
    ctx.roundRect(-37 * unit, -22 * unit, 74 * unit, 48 * unit, 21 * unit);
    ctx.fill();

    // Parallax inner face offset for lively 2D depth
    const fx = inp.gazeX * 5 * unit + this.tiltX * 4 * unit;
    const fy = -inp.gazeY * 4 * unit + this.tiltY * 3 * unit;

    // LED eyes
    ctx.save();
    ctx.fillStyle = '#22D3EE';
    ctx.shadowColor = '#22D3EE';
    ctx.shadowBlur = 10 * unit;
    const eyeH = isBlinking
      ? 2.2 * unit
      : inp.emotion === 'surprised'
        ? 11 * unit
        : inp.emotion === 'happy'
          ? 4.5 * unit
          : 8.5 * unit;
    for (const sx of [-15, 15]) {
      ctx.beginPath();
      ctx.ellipse(sx * unit + fx, -4 * unit + fy, 7 * unit, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // LED mouth
    ctx.save();
    const openAmt = Math.max(inp.mouthOpen, rms);
    ctx.strokeStyle = '#67E8F9';
    ctx.fillStyle = '#67E8F9';
    ctx.shadowColor = '#67E8F9';
    ctx.shadowBlur = 8 * unit;
    ctx.lineWidth = 4 * unit;
    ctx.lineCap = 'round';
    if (openAmt > 0.14) {
      ctx.beginPath();
      ctx.ellipse(fx, 13 * unit + fy, 12 * unit, (3 + openAmt * 11) * unit, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (inp.emotion === 'angry' || inp.emotion === 'sad') {
      ctx.beginPath();
      ctx.arc(fx, 21 * unit + fy, 12 * unit, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(fx, 6 * unit + fy, 14 * unit, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  step(input: Avatar2DRenderInput): void {
    const dt = Math.max(0, Math.min(input.dt, 0.25));
    this.timeSec += dt;

    // Auto idle blink when face is not tracked
    if (!input.faceDetected) {
      if (this.blinkAnim >= 0) {
        this.blinkAnim += dt;
        if (this.blinkAnim >= 0.14) {
          this.blinkAnim = -1;
          this.idleBlinkLeft = 3.2 + Math.random() * 2.4;
        }
      } else {
        this.idleBlinkLeft -= dt;
        if (this.idleBlinkLeft <= 0) this.blinkAnim = 0;
      }
    } else {
      this.blinkAnim = -1;
    }

    const targetBounce = Math.max(audioDbToRmsWeight(input.inputDb), input.mouthOpen * 0.6);
    this.bounce = damp(this.bounce, targetBounce, 18, dt);
    this.tiltX = damp(this.tiltX, input.faceDetected ? input.pose.yaw : 0, 12, dt);
    this.tiltY = damp(this.tiltY, input.faceDetected ? input.pose.pitch : 0, 12, dt);
    this.roll = damp(this.roll, input.faceDetected ? input.pose.roll : 0, 12, dt);

    this._renderToContext(this.ctx, this.canvas.width, this.canvas.height, input);
  }

  readbackFrame(
    resolution: VirtualCamResolution,
    input: Avatar2DRenderInput,
    nowMs = performance.now(),
  ): { width: number; height: number; rgba: Uint8Array } | null {
    const profile = VCAM_PROFILES[resolution];
    const minInterval = 1000 / profile.fps - 1;
    if (nowMs - this.lastReadbackAt < minInterval) return null;
    this.lastReadbackAt = nowMs;

    if (!this.readbackCanvas || !this.readbackCtx) {
      this.readbackCanvas = document.createElement('canvas');
      this.readbackCtx = this.readbackCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!this.readbackCtx) return null;
    if (this.readbackCanvas.width !== profile.width || this.readbackCanvas.height !== profile.height) {
      this.readbackCanvas.width = profile.width;
      this.readbackCanvas.height = profile.height;
    }
    this._renderToContext(this.readbackCtx, profile.width, profile.height, input);
    const img = this.readbackCtx.getImageData(0, 0, profile.width, profile.height);
    return {
      width: profile.width,
      height: profile.height,
      rgba: new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    };
  }
}
