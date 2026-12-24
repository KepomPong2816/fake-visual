"""Unit tests for Broadcast Voice Cleanup, noise gate, 8 DSP presets, limiter, and Soft Mute."""

from __future__ import annotations

import math

import numpy as np
import pytest

from engine.dsp_processor import DspProcessor, LIMITER_CEIL, compute_dbfs
from engine.protocol import AudioConfig, BUILTIN_PRESETS, SAMPLE_RATE, VALID_BLOCK_SIZES

DSP_PRESET_IDS = [k for k in BUILTIN_PRESETS if k != "onnx_custom"]


def _sine(freq_hz: float, length: int, amp: float = 0.4, phase: float = 0.0) -> np.ndarray:
    t = np.arange(length, dtype=np.float32) / SAMPLE_RATE
    return (amp * np.sin(2.0 * math.pi * freq_hz * t + phase)).astype(np.float32)


def test_broadcast_voice_cleanup_attenuates_rumble_and_preserves_voice():
    dsp = DspProcessor(SAMPLE_RATE, 256)
    cfg = AudioConfig.from_dict({"preset": "bypass", "voiceCleanup": True, "noiseGateDb": -70.0})

    # Feed 30 Hz rumble for ~250 ms
    rumble = _sine(30.0, 256 * 48, amp=0.5)
    rumble_out = [dsp.process_block(rumble[i : i + 256], cfg) for i in range(0, rumble.size, 256)]
    rumble_tail = np.concatenate(rumble_out[-16:])

    # Reset DSP for clean 440 Hz voice comparison
    dsp_v = DspProcessor(SAMPLE_RATE, 256)
    voice = _sine(440.0, 256 * 48, amp=0.5)
    voice_out = [dsp_v.process_block(voice[i : i + 256], cfg) for i in range(0, voice.size, 256)]
    voice_tail = np.concatenate(voice_out[-16:])

    # Raw input RMS of both signals is identical (~-9 dBFS)
    raw_db = compute_dbfs(rumble[-256 * 16 :])
    rumble_db = compute_dbfs(rumble_tail)
    voice_db = compute_dbfs(voice_tail)
    # 80 Hz 2nd-order HPF + +2.5 dB makeup strongly attenuates 30 Hz rumble vs raw input
    assert rumble_db < raw_db - 12.0, f"Expected HPF to suppress 30Hz ({rumble_db} vs raw {raw_db})"
    # Voice remains clearly above suppressed rumble even after 3:1 compression
    assert voice_db > rumble_db + 8.0, f"Expected 440Hz well above 30Hz ({voice_db} vs {rumble_db})"


def test_noise_gate_attenuates_below_threshold():
    dsp = DspProcessor(SAMPLE_RATE, 256)
    cfg = AudioConfig.from_dict({"preset": "bypass", "voiceCleanup": False, "noiseGateDb": -35.0})

    quiet = _sine(440.0, 256 * 40, amp=0.002)  # ~ -57 dBFS
    out_blocks = [dsp.process_block(quiet[i : i + 256], cfg) for i in range(0, quiet.size, 256)]
    tail = out_blocks[-1]
    assert compute_dbfs(tail) < compute_dbfs(quiet[-256:]) - 6.0


@pytest.mark.parametrize("preset_id", DSP_PRESET_IDS)
@pytest.mark.parametrize("block_size", VALID_BLOCK_SIZES)
def test_all_dsp_presets_and_block_sizes_are_finite_and_limited(preset_id: str, block_size: int):
    dsp = DspProcessor(SAMPLE_RATE, block_size)
    cfg = AudioConfig.from_dict({"preset": preset_id, "blockSize": block_size})

    # Loud complex tone to exercise STFT, character effects, and limiter
    total = block_size * 12
    t = np.arange(total, dtype=np.float32) / SAMPLE_RATE
    sig = (0.8 * np.sin(2.0 * math.pi * 220.0 * t) + 0.6 * np.sin(2.0 * math.pi * 660.0 * t)).astype(
        np.float32
    )

    for i in range(0, total, block_size):
        out = dsp.process_block(sig[i : i + block_size], cfg)
        assert out.shape == (block_size,)
        assert np.all(np.isfinite(out))
        assert float(np.max(np.abs(out))) <= LIMITER_CEIL + 1e-4


def test_extreme_pitch_and_formant_remain_stable():
    dsp = DspProcessor(SAMPLE_RATE, 256)
    sig = _sine(330.0, 256 * 16, amp=0.9)
    for pitch, formant in ((-12.0, -0.5), (12.0, 0.5)):
        cfg = AudioConfig.from_dict(
            {
                "preset": "deep_male",
                "pitchSemitones": pitch,
                "formantShift": formant,
                "voiceCleanup": True,
                "noiseGateDb": -70.0,
            }
        )
        for i in range(0, sig.size, 256):
            out = dsp.process_block(sig[i : i + 256], cfg)
            assert np.all(np.isfinite(out))
            assert float(np.max(np.abs(out))) <= 1.0


def test_soft_mute_ramps_smoothly_and_keeps_input_vu_live():
    dsp = DspProcessor(SAMPLE_RATE, 256)
    raw = np.ones(256, dtype=np.float32) * 0.5
    assert compute_dbfs(raw) > -10.0

    # Unmuted baseline
    out_unmuted = dsp.apply_soft_mute(raw)
    assert np.allclose(out_unmuted, raw)

    # Trigger Soft Mute (~5 ms = 240 samples)
    dsp.set_muted(True)
    ramp_block = dsp.apply_soft_mute(raw)
    assert ramp_block[0] > 0.45
    assert ramp_block[-1] == pytest.approx(0.0, abs=1e-5)
    # Monotonic non-increasing ramp
    assert np.all(np.diff(ramp_block) <= 1e-6)

    # Subsequent block is exact silence while raw inputDb stays live
    silent_block = dsp.apply_soft_mute(raw)
    assert np.all(silent_block == 0.0)
    assert compute_dbfs(raw) > -10.0

    # Unmute ramps smoothly back up
    dsp.set_muted(False)
    unmute_ramp = dsp.apply_soft_mute(raw)
    assert unmute_ramp[0] == pytest.approx(0.0, abs=1e-5)
    assert unmute_ramp[-1] > 0.45


def test_dsp_recovers_from_nan_inf_and_wraps_sum_phase_float64():
    dsp = DspProcessor(SAMPLE_RATE, 256)
    cfg = AudioConfig.from_dict(
        {
            "preset": "deep_male",
            "pitchSemitones": 5.0,
            "formantShift": 0.1,
            "voiceCleanup": True,
            "noiseGateDb": -70.0,
        }
    )

    poison = _sine(440.0, 256)
    poison[10] = float("nan")
    poison[20] = float("inf")
    out_p = dsp.process_block(poison, cfg)
    assert np.all(np.isfinite(out_p))

    clean = _sine(440.0, 256, amp=0.5)
    for _ in range(20):
        out = dsp.process_block(clean, cfg)
        assert np.all(np.isfinite(out))
    assert float(np.max(np.abs(out))) > 0.05

    # Verify float64 wrapped phase accumulator stays bounded in [-pi, pi]
    assert dsp._sum_phase.dtype == np.float64
    for _ in range(1000):
        dsp.process_block(clean, cfg)
    assert np.all(np.abs(dsp._sum_phase) <= math.pi + 1e-6)
