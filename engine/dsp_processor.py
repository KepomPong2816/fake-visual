"""Real-time audio DSP chain for Fake Visual Studio.

Stages:
  1. Broadcast Voice Cleanup (80 Hz Butterworth HPF + gentle 3:1 soft-knee compressor)
  2. Smooth RMS Noise Gate (attack/release envelope)
  3. Bypass Fast-Path OR STFT Overlap-Add Pitch + Cepstral Formant Shifter
  4. Lightweight per-preset character effect (ring_mod / sub_octave / warm_eq)
  5. tanh Soft Limiter (-0.5 dBFS)
  6. Sample-accurate ~5 ms Soft Mute ramp
"""

from __future__ import annotations

import math

import numpy as np
from scipy.signal import butter, sosfilt, sosfilt_zi

from engine.protocol import AudioConfig, SAMPLE_RATE

LIMITER_CEIL = 0.944  # -0.5 dBFS
SOFT_MUTE_MS = 5.0


def compute_dbfs(block: np.ndarray) -> float:
    """Compute RMS level in dBFS clamped to [-120.0, 0.0]."""
    if block.size == 0:
        return -120.0
    rms = float(np.sqrt(np.mean(np.square(block, dtype=np.float64))))
    if not math.isfinite(rms) or rms <= 1e-6:
        return -120.0
    return max(-120.0, min(0.0, 20.0 * math.log10(rms)))


