"""Single-slot latest-frame Virtual Camera output using pyvirtualcam (ADR-13/27)."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable

import numpy as np

from engine.protocol import VirtualCamConfig, make_broadcast_error


class VirtualCamOutput:
    """Drop-old-frames virtual camera writer with independent horizontal mirroring."""

    def __init__(
        self,
        on_error: Callable[[dict[str, Any]], None] | None = None,
    ) -> None:
        self._on_error = on_error
        self._config = VirtualCamConfig(enabled=False)
        self._lock = threading.Lock()
        self._frame_event = threading.Event()
        self._stop_event = threading.Event()
        self._latest_frame: tuple[int, int, bytes] | None = None
        self._thread: threading.Thread | None = None
        self._cam: Any = None
        self._active = False
        self._fps = 0.0
        self._dropped_frames = 0

    @property
    def active(self) -> bool:
        return self._active

    @property
    def fps(self) -> float:
        return self._fps

    @property
    def dropped_frames(self) -> int:
        return self._dropped_frames

    def configure(self, config: VirtualCamConfig) -> None:
        if not config.enabled:
            self.stop()
            self._config = config
            return
        need_restart = (
            not self._active
            or config.width != self._config.width
            or config.height != self._config.height
            or config.fps != self._config.fps
        )
        self._config = config
        if need_restart:
            self.stop()
            self._start(config)

    def _start(self, config: VirtualCamConfig) -> None:
        self._stop_event.clear()
        self._frame_event.clear()
        self._dropped_frames = 0
        self._fps = 0.0
        self._latest_frame = None
        self._thread = threading.Thread(
            target=self._run_loop, args=(config,), name="VirtualCamWorker", daemon=True
        )
        self._thread.start()

    def submit_frame(self, width: int, height: int, rgba: bytes | bytearray | memoryview) -> None:
        if not self._active:
            return
        payload = bytes(rgba)
        with self._lock:
            if self._latest_frame is not None:
                self._dropped_frames += 1
            self._latest_frame = (width, height, payload)
        self._frame_event.set()

    def _run_loop(self, config: VirtualCamConfig) -> None:
        try:
            import pyvirtualcam

            cam = pyvirtualcam.Camera(
                width=config.width,
                height=config.height,
                fps=config.fps,
                fmt=pyvirtualcam.PixelFormat.RGBA,
            )
            self._cam = cam
            self._active = True
        except Exception as exc:
            self._active = False
            if self._on_error:
                self._on_error(
                    make_broadcast_error("vcam", "ENCODER_INIT_FAILED", f"Virtual cam failed: {exc}")
                )
            return

        sent_in_window = 0
        window_start = time.perf_counter()

        try:
            while not self._stop_event.is_set():
                if not self._frame_event.wait(timeout=0.1):
                    continue
                self._frame_event.clear()
                with self._lock:
                    item = self._latest_frame
                    self._latest_frame = None
                if item is None:
                    continue
                w, h, raw = item
                if w != config.width or h != config.height:
                    continue
                frame = np.frombuffer(raw, dtype=np.uint8).reshape((h, w, 4))
                if self._config.mirror:
                    frame = np.ascontiguousarray(frame[:, ::-1, :])
                self._cam.send(frame)
                sent_in_window += 1
                now = time.perf_counter()
                elapsed = now - window_start
                if elapsed >= 1.0:
                    self._fps = sent_in_window / elapsed
                    sent_in_window = 0
                    window_start = now
        except Exception as exc:
            if self._on_error:
                self._on_error(make_broadcast_error("vcam", "UNKNOWN", f"Virtual cam error: {exc}"))
        finally:
            self._active = False
            self._fps = 0.0
            try:
                if self._cam is not None:
                    self._cam.close()
            except Exception:
                pass
            self._cam = None

    def stop(self) -> None:
        self._stop_event.set()
        self._frame_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=1.5)
        self._thread = None
        self._active = False
        self._fps = 0.0
        with self._lock:
            self._latest_frame = None
