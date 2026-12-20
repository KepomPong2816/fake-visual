import { describe, expect, it } from 'vitest';
import { classifyDeviceTier } from '../vision/deviceCapabilities';

describe('deviceCapabilities', () => {
  it('classifies software renderer or no WebGL2 as low tier (2D + lightweight preview)', () => {
    const noGl = classifyDeviceTier({ hasWebgl2: false, rendererName: '', cores: 8 });
    expect(noGl.tier).toBe('low');
    expect(noGl.recommendedAvatarMode).toBe('2d');
    expect(noGl.recommendedPerformanceMode).toBe('performance_30');
    expect(noGl.recommendedPreviewQuality).toBe('lightweight');

    const swift = classifyDeviceTier({
      hasWebgl2: true,
      rendererName: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
      cores: 12,
    });
    expect(swift.tier).toBe('low');
    expect(swift.recommendedAvatarMode).toBe('2d');
  });

  it('classifies integrated / entry laptop GPUs as medium tier', () => {
    const iris = classifyDeviceTier({
      hasWebgl2: true,
      rendererName: 'Intel(R) Iris(R) Xe Graphics',
      cores: 8,
    });
    expect(iris.tier).toBe('medium');
    expect(iris.recommendedAvatarMode).toBe('3d');
    expect(iris.recommendedPreviewQuality).toBe('lightweight');
  });

  it('classifies discrete RTX/RX/Arc GPUs with >= 8 cores as high tier (live preview)', () => {
    const rtx = classifyDeviceTier({
      hasWebgl2: true,
      rendererName: 'NVIDIA GeForce RTX 4070',
      cores: 16,
    });
    expect(rtx.tier).toBe('high');
    expect(rtx.recommendedAvatarMode).toBe('3d');
    expect(rtx.recommendedPerformanceMode).toBe('smooth_60');
    expect(rtx.recommendedPreviewQuality).toBe('live');
  });
});
