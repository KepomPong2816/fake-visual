import type {
  AvatarRenderMode,
  PerformanceMode,
  StudioPreviewQuality,
} from '../types/studio';

export type DeviceTier = 'high' | 'medium' | 'low';

export interface DeviceCapabilityInput {
  hasWebgl2: boolean;
  rendererName: string;
  cores: number;
}

export interface DeviceProfile {
  tier: DeviceTier;
  hasWebgl2: boolean;
  rendererName: string;
  cores: number;
  recommendedAvatarMode: AvatarRenderMode;
  recommendedPerformanceMode: PerformanceMode;
  recommendedPreviewQuality: Exclude<StudioPreviewQuality, 'auto'>;
}

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|microsoft basic render/i;
const DISCRETE_HIGH_RE = /\b(rtx|radeon rx|arc\s*[ab]\d|quadro|gtx\s*(16|10[78]|9[78]))\b/i;

export function classifyDeviceTier(input: DeviceCapabilityInput): DeviceProfile {
  const name = (input.rendererName || '').trim();
  const cores = Math.max(1, Number.isFinite(input.cores) ? Math.floor(input.cores) : 4);

  if (!input.hasWebgl2 || SOFTWARE_RENDERER_RE.test(name)) {
    return {
      tier: 'low',
      hasWebgl2: input.hasWebgl2,
      rendererName: name || 'Software / No WebGL2',
      cores,
      recommendedAvatarMode: '2d',
      recommendedPerformanceMode: 'performance_30',
      recommendedPreviewQuality: 'lightweight',
    };
  }

  if (DISCRETE_HIGH_RE.test(name) && cores >= 8) {
    return {
      tier: 'high',
      hasWebgl2: true,
      rendererName: name,
      cores,
      recommendedAvatarMode: '3d',
      recommendedPerformanceMode: 'smooth_60',
      recommendedPreviewQuality: 'live',
    };
  }

  if (cores <= 4 && !DISCRETE_HIGH_RE.test(name)) {
    return {
      tier: 'low',
      hasWebgl2: true,
      rendererName: name || 'Integrated GPU',
      cores,
      recommendedAvatarMode: '2d',
      recommendedPerformanceMode: 'performance_30',
      recommendedPreviewQuality: 'lightweight',
    };
  }

  return {
    tier: 'medium',
    hasWebgl2: true,
    rendererName: name || 'Integrated / Entry GPU',
    cores,
    recommendedAvatarMode: '3d',
    recommendedPerformanceMode: 'smooth_60',
    recommendedPreviewQuality: 'lightweight',
  };
}

/**
 * Probes host WebGL2 & CPU core count safely (returns low-tier fallback in headless/jsdom).
 */
export function detectDeviceCapabilities(): DeviceProfile {
  const cores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;

  let hasWebgl2 = false;
  let rendererName = '';

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (gl) {
        hasWebgl2 = true;
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        }
        const loseExt = gl.getExtension('WEBGL_lose_context');
        loseExt?.loseContext();
      }
    } catch {
      hasWebgl2 = false;
    }
  }

  return classifyDeviceTier({ hasWebgl2, rendererName, cores });
}
