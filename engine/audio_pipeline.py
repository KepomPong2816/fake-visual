"""Paired PortAudio InputStream/OutputStream pipeline with ring buffers & SM-3 privacy stack."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable

import numpy as np

from engine.dsp_processor import DspProcessor, compute_dbfs
from engine.onnx_engine import OnnxVoiceEngine
from engine.protocol import AudioConfig, SAMPLE_RATE, make_device_disconnected


class AudioRingBuffer:
    """Pre-allocated fixed-capacity SPSC ring buffer (zero allocations on write/read)."""

    def __init__(self, capacity: int) -> None:
        self.capacity = int(capacity)
        self._buf = np.zeros(self.capacity, dtype=np.float32)
        self._write_idx = 0
        self._read_idx = 0
        self._count = 0

    def available_read(self) -> int:
        return self._count

    def available_write(self) -> int:
        return self.capacity - self._count

    def write(self, data: np.ndarray) -> int:
        n = data.shape[0]
        free = self.capacity - self._count
        to_write = n if n <= free else free
        if to_write == 0:
            return 0
        first = min(to_write, self.capacity - self._write_idx)
        self._buf[self._write_idx : self._write_idx + first] = data[:first]
        rem = to_write - first
        if rem > 0:
            self._buf[:rem] = data[first : first + rem]
        self._write_idx = (self._write_idx + to_write) % self.capacity
        self._count += to_write
        return to_write

    def read_into(self, dst: np.ndarray) -> int:
        n = dst.shape[0]
        avail = self._count
        to_read = n if n <= avail else avail
        if to_read > 0:
            first = min(to_read, self.capacity - self._read_idx)
            dst[:first] = self._buf[self._read_idx : self._read_idx + first]
            rem = to_read - first
            if rem > 0:
                dst[first:to_read] = self._buf[:rem]
            self._read_idx = (self._read_idx + to_read) % self.capacity
            self._count -= to_read
        if to_read < n:
            dst[to_read:] = 0.0
        return to_read

    def clear(self) -> None:
        self._write_idx = 0
        self._read_idx = 0
        self._count = 0


class AudioPipeline:
    """Paired InputStream + OutputStream audio engine with lazy monitor & fail-closed guards.

    Never opens a single full-duplex stream across differing Windows host APIs (ADR-18).
    """

    def __init__(
        self,
        *,
        sample_rate: int = SAMPLE_RATE,
        on_device_disconnected: Callable[[dict[str, Any]], None] | None = None,
        on_onnx_status: Callable[[dict[str, Any]], None] | None = None,
        on_onnx_error: Callable[[dict[str, Any]], None] | None = None,
        audio_tee: Callable[[np.ndarray], None] | None = None,
    ) -> None:
        self.sample_rate = sample_rate
        self.config = AudioConfig()
        # STRICT INVARIANT: monitor_enabled ALWAYS starts False
        self.config.monitor_enabled = False

        self.dsp = DspProcessor(sample_rate=sample_rate, block_size=self.config.block_size)
        self.onnx = OnnxVoiceEngine(pipeline_sample_rate=sample_rate)

        self._on_device_disconnected = on_device_disconnected
        self._on_onnx_status = on_onnx_status
        self._on_onnx_error = on_onnx_error
        self._audio_tee = audio_tee

        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._worker: threading.Thread | None = None

        self._in_stream: Any = None
        self._out_stream: Any = None
        self._monitor_stream: Any = None
        self._out_channels = 1
        self._monitor_channels = 1

        ring_cap = sample_rate // 2  # 500 ms bounded buffer
        self._in_rb = AudioRingBuffer(ring_cap)
        self._out_rb = AudioRingBuffer(ring_cap)
        self._mon_rb = AudioRingBuffer(ring_cap)
        self._scratch_in = np.zeros(1024, dtype=np.float32)
        self._scratch_out = np.zeros(1024, dtype=np.float32)
        self._scratch_mon = np.zeros(1024, dtype=np.float32)

        # Telemetry & state
        self.input_db: float = -120.0
        self.output_db: float = -120.0
        self.latency_ms: float = 0.0
        self.xruns: int = 0
        self.stream_lost: bool = False
        self._lost_role: str = ""
        self._lost_reason: str = ""
        self._lost_emitted: bool = False
        self._standby_mode: bool = True

    @property
    def standby_mode(self) -> bool:
        return self._standby_mode

    @property
    def backend(self) -> str:
        return "onnx" if self.config.preset == "onnx_custom" else "dsp"

    @property
    def onnx_fail_closed(self) -> bool:
        return self.onnx.fail_closed

    def set_audio_tee(self, cb: Callable[[np.ndarray], None] | None) -> None:
        self._audio_tee = cb

    def set_muted(self, muted: bool) -> None:
        self.dsp.set_muted(muted)

    @property
    def is_muted(self) -> bool:
        return self.dsp.is_muted

    def _safe_close_stream(self, stream: Any) -> None:
        if stream is None:
            return
        try:
            stream.stop()
        except Exception:
            pass
        try:
            stream.close()
        except Exception:
            pass

    def _input_callback(self, indata: np.ndarray, frames: int, _time: Any, status: Any) -> None:
        if status:
            if getattr(status, "input_overflow", False):
                self.xruns += 1
            else:
                self.stream_lost = True
                self._lost_role = "input"
                self._lost_reason = str(status)
                return
        mono = indata[:, 0]
        written = self._in_rb.write(mono)
        if written < frames:
            self.xruns += 1

    def _output_callback(self, outdata: np.ndarray, frames: int, _time: Any, status: Any) -> None:
        if status:
            if getattr(status, "output_underflow", False):
                self.xruns += 1
            else:
                outdata.fill(0.0)
                self.stream_lost = True
                self._lost_role = "output"
                self._lost_reason = str(status)
                return
        if self.stream_lost or self.onnx.fail_closed:
            outdata.fill(0.0)
            return
        buf = self._scratch_out[:frames]
        self._out_rb.read_into(buf)
        if outdata.shape[1] == 1:
            outdata[:, 0] = buf
        else:
            outdata[:] = buf[:, None]

    def _monitor_callback(self, outdata: np.ndarray, frames: int, _time: Any, status: Any) -> None:
        if status:
            if getattr(status, "output_underflow", False):
                self.xruns += 1
            else:
                outdata.fill(0.0)
                self.stream_lost = True
                self._lost_role = "monitor"
                self._lost_reason = str(status)
                return
        if self.stream_lost or self.onnx.fail_closed or not self.config.monitor_enabled:
            outdata.fill(0.0)
            return
        buf = self._scratch_mon[:frames]
        self._mon_rb.read_into(buf)
        if outdata.shape[1] == 1:
            outdata[:, 0] = buf
        else:
            outdata[:] = buf[:, None]

    def apply_config(self, config: AudioConfig) -> None:
        """Apply updated AudioConfig safely (re-opening streams only as needed)."""
        with self._lock:
            prev = self.config
            self.config = config
            self.dsp.reconfigure(config.block_size)

            # ONNX lifecycle
            if config.preset == "onnx_custom":
                if config.onnx_model_path and (
                    config.onnx_model_path != prev.onnx_model_path or self.onnx.session is None
                ):
                    status, err = self.onnx.load_model(config.onnx_model_path)
                    if self._on_onnx_status:
                        self._on_onnx_status(status)
                    if err and self._on_onnx_error:
                        self._on_onnx_error(err)
                elif not config.onnx_model_path:
                    # Selecting onnx_custom with no model -> fail-closed silent
                    self.onnx.fail_closed = True
            else:
                if self.onnx.session is not None or self.onnx.fail_closed:
                    self.onnx.unload()
                    if self._on_onnx_status:
                        self._on_onnx_status(self.onnx.get_status())

            need_stream_restart = (
                config.input_id != prev.input_id
                or config.output_id != prev.output_id
                or config.monitor_output_id != prev.monitor_output_id
                or config.monitor_enabled != prev.monitor_enabled
                or config.block_size != prev.block_size
                or self._worker is None
            )

        if need_stream_restart:
            self._restart_streams()

    def _restart_streams(self) -> None:
        self.stop_streams()
        self.stream_lost = False
        self._lost_emitted = False
        self._in_rb.clear()
        self._out_rb.clear()
        self._mon_rb.clear()

        cfg = self.config
        self._standby_mode = cfg.output_id is None

        try:
            import sounddevice as sd
        except Exception as exc:
            self._emit_disconnect("input", cfg.input_id, "Audio Subsystem", str(exc))
            return

        # Dedicated InputStream
        if cfg.input_id is not None:
            try:
                self._in_stream = sd.InputStream(
                    device=cfg.input_id,
                    channels=1,
                    samplerate=self.sample_rate,
                    blocksize=cfg.block_size,
                    dtype="float32",
                    callback=self._input_callback,
                )
                self._in_stream.start()
            except Exception as exc:
                self._safe_close_stream(self._in_stream)
                self._in_stream = None
                self._emit_disconnect("input", cfg.input_id, f"Device #{cfg.input_id}", str(exc))

        # Dedicated Virtual Mic OutputStream (skipped cleanly in Standby mode)
        if cfg.output_id is not None:
            try:
                dev = sd.query_devices(cfg.output_id)
                self._out_channels = min(2, max(1, int(dev.get("max_output_channels", 1))))
                self._out_stream = sd.OutputStream(
                    device=cfg.output_id,
                    channels=self._out_channels,
                    samplerate=self.sample_rate,
                    blocksize=cfg.block_size,
                    dtype="float32",
                    callback=self._output_callback,
                )
                self._out_stream.start()
            except Exception as exc:
                self._safe_close_stream(self._out_stream)
                self._out_stream = None
                self._standby_mode = True
                self._emit_disconnect("output", cfg.output_id, f"Device #{cfg.output_id}", str(exc))

        # Lazy Monitor OutputStream — strictly only when monitor_enabled is True
        if cfg.monitor_enabled:
            target_mon = cfg.monitor_output_id
            try:
                dev = sd.query_devices(target_mon) if target_mon is not None else sd.query_devices(kind="output")
                self._monitor_channels = min(2, max(1, int(dev.get("max_output_channels", 1))))
                self._monitor_stream = sd.OutputStream(
                    device=target_mon,
                    channels=self._monitor_channels,
                    samplerate=self.sample_rate,
                    blocksize=cfg.block_size,
                    dtype="float32",
                    callback=self._monitor_callback,
                )
                self._monitor_stream.start()
            except Exception as exc:
                self._safe_close_stream(self._monitor_stream)
                self._monitor_stream = None
                self._emit_disconnect("monitor", target_mon, f"Monitor #{target_mon}", str(exc))

        self._stop_event.clear()
        self._worker = threading.Thread(target=self._worker_loop, name="AudioDSPWorker", daemon=True)
        self._worker.start()

    def _emit_disconnect(self, role: str, device_id: int | None, name: str, reason: str) -> None:
        if self._on_device_disconnected:
            self._on_device_disconnected(make_device_disconnected(role, device_id, name, reason))

    def process_offline_block(self, raw_block: np.ndarray) -> np.ndarray:
        """Process one mono block applying the exact SM-3 privacy priority stack.

        Priority 1: ONNX Fail-Closed Mute -> ALWAYS 0.0
        Priority 2: Device Disconnected   -> ALWAYS 0.0
        Priority 3: Standby / No Output   -> handled by skipping vmic write (tee still active!)
        Priority 4: Soft Mute [M]         -> ~5 ms linear fade to 0.0 (inputDb stays live!)
        Priority 5: Active Audio          -> post-DSP / post-ONNX audio
        """
        raw = np.asarray(raw_block, dtype=np.float32).reshape(-1)
        t0 = time.perf_counter()

        # inputDb is ALWAYS computed from captured raw audio (VU + Hybrid lip-sync)
        self.input_db = compute_dbfs(raw)

        cfg = self.config
        if cfg.preset == "onnx_custom":
            if self.onnx.fail_closed:
                processed = np.zeros_like(raw, dtype=np.float32)
            else:
                if cfg.voice_cleanup:
                    cleaned = self.dsp._apply_voice_cleanup(raw)
                else:
                    cleaned = raw
                gated = self.dsp._apply_noise_gate(cleaned, cfg.noise_gate_db)
                out, err = self.onnx.process_block(gated, cfg.pitch_semitones)
                if err and self._on_onnx_error:
                    self._on_onnx_error(err)
                processed = self.dsp.apply_limiter(out)
        else:
            processed = self.dsp.process_block(raw, cfg)

        # SM-3 Priority Stack enforcement
        if self.onnx.fail_closed or self.stream_lost:
            final = np.zeros_like(raw, dtype=np.float32)
        else:
            final = self.dsp.apply_soft_mute(processed)

        self.output_db = compute_dbfs(final)
        self.latency_ms = (time.perf_counter() - t0) * 1000.0 + (
            (raw.shape[0] / self.sample_rate) * 1000.0
        )

        # Post-processed audio tee for FFmpeg Recording / RTMP Streaming
        if self._audio_tee is not None:
            self._audio_tee(final)

        return final

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            if self.stream_lost and not self._lost_emitted:
                self._lost_emitted = True
                role = self._lost_role or "input"
                dev_id = (
                    self.config.input_id
                    if role == "input"
                    else self.config.output_id
                    if role == "output"
                    else self.config.monitor_output_id
                )
                self._emit_disconnect(role, dev_id, f"Device #{dev_id}", self._lost_reason or "DEVICE_LOST")

            block_size = self.config.block_size
            if self._in_rb.available_read() < block_size:
                time.sleep(0.001)
                continue

            raw = self._scratch_in[:block_size]
            self._in_rb.read_into(raw)
            final = self.process_offline_block(raw.copy())

            if not self._standby_mode and self._out_stream is not None:
                self._out_rb.write(final)
            if self.config.monitor_enabled and self._monitor_stream is not None:
                self._mon_rb.write(final)

    def stop_streams(self) -> None:
        self._stop_event.set()
        if self._worker is not None and self._worker.is_alive():
            self._worker.join(timeout=1.5)
        self._worker = None
        self._safe_close_stream(self._in_stream)
        self._safe_close_stream(self._out_stream)
        self._safe_close_stream(self._monitor_stream)
        self._in_stream = None
        self._out_stream = None
        self._monitor_stream = None

    def stop(self) -> None:
        self.stop_streams()
        self.onnx.unload()
