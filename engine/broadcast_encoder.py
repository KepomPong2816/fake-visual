"""FFmpeg broadcast recording (Video+Audio, Audio-Only) and RTMP/RTMPS streaming encoder (ADR-35).

Privacy Guarantee:
  - Audio piped into FFmpeg MUST originate strictly from the post-processed,
    post-Soft-Mute, post-ONNX-Fail-Closed audio tee inside AudioPipeline.
  - RTMP Stream Keys are ALWAYS redacted from stderr/error logs via `redact_secrets()`.
"""

from __future__ import annotations

import ctypes
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Iterable

import numpy as np

from engine.protocol import (
    RecordConfig,
    SAMPLE_RATE,
    StreamConfig,
    make_broadcast_error,
)

ENCODER_PRIORITY = ("h264_nvenc", "h264_amf", "h264_qsv", "libx264")
ENCODER_ALIAS = {
    "nvenc": "h264_nvenc",
    "amf": "h264_amf",
    "qsv": "h264_qsv",
    "libx264": "libx264",
}

_ENCODER_CACHE: dict[str, list[str]] = {}
_CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
_RTMP_USERINFO_RE = re.compile(r"(rtmps?://)([^:\s/@]+:[^@\s/]+@)", re.IGNORECASE)
_RTMP_TOKEN_RE = re.compile(r"(rtmps?://[^\s/]+/[^\s/]+/)([^\s\"'?]+)", re.IGNORECASE)
_QUERY_SECRET_RE = re.compile(
    r"([?&](?:key|token|auth|stream_key|sig|secret)=)([^&\s\"']+)", re.IGNORECASE
)


def find_ffmpeg_binary() -> str | None:
    """Resolve bundled resources/bin/ffmpeg.exe first, then PATH fallback in dev."""
    candidates: list[Path] = []
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir.parent / "bin" / "ffmpeg.exe")
        candidates.append(exe_dir / "ffmpeg.exe")
    repo_root = Path(__file__).resolve().parent.parent
    candidates.append(repo_root / "resources" / "bin" / "ffmpeg.exe")

    for path in candidates:
        if path.is_file():
            return str(path)

    return shutil.which("ffmpeg")


def redact_secrets(text: str, secrets: Iterable[str] = ()) -> str:
    """Strip any active RTMP stream keys, userinfo credentials, and URL tokens from logs/errors."""
    out = text
    for sec in secrets:
        if sec and len(sec) >= 6:
            out = out.replace(sec, "***REDACTED***")
    out = _RTMP_USERINFO_RE.sub(r"\1***REDACTED***@", out)
    out = _RTMP_TOKEN_RE.sub(r"\1***REDACTED***", out)
    out = _QUERY_SECRET_RE.sub(r"\1***REDACTED***", out)
    return out


def _test_hardware_encoder(ffmpeg_path: str, encoder: str) -> bool:
    """Run a fast 1-frame null init probe to verify a hardware encoder actually works on this GPU."""
    try:
        proc = subprocess.run(
            [
                ffmpeg_path,
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=256x256:r=30:d=0.1",
                "-frames:v",
                "1",
                "-pix_fmt",
                "yuv420p",
                "-c:v",
                encoder,
                "-f",
                "null",
                "-",
            ],
            capture_output=True,
            timeout=5,
            creationflags=_CREATE_NO_WINDOW,
        )
        return proc.returncode == 0
    except Exception:
        return False


def probe_video_encoders(ffmpeg_path: str | None) -> list[str]:
    """Probe available H.264 encoders in hardware-first priority order with real 1-frame HW checks."""
    if not ffmpeg_path:
        return []
    cached = _ENCODER_CACHE.get(ffmpeg_path)
    if cached is not None:
        return list(cached)

    try:
        proc = subprocess.run(
            [ffmpeg_path, "-hide_banner", "-encoders"],
            capture_output=True,
            text=True,
            timeout=8,
            creationflags=_CREATE_NO_WINDOW,
        )
        stdout = proc.stdout or ""
    except Exception:
        return []

    candidates = [enc for enc in ENCODER_PRIORITY if enc in stdout]
    verified: list[str] = []
    for enc in candidates:
        if enc == "libx264":
            verified.append(enc)
        elif _test_hardware_encoder(ffmpeg_path, enc):
            verified.append(enc)
    if "libx264" not in verified:
        verified.append("libx264")
    _ENCODER_CACHE[ffmpeg_path] = verified
    return list(verified)


