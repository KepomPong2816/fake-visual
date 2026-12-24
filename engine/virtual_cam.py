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
        self._lifecycle_lock = threading.Lock()
        self._frame_event = threading.Event()
        self._current_stop_event: threading.Event | None = None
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
        with self._lifecycle_lock:
            if not config.enabled:
                self._stop_locked()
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
                self._stop_locked()
                self._start_locked(config)

    def _start_locked(self, config: VirtualCamConfig) -> None:
        stop_event = threading.Event()
        self._current_stop_event = stop_event
        self._frame_event.clear()
        self._dropped_frames = 0
        self._fps = 0.0
        self._latest_frame = None
        self._thread = threading.Thread(
            target=self._run_loop,
            args=(config, stop_event),
            name="VirtualCamWorker",
            daemon=True,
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

    def _run_loop(self, config: VirtualCamConfig, stop_event: threading.Event) -> None:
        cam: Any = None
        try:
            import pyvirtualcam

            cam = pyvirtualcam.Camera(
                width=config.width,
                height=config.height,
                fps=config.fps,
                fmt=pyvirtualcam.PixelFormat.RGBA,
            )
            if stop_event.is_set():
                try:
                    cam.close()
                except Exception:
                    pass
                return
            self._cam = cam
            self._active = True
        except Exception as exc:
            if not stop_event.is_set():
                self._active = False
                if self._on_error:
                    self._on_error(
                        make_broadcast_error("vcam", "ENCODER_INIT_FAILED", f"Virtual cam failed: {exc}")
                    )
            return

        expected_bytes = config.width * config.height * 4
        sent_in_window = 0
        window_start = time.perf_counter()
        last_sent_at = window_start

        try:
            while not stop_event.is_set():
                if not self._frame_event.wait(timeout=0.1):
                    if time.perf_counter() - last_sent_at > 1.5:
                        self._fps = 0.0
                    continue
                self._frame_event.clear()
                with self._lock:
                    item = self._latest_frame
                    self._latest_frame = None
                if item is None:
                    continue
                w, h, raw = item
                if w != config.width or h != config.height or len(raw) != expected_bytes:
                    self._dropped_frames += 1
                    continue
                frame = np.frombuffer(raw, dtype=np.uint8).reshape((h, w, 4))
                if self._config.mirror:
                    frame = np.ascontiguousarray(frame[:, ::-1, :])
                cam.send(frame)
                sent_in_window += 1
                now = time.perf_counter()
                last_sent_at = now
                elapsed = now - window_start
                if elapsed >= 1.0:
                    self._fps = sent_in_window / elapsed
                    sent_in_window = 0
                    window_start = now
        except Exception as exc:
            if self._on_error and not stop_event.is_set():
                self._on_error(make_broadcast_error("vcam", "UNKNOWN", f"Virtual cam error: {exc}"))
        finally:
            if self._current_stop_event is stop_event:
                self._active = False
                self._fps = 0.0
                self._cam = None
            try:
                if cam is not None:
                    cam.close()
            except Exception:
                pass

    def _stop_locked(self) -> None:
        if self._current_stop_event is not None:
            self._current_stop_event.set()
            self._current_stop_event = None
        self._frame_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=1.5)
        self._thread = None
        self._active = False
        self._fps = 0.0
        with self._lock:
            self._latest_frame = None

    def stop(self) -> None:
        with self._lifecycle_lock:
            self._stop_locked()