def _make_low_shelf_sos(sample_rate: int, freq_hz: float, gain_db: float, q: float = 0.707) -> np.ndarray:
    """Design a 2nd-order RBJ low-shelf biquad returned as SOS."""
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq_hz / sample_rate
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * q)
    two_sqrt_a_alpha = 2.0 * math.sqrt(a) * alpha

    b0 = a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha)
    b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0)
    b2 = a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha)
    a0 = (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha
    a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0)
    a2 = (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha

    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


class DspProcessor:
    """Stateful real-time mono float32 voice processor."""

    def __init__(self, sample_rate: int = SAMPLE_RATE, block_size: int = 256) -> None:
        self.sample_rate = sample_rate
        self.block_size = block_size
        self.n_fft = max(1024, block_size * 2)
        self.n_bins = self.n_fft // 2 + 1
        self.window = np.hanning(self.n_fft).astype(np.float32)

        # STFT analysis/synthesis ring buffers
        self._in_fifo = np.zeros(self.n_fft, dtype=np.float32)
        self._out_ola = np.zeros(self.n_fft + self.block_size * 4, dtype=np.float32)
        self._win_norm = np.zeros(self.n_fft + self.block_size * 4, dtype=np.float32)
        self._prev_phase = np.zeros(self.n_bins, dtype=np.float32)
        self._sum_phase = np.zeros(self.n_bins, dtype=np.float64)
        self._bin_freqs = (
            2.0 * np.pi * np.arange(self.n_bins, dtype=np.float32) / self.n_fft
        )
        self._bin_indices = np.arange(self.n_bins, dtype=np.float32)

        # Broadcast Voice Cleanup: 80 Hz HPF + 3:1 compressor state
        self._hpf_sos = butter(2, 80.0, btype="highpass", fs=sample_rate, output="sos")
        self._hpf_zi = sosfilt_zi(self._hpf_sos) * 0.0
        self._comp_env = 0.0

        # Noise gate state
        self._gate_gain = 1.0

        # Character effect states
        self._ring_phase = 0.0
        self._sub_lp_sos = butter(2, 180.0, btype="lowpass", fs=sample_rate, output="sos")
        self._sub_lp_zi = sosfilt_zi(self._sub_lp_sos) * 0.0
        self._sub_prev_sample = 0.0
        self._sub_flip = 1.0
        self._warm_sos = _make_low_shelf_sos(sample_rate, 160.0, 3.0)
        self._warm_zi = sosfilt_zi(self._warm_sos) * 0.0

        # Soft mute state (~5 ms linear ramp)
        self._mute_ramp_samples = max(1, int(sample_rate * (SOFT_MUTE_MS / 1000.0)))
        self._muted = False
        self._mute_gain = 1.0

    def reconfigure(self, block_size: int) -> None:
        if block_size == self.block_size:
            return
        muted = self._muted
        mute_gain = self._mute_gain
        self.__init__(self.sample_rate, block_size)
        self._muted = muted
        self._mute_gain = mute_gain

    def reset_states(self) -> None:
        """Clear all stateful filter/STFT buffers while preserving soft-mute state."""
        self._in_fifo.fill(0.0)
        self._out_ola.fill(0.0)
        self._win_norm.fill(0.0)
        self._prev_phase.fill(0.0)
        self._sum_phase.fill(0.0)
        self._hpf_zi = sosfilt_zi(self._hpf_sos) * 0.0
        self._comp_env = 0.0
        self._gate_gain = 1.0
        self._ring_phase = 0.0
        self._sub_lp_zi = sosfilt_zi(self._sub_lp_sos) * 0.0
        self._sub_prev_sample = 0.0
        self._sub_flip = 1.0
        self._warm_zi = sosfilt_zi(self._warm_sos) * 0.0

    def set_muted(self, muted: bool) -> None:
        self._muted = bool(muted)

    @property
    def is_muted(self) -> bool:
        return self._muted

    def apply_soft_mute(self, block: np.ndarray) -> np.ndarray:
        """Apply click-free ~5 ms linear fade ramp to output block."""
        n = block.shape[0]
        if n == 0:
            return block
        target = 0.0 if self._muted else 1.0
        if self._mute_gain == target:
            if target == 0.0:
                return np.zeros(n, dtype=np.float32)
            return block.astype(np.float32, copy=False)

        step = 1.0 / self._mute_ramp_samples
        if target < self._mute_gain:
            end_gain = max(0.0, self._mute_gain - step * n)
            ramp = np.linspace(self._mute_gain, end_gain, n, endpoint=False, dtype=np.float32)
            # Ensure samples after reaching 0 stay strictly 0
            if self._mute_gain - step * n < 0.0:
                steps_to_zero = int(math.ceil(self._mute_gain / step))
                ramp = np.zeros(n, dtype=np.float32)
                if steps_to_zero > 0:
                    k = min(n, steps_to_zero)
                    ramp[:k] = np.linspace(
                        self._mute_gain,
                        max(0.0, self._mute_gain - step * k),
                        k,
                        endpoint=False,
                        dtype=np.float32,
                    )
        else:
            steps_to_one = int(math.ceil((1.0 - self._mute_gain) / step))
            if steps_to_one <= n:
                ramp = np.ones(n, dtype=np.float32)
                if steps_to_one > 0:
                    ramp[:steps_to_one] = np.linspace(
                        self._mute_gain, 1.0, steps_to_one, endpoint=False, dtype=np.float32
                    )
                end_gain = 1.0
            else:
                end_gain = min(1.0, self._mute_gain + step * n)
                ramp = np.linspace(self._mute_gain, end_gain, n, endpoint=False, dtype=np.float32)

        self._mute_gain = end_gain
        return (block * ramp).astype(np.float32, copy=False)

    def _apply_voice_cleanup(self, x: np.ndarray) -> np.ndarray:
        x = np.nan_to_num(x, nan=0.0, posinf=1.0, neginf=-1.0).astype(np.float32, copy=False)
        # 1. Stateful 80 Hz high-pass filter
        y, self._hpf_zi = sosfilt(self._hpf_sos, x, zi=self._hpf_zi)
        if not np.all(np.isfinite(y)):
            self._hpf_zi = sosfilt_zi(self._hpf_sos) * 0.0
            self._comp_env = 0.0
            return np.zeros_like(x, dtype=np.float32)
        y = y.astype(np.float32, copy=False)

        # 2. Gentle 3:1 soft-knee RMS compressor (-20 dBFS, +2.5 dB makeup)
        n = y.shape[0]
        block_rms = float(np.sqrt(np.mean(np.square(y, dtype=np.float64)) + 1e-12))
        block_ms = (n / self.sample_rate) * 1000.0
        coeff = math.exp(-block_ms / 5.0) if block_rms > self._comp_env else math.exp(-block_ms / 80.0)
        self._comp_env = coeff * self._comp_env + (1.0 - coeff) * block_rms

        env_db = 20.0 * math.log10(max(self._comp_env, 1e-6))
        threshold_db = -20.0
        ratio = 3.0
        makeup_lin = 10.0 ** (2.5 / 20.0)

        if env_db > threshold_db:
            over_db = env_db - threshold_db
            compressed_db = threshold_db + over_db / ratio
            gain_db = compressed_db - env_db
            gain_lin = 10.0 ** (gain_db / 20.0)
        else:
            gain_lin = 1.0

        return (y * (gain_lin * makeup_lin)).astype(np.float32, copy=False)

    def _apply_noise_gate(self, x: np.ndarray, threshold_db: float) -> np.ndarray:
        x = np.nan_to_num(x, nan=0.0, posinf=1.0, neginf=-1.0).astype(np.float32, copy=False)
        level_db = compute_dbfs(x)
        target_gain = 1.0 if level_db >= threshold_db else 0.0
        block_ms = (x.shape[0] / self.sample_rate) * 1000.0
        tau_ms = 5.0 if target_gain > self._gate_gain else 60.0
        alpha = 1.0 - math.exp(-block_ms / tau_ms)
        prev = self._gate_gain
        self._gate_gain = prev + alpha * (target_gain - prev)
        if abs(self._gate_gain - prev) < 1e-4:
            if self._gate_gain >= 0.999:
                return x
            return (x * self._gate_gain).astype(np.float32, copy=False)
        ramp = np.linspace(prev, self._gate_gain, x.shape[0], dtype=np.float32)
        return (x * ramp).astype(np.float32, copy=False)

    def _stft_pitch_formant(
        self, x: np.ndarray, pitch_semitones: float, formant_shift: float
    ) -> np.ndarray:
        hop = x.shape[0]
        if hop > self.n_fft:
            return x

        # Shift input FIFO left and append incoming hop
        self._in_fifo[:-hop] = self._in_fifo[hop:]
        self._in_fifo[-hop:] = x

        frame = self._in_fifo * self.window
        spec = np.fft.rfft(frame)
        mag = np.abs(spec).astype(np.float32)
        phase = np.angle(spec).astype(np.float32)

        # Phase vocoder instantaneous frequency advance
        delta_phase = phase - self._prev_phase
        self._prev_phase = phase
        expected = self._bin_freqs * hop
        delta_phase -= expected
        delta_phase -= 2.0 * np.pi * np.round(delta_phase / (2.0 * np.pi))
        true_freq = expected + delta_phase

        # Cepstral spectral envelope estimation (for independent formant warp)
        log_mag = np.log(mag + 1e-6)
        cep = np.fft.irfft(log_mag, n=self.n_fft)
        lifter_bins = max(8, self.sample_rate // 1600)  # ~30 bins @ 48 kHz
        cep[lifter_bins : self.n_fft - lifter_bins + 1] = 0.0
        env = np.exp(np.real(np.fft.rfft(cep, n=self.n_fft))[: self.n_bins]).astype(np.float32)
        fine_mag = mag / (env + 1e-6)

        pitch_ratio = 2.0 ** (pitch_semitones / 12.0)
        formant_ratio = 2.0 ** formant_shift

        # Warp fine harmonic structure by pitch_ratio
        if abs(pitch_semitones) >= 0.05:
            src_idx = self._bin_indices / pitch_ratio
            shifted_fine = np.interp(src_idx, self._bin_indices, fine_mag, left=0.0, right=0.0).astype(
                np.float32
            )
            shifted_freq = np.interp(src_idx, self._bin_indices, true_freq, left=0.0, right=0.0).astype(
                np.float32
            ) * pitch_ratio
        else:
            shifted_fine = fine_mag
            shifted_freq = true_freq

        # Warp spectral envelope by formant_ratio
        if abs(formant_shift) >= 0.01:
            env_idx = self._bin_indices / formant_ratio
            shifted_env = np.interp(env_idx, self._bin_indices, env, left=env[0], right=0.0).astype(
                np.float32
            )
        else:
            shifted_env = env

        out_mag = shifted_fine * shifted_env
        # Wrap phase accumulator in float64 to [-pi, pi] to prevent float32 precision collapse (BUG-21)
        self._sum_phase = (
            self._sum_phase + shifted_freq.astype(np.float64) + np.pi
        ) % (2.0 * np.pi) - np.pi
        out_spec = out_mag * np.exp(1j * self._sum_phase)
        out_frame = np.fft.irfft(out_spec, n=self.n_fft).astype(np.float32) * self.window

        # Overlap-add into output buffer
        self._out_ola[: self.n_fft] += out_frame
        self._win_norm[: self.n_fft] += self.window * self.window

        raw_out = self._out_ola[:hop].copy()
        raw_norm = self._win_norm[:hop].copy()

        # Shift OLA buffers left
        self._out_ola[:-hop] = self._out_ola[hop:]
        self._out_ola[-hop:] = 0.0
        self._win_norm[:-hop] = self._win_norm[hop:]
        self._win_norm[-hop:] = 0.0

        norm = np.where(raw_norm > 1e-4, raw_norm, 1.0)
        return (raw_out / norm).astype(np.float32, copy=False)

    def _apply_character_effect(self, x: np.ndarray, effect_type: str, mix: float) -> np.ndarray:
        if effect_type == "none" or mix <= 0.001:
            return x
        n = x.shape[0]

        if effect_type == "ring_mod":
            # Metallic 85 Hz carrier (sine + sawtooth blend)
            freq = 85.0
            phase_inc = 2.0 * math.pi * freq / self.sample_rate
            phases = self._ring_phase + phase_inc * np.arange(n, dtype=np.float32)
            self._ring_phase = float((self._ring_phase + phase_inc * n) % (2.0 * math.pi))
            saw = 2.0 * ((phases / (2.0 * math.pi)) % 1.0) - 1.0
            carrier = (0.7 * np.sin(phases) + 0.3 * saw).astype(np.float32)
            wet = x * carrier
            return (x * (1.0 - mix) + wet * mix).astype(np.float32, copy=False)

        if effect_type == "sub_octave":
            # Zero-crossing divider sub-octave layer low-passed at 180 Hz
            sub = np.empty(n, dtype=np.float32)
            prev = self._sub_prev_sample
            flip = self._sub_flip
            for i in range(n):
                s = float(x[i])
                if prev <= 0.0 < s:
                    flip = -flip
                sub[i] = abs(s) * flip * 1.4
                prev = s
            self._sub_prev_sample = prev
            self._sub_flip = flip
            wet, self._sub_lp_zi = sosfilt(self._sub_lp_sos, sub, zi=self._sub_lp_zi)
            return (x * (1.0 - mix * 0.35) + wet.astype(np.float32) * mix).astype(
                np.float32, copy=False
            )

        if effect_type == "warm_eq":
            wet, self._warm_zi = sosfilt(self._warm_sos, x, zi=self._warm_zi)
            return (x * (1.0 - mix) + wet.astype(np.float32) * mix).astype(np.float32, copy=False)

        return x

    @staticmethod
    def apply_limiter(x: np.ndarray) -> np.ndarray:
        """tanh soft limiter clamping peaks at -0.5 dBFS (~0.944)."""
        clean = np.nan_to_num(x, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32, copy=False)
        return (LIMITER_CEIL * np.tanh(clean / LIMITER_CEIL)).astype(np.float32, copy=False)

    def process_block(self, block: np.ndarray, config: AudioConfig) -> np.ndarray:
        """Run the full DSP chain (excluding Soft Mute ramp, applied separately in pipeline)."""
        x = np.asarray(block, dtype=np.float32).reshape(-1)
        if x.size == 0:
            return x
        if not np.all(np.isfinite(x)):
            x = np.nan_to_num(x, nan=0.0, posinf=1.0, neginf=-1.0).astype(np.float32, copy=False)

        if x.shape[0] != self.block_size and x.shape[0] in (256, 512, 1024):
            self.reconfigure(x.shape[0])

        is_bypass_fast = (
            config.preset == "bypass"
            and not config.voice_cleanup
            and config.effect_type == "none"
            and abs(config.pitch_semitones) < 0.05
            and abs(config.formant_shift) < 0.01
        )

        if config.voice_cleanup:
            x = self._apply_voice_cleanup(x)

        x = self._apply_noise_gate(x, config.noise_gate_db)

        if not is_bypass_fast:
            if abs(config.pitch_semitones) >= 0.05 or abs(config.formant_shift) >= 0.01:
                x = self._stft_pitch_formant(x, config.pitch_semitones, config.formant_shift)
            x = self._apply_character_effect(x, config.effect_type, config.effect_mix)

        if not np.all(np.isfinite(x)):
            self.reset_states()
            return np.zeros(x.shape[0], dtype=np.float32)

        return self.apply_limiter(x)