def resolve_encoder(requested: str, available: list[str]) -> str:
    """Map UI encoder selection to concrete FFmpeg encoder name."""
    req = requested.lower()
    if req == "auto":
        for enc in ENCODER_PRIORITY:
            if enc in available:
                return enc
        return available[0] if available else "libx264"
    mapped = ENCODER_ALIAS.get(req, req)
    if mapped in available:
        return mapped
    return "libx264"


def _video_codec_args(encoder: str, bitrate_kbps: int, fps: int, is_stream: bool) -> list[str]:
    args = ["-c:v", encoder, "-b:v", f"{bitrate_kbps}k", "-pix_fmt", "yuv420p"]
    if encoder == "libx264":
        args += ["-preset", "veryfast", "-tune", "zerolatency"]
    elif encoder == "h264_nvenc":
        args += ["-preset", "p4", "-tune", "ll"]
    if is_stream:
        args += [
            "-g",
            str(fps * 2),
            "-maxrate",
            f"{bitrate_kbps}k",
            "-bufsize",
            f"{bitrate_kbps * 2}k",
        ]
    return args


def build_record_command(
    ffmpeg_path: str,
    cfg: RecordConfig,
    output_path: str,
    encoder: str,
    audio_input: str,
    video_input: str | None = None,
) -> list[str]:
    """Construct pure FFmpeg CLI argv for Video+Audio (.mkv/.mp4) or Audio-Only (.wav/.m4a)."""
    cmd = [ffmpeg_path, "-y", "-hide_banner", "-loglevel", "warning"]

    if cfg.mode == "audio_only":
        cmd += [
            "-f",
            "f32le",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "1",
            "-i",
            audio_input,
        ]
        if cfg.format == "wav":
            cmd += ["-c:a", "pcm_s24le", output_path]
        else:
            cmd += ["-c:a", "aac", "-b:a", f"{cfg.audio_bitrate_kbps}k", output_path]
        return cmd

    if not video_input:
        raise ValueError("video_input is required for video_audio recording")

    cmd += [
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        f"{cfg.width}x{cfg.height}",
        "-r",
        str(cfg.fps),
        "-i",
        video_input,
        "-f",
        "f32le",
        "-ar",
        str(SAMPLE_RATE),
        "-ac",
        "1",
        "-i",
        audio_input,
    ]
    cmd += _video_codec_args(encoder, cfg.video_bitrate_kbps, cfg.fps, is_stream=False)
    cmd += ["-c:a", "aac", "-b:a", f"{cfg.audio_bitrate_kbps}k", output_path]
    return cmd


def build_stream_command(
    ffmpeg_path: str,
    cfg: StreamConfig,
    encoder: str,
    audio_input: str,
    video_input: str,
) -> list[str]:
    """Construct pure FFmpeg CLI argv for RTMP/RTMPS live streaming."""
    base = cfg.rtmp_url.rstrip("/")
    target = f"{base}/{cfg.stream_key}" if cfg.stream_key else base
    cmd = [
        ffmpeg_path,
        "-hide_banner",
        "-loglevel",
        "warning",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        f"{cfg.width}x{cfg.height}",
        "-r",
        str(cfg.fps),
        "-i",
        video_input,
        "-f",
        "f32le",
        "-ar",
        str(SAMPLE_RATE),
        "-ac",
        "1",
        "-i",
        audio_input,
    ]
    cmd += _video_codec_args(encoder, cfg.video_bitrate_kbps, cfg.fps, is_stream=True)
    cmd += ["-c:a", "aac", "-b:a", f"{cfg.audio_bitrate_kbps}k", "-ar", "48000", "-f", "flv", target]
    return cmd


_INVALID_HANDLE_VALUES = (0, None, -1, ctypes.c_void_p(-1).value)
_KERNEL32: Any = None
if sys.platform == "win32":
    from ctypes import wintypes

    _KERNEL32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _KERNEL32.CreateNamedPipeW.restype = wintypes.HANDLE
    _KERNEL32.CreateNamedPipeW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.DWORD,
        ctypes.c_void_p,
    ]
    _KERNEL32.ConnectNamedPipe.restype = wintypes.BOOL
    _KERNEL32.ConnectNamedPipe.argtypes = [wintypes.HANDLE, ctypes.c_void_p]
    _KERNEL32.WriteFile.restype = wintypes.BOOL
    _KERNEL32.WriteFile.argtypes = [
        wintypes.HANDLE,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
        ctypes.c_void_p,
    ]
    _KERNEL32.CreateFileW.restype = wintypes.HANDLE
    _KERNEL32.CreateFileW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        ctypes.c_void_p,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.HANDLE,
    ]
    _KERNEL32.DisconnectNamedPipe.restype = wintypes.BOOL
    _KERNEL32.DisconnectNamedPipe.argtypes = [wintypes.HANDLE]
    _KERNEL32.CloseHandle.restype = wintypes.BOOL
    _KERNEL32.CloseHandle.argtypes = [wintypes.HANDLE]


class _WinNamedPipe:
    """64-bit safe Win32 outbound named-pipe helper for feeding audio into FFmpeg."""

    def __init__(self, prefix: str) -> None:
        self.path = rf"\\.\pipe\{prefix}-{uuid.uuid4().hex}"
        self._handle: int | None = None
        self._connected = False
        self._closing = False
        self._write_lock = threading.Lock()
        if sys.platform == "win32" and _KERNEL32 is not None:
            PIPE_ACCESS_OUTBOUND = 0x00000002
            PIPE_TYPE_BYTE = 0x00000000
            PIPE_WAIT = 0x00000000
            h = _KERNEL32.CreateNamedPipeW(
                self.path,
                PIPE_ACCESS_OUTBOUND,
                PIPE_TYPE_BYTE | PIPE_WAIT,
                1,
                262144,
                262144,
                0,
                None,
            )
            if h in _INVALID_HANDLE_VALUES:
                raise OSError(f"CreateNamedPipeW failed (err={ctypes.get_last_error()})")
            self._handle = int(h)

    def wait_for_client(self) -> bool:
        if sys.platform != "win32" or _KERNEL32 is None or self._handle is None or self._closing:
            return False
        ok = _KERNEL32.ConnectNamedPipe(self._handle, None)
        err = ctypes.get_last_error()
        if self._closing:
            return False
        # ERROR_PIPE_CONNECTED (535) means client connected before ConnectNamedPipe
        self._connected = bool(ok) or err == 535
        return self._connected

    def write(self, data: bytes) -> bool:
        if sys.platform != "win32" or _KERNEL32 is None:
            return False
        with self._write_lock:
            if self._handle is None or not self._connected or self._closing:
                return False
            written = ctypes.wintypes.DWORD(0)
            ok = _KERNEL32.WriteFile(
                self._handle, data, len(data), ctypes.byref(written), None
            )
            return bool(ok)

    def close(self) -> None:
        if sys.platform != "win32" or _KERNEL32 is None:
            return
        self._closing = True
        need_unblock = self._handle is not None and not self._connected
        if need_unblock:
            # Unblock a pending synchronous ConnectNamedPipe call with a dummy read-open
            try:
                GENERIC_READ = 0x80000000
                OPEN_EXISTING = 3
                dummy = _KERNEL32.CreateFileW(
                    self.path, GENERIC_READ, 0, None, OPEN_EXISTING, 0, None
                )
                if dummy not in _INVALID_HANDLE_VALUES:
                    _KERNEL32.CloseHandle(dummy)
            except Exception:
                pass
        with self._write_lock:
            h = self._handle
            self._handle = None
            self._connected = False
        if h is not None:
            try:
                _KERNEL32.DisconnectNamedPipe(h)
            except Exception:
                pass
            try:
                _KERNEL32.CloseHandle(h)
            except Exception:
                pass


class _FfmpegSession:
    """Active FFmpeg subprocess (recording or RTMP stream) consuming post-processed audio + video.

    Uses bounded queues and dedicated writer threads so neither the asyncio event loop
    nor AudioDSPWorker ever blocks on FFmpeg pipe backpressure.
    """

    def __init__(
        self,
        *,
        scope: str,
        cmd: list[str],
        audio_only: bool,
        audio_pipe: _WinNamedPipe | None,
        secret: str,
        output_file: str | None,
        on_error: Callable[[dict[str, Any]], None] | None,
        width: int = 0,
        height: int = 0,
    ) -> None:
        self.scope = scope
        self.audio_only = audio_only
        self.audio_pipe = audio_pipe
        self.secret = secret
        self.output_file = output_file
        self.on_error = on_error
        self.width = int(width)
        self.height = int(height)
        self.expected_frame_bytes = self.width * self.height * 4 if (not audio_only and self.width > 0 and self.height > 0) else 0
        self.started_at = time.monotonic()
        self.last_audio_at = time.monotonic()
        self.dropped_frames = 0
        self.proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            creationflags=_CREATE_NO_WINDOW,
        )
        self._stop_event = threading.Event()
        self._audio_queue: queue.Queue[bytes | None] = queue.Queue(maxsize=32)
        self._video_queue: queue.Queue[bytes | None] = queue.Queue(maxsize=2)
        self._stderr_thread = threading.Thread(
            target=self._drain_stderr, name=f"FFmpegStderr-{scope}", daemon=True
        )
        self._stderr_thread.start()
        if self.audio_pipe is not None:
            self._pipe_thread: threading.Thread | None = threading.Thread(
                target=self._pipe_connect_and_keepalive,
                name=f"FFmpegAudioPipe-{scope}",
                daemon=True,
            )
            self._pipe_thread.start()
        elif self.audio_only:
            self._pipe_thread = threading.Thread(
                target=self._audio_stdin_loop,
                name=f"FFmpegAudioStdin-{scope}",
                daemon=True,
            )
            self._pipe_thread.start()
        else:
            self._pipe_thread = None

        if not self.audio_only:
            self._video_thread: threading.Thread | None = threading.Thread(
                target=self._video_stdin_loop,
                name=f"FFmpegVideoPipe-{scope}",
                daemon=True,
            )
            self._video_thread.start()
        else:
            self._video_thread = None

    def _pipe_connect_and_keepalive(self) -> None:
        assert self.audio_pipe is not None
        if not self.audio_pipe.wait_for_client():
            return
        # Single writer thread owns all WriteFile calls (real audio + fail-safe silence keepalive).
        silence_chunk = np.zeros(SAMPLE_RATE // 30, dtype=np.float32).tobytes()
        while not self._stop_event.is_set() and self.alive:
            try:
                chunk = self._audio_queue.get(timeout=0.03)
            except queue.Empty:
                if time.monotonic() - self.last_audio_at > 0.1:
                    self.audio_pipe.write(silence_chunk)
                    self.last_audio_at = time.monotonic()
                continue
            if chunk is None:
                break
            self.last_audio_at = time.monotonic()
            self.audio_pipe.write(chunk)

    def _audio_stdin_loop(self) -> None:
        while not self._stop_event.is_set() and self.alive:
            try:
                chunk = self._audio_queue.get(timeout=0.05)
            except queue.Empty:
                continue
            if chunk is None:
                break
            if self.proc.stdin is None:
                break
            try:
                self.proc.stdin.write(chunk)
            except Exception:
                break

    def _video_stdin_loop(self) -> None:
        while not self._stop_event.is_set() and self.alive:
            try:
                frame = self._video_queue.get(timeout=0.05)
            except queue.Empty:
                continue
            if frame is None:
                break
            if self.proc.stdin is None:
                break
            try:
                self.proc.stdin.write(frame)
            except Exception:
                self.dropped_frames += 1
                break

    @property
    def alive(self) -> bool:
        return self.proc.poll() is None

    def _drain_stderr(self) -> None:
        if self.proc.stderr is None:
            return
        try:
            for raw_line in self.proc.stderr:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                safe = redact_secrets(line, (self.secret,))
                if "no space left" in safe.lower():
                    if self.on_error:
                        self.on_error(make_broadcast_error(self.scope, "DISK_FULL", safe))
                elif self.scope == "stream" and ("connection" in safe.lower() or "rtmp" in safe.lower()):
                    if self.on_error:
                        self.on_error(make_broadcast_error(self.scope, "RTMP_CONNECT_FAILED", safe))
        except Exception:
            pass

    def write_audio(self, block: np.ndarray) -> None:
        if not self.alive or self._stop_event.is_set():
            return
        data = np.asarray(block, dtype=np.float32).tobytes()
        try:
            self._audio_queue.put_nowait(data)
        except queue.Full:
            # Drop oldest audio packet to prevent stalling AudioDSPWorker
            try:
                self._audio_queue.get_nowait()
            except queue.Empty:
                pass
            try:
                self._audio_queue.put_nowait(data)
            except queue.Full:
                pass

    def write_video(self, width: int, height: int, rgba: bytes) -> None:
        if self.audio_only or not self.alive or self._stop_event.is_set():
            return
        if (
            width != self.width
            or height != self.height
            or len(rgba) != self.expected_frame_bytes
        ):
            self.dropped_frames += 1
            return
        try:
            self._video_queue.put_nowait(rgba)
        except queue.Full:
            # Strict non-blocking drop under FFmpeg backpressure so asyncio loop never stalls
            self.dropped_frames += 1

    def stop(self, timeout_sec: float = 3.0) -> None:
        self._stop_event.set()
        for q in (self._audio_queue, self._video_queue):
            try:
                q.put_nowait(None)
            except queue.Full:
                try:
                    q.get_nowait()
                except queue.Empty:
                    pass
                try:
                    q.put_nowait(None)
                except queue.Full:
                    pass
        if self._video_thread is not None and self._video_thread.is_alive():
            self._video_thread.join(timeout=1.0)
        if self.audio_pipe is not None:
            self.audio_pipe.close()
        if self._pipe_thread is not None and self._pipe_thread.is_alive():
            self._pipe_thread.join(timeout=1.0)
        try:
            if self.proc.stdin is not None:
                self.proc.stdin.flush()
                self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=timeout_sec)
        except subprocess.TimeoutExpired:
            try:
                self.proc.terminate()
                self.proc.wait(timeout=1.0)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass


class BroadcastEncoder:
    """Coordinates FFmpeg local recordings and RTMP live streams."""

    def __init__(
        self,
        *,
        on_error: Callable[[dict[str, Any]], None] | None = None,
    ) -> None:
        self._on_error = on_error
        self.ffmpeg_path: str | None = find_ffmpeg_binary()
        self._lock = threading.Lock()
        self.encoders: list[str] = ["libx264"] if self.ffmpeg_path else []
        self._probe_thread: threading.Thread | None = None
        if self.ffmpeg_path:
            self._probe_thread = threading.Thread(
                target=self._run_encoder_probe,
                args=(self.ffmpeg_path,),
                name="FfmpegEncoderProbe",
                daemon=True,
            )
            self._probe_thread.start()
        self._rec_session: _FfmpegSession | None = None
        self._stream_session: _FfmpegSession | None = None
        self._last_stream_key: str = ""
        self._stream_bitrate_kbps: float = 0.0

    def _run_encoder_probe(self, ffmpeg_path: str) -> None:
        try:
            probed = probe_video_encoders(ffmpeg_path)
            if probed:
                with self._lock:
                    self.encoders = probed
        except Exception:
            pass

    def _ensure_encoders_probed(self, timeout: float = 3.0) -> list[str]:
        t = self._probe_thread
        if t is not None and t.is_alive():
            t.join(timeout=timeout)
        with self._lock:
            return list(self.encoders)

    @property
    def ffmpeg_available(self) -> bool:
        return self.ffmpeg_path is not None

    @property
    def recording(self) -> bool:
        return self._rec_session is not None and self._rec_session.alive

    @property
    def recording_file(self) -> str | None:
        return self._rec_session.output_file if self._rec_session and self._rec_session.alive else None

    @property
    def recording_duration_sec(self) -> float:
        if not self._rec_session or not self._rec_session.alive:
            return 0.0
        return max(0.0, time.monotonic() - self._rec_session.started_at)

    @property
    def streaming(self) -> bool:
        return self._stream_session is not None and self._stream_session.alive

    @property
    def stream_bitrate_kbps(self) -> float:
        return self._stream_bitrate_kbps if self.streaming else 0.0

    @property
    def stream_dropped_frames(self) -> int:
        return self._stream_session.dropped_frames if self._stream_session else 0

    def configure_recording(self, cfg: RecordConfig) -> None:
        if cfg.action == "stop":
            with self._lock:
                sess = self._rec_session
                self._rec_session = None
            if sess is not None:
                sess.stop()
            return

        if not self.ffmpeg_path:
            if self._on_error:
                self._on_error(make_broadcast_error("record", "FFMPEG_NOT_FOUND", "ffmpeg.exe not found"))
            return

        # Stop any prior recording before spawning a new FFmpeg session to prevent -y races
        with self._lock:
            old = self._rec_session
            self._rec_session = None
        if old is not None:
            old.stop()

        out_dir = Path(cfg.output_dir) if cfg.output_dir else Path.home() / "Videos" / "Fake Visual"
        try:
            out_dir.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            if self._on_error:
                self._on_error(
                    make_broadcast_error(
                        "record", "OUTPUT_DIR_ERROR", redact_secrets(str(exc))
                    )
                )
            return
        stamp = f"{datetime.now().strftime('%Y-%m-%d_%H-%M-%S_%f')[:-3]}-{uuid.uuid4().hex[:4]}"
        out_file = str(out_dir / f"fake-visual-{stamp}.{cfg.format}")
        encoder = resolve_encoder(cfg.encoder, self._ensure_encoders_probed())

        audio_only = cfg.mode == "audio_only"
        audio_pipe: _WinNamedPipe | None = None
        if audio_only:
            cmd = build_record_command(self.ffmpeg_path, cfg, out_file, encoder, "pipe:0", None)
        else:
            audio_pipe = _WinNamedPipe("fake-visual-rec-audio")
            cmd = build_record_command(self.ffmpeg_path, cfg, out_file, encoder, audio_pipe.path, "pipe:0")

        try:
            sess = _FfmpegSession(
                scope="record",
                cmd=cmd,
                audio_only=audio_only,
                audio_pipe=audio_pipe,
                secret="",
                output_file=out_file,
                on_error=self._on_error,
                width=cfg.width,
                height=cfg.height,
            )
            with self._lock:
                self._rec_session = sess
        except Exception as exc:
            if audio_pipe is not None:
                audio_pipe.close()
            if self._on_error:
                self._on_error(
                    make_broadcast_error("record", "ENCODER_INIT_FAILED", redact_secrets(str(exc)))
                )

    def configure_streaming(self, cfg: StreamConfig) -> None:
        if cfg.action == "stop":
            with self._lock:
                sess = self._stream_session
                self._stream_session = None
            if sess is not None:
                sess.stop()
            self._last_stream_key = ""
            self._stream_bitrate_kbps = 0.0
            return

        if not self.ffmpeg_path:
            if self._on_error:
                self._on_error(make_broadcast_error("stream", "FFMPEG_NOT_FOUND", "ffmpeg.exe not found"))
            return

        rtmp_lower = cfg.rtmp_url.strip().lower()
        if not rtmp_lower or not (rtmp_lower.startswith("rtmp://") or rtmp_lower.startswith("rtmps://")):
            if self._on_error:
                self._on_error(
                    make_broadcast_error(
                        "stream", "RTMP_CONNECT_FAILED", "RTMP URL must start with rtmp:// or rtmps://"
                    )
                )
            return

        # Stop any active stream before starting a new one
        with self._lock:
            old = self._stream_session
            self._stream_session = None
        if old is not None:
            old.stop()

        self._last_stream_key = cfg.stream_key
        encoder = resolve_encoder(cfg.encoder, self._ensure_encoders_probed())
        audio_pipe = _WinNamedPipe("fake-visual-stream-audio")
        cmd = build_stream_command(self.ffmpeg_path, cfg, encoder, audio_pipe.path, "pipe:0")

        try:
            sess = _FfmpegSession(
                scope="stream",
                cmd=cmd,
                audio_only=False,
                audio_pipe=audio_pipe,
                secret=cfg.stream_key,
                output_file=None,
                on_error=self._on_error,
                width=cfg.width,
                height=cfg.height,
            )
            with self._lock:
                self._stream_session = sess
            self._stream_bitrate_kbps = float(cfg.video_bitrate_kbps + cfg.audio_bitrate_kbps)
        except Exception as exc:
            audio_pipe.close()
            safe = redact_secrets(str(exc), (cfg.stream_key,))
            if self._on_error:
                self._on_error(make_broadcast_error("stream", "RTMP_CONNECT_FAILED", safe))

    def feed_audio(self, block: np.ndarray) -> None:
        """Feed strictly post-processed, post-Soft-Mute, post-Fail-Closed audio samples."""
        rec = self._rec_session
        stream = self._stream_session
        if rec is not None:
            rec.write_audio(block)
        if stream is not None:
            stream.write_audio(block)

    def feed_video(self, width: int, height: int, rgba: bytes | bytearray | memoryview) -> None:
        rec = self._rec_session
        stream = self._stream_session
        if (rec is None or rec.audio_only) and stream is None:
            return
        data = bytes(rgba)
        if rec is not None and not rec.audio_only:
            rec.write_video(width, height, data)
        if stream is not None:
            stream.write_video(width, height, data)

    def stop_all(self) -> None:
        with self._lock:
            rec = self._rec_session
            stream = self._stream_session
            self._rec_session = None
            self._stream_session = None
        if rec is not None:
            rec.stop()
        if stream is not None:
            stream.stop()
        self._last_stream_key = ""
        self._stream_bitrate_kbps = 0.0
