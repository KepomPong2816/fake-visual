"""Fake Visual Studio Python 3.11 sidecar entrypoint (--self-test, WS server, parent-PID watch)."""

from __future__ import annotations

import argparse
import asyncio
import ctypes
import json
import os
import platform
import signal
import sys
from pathlib import Path

# Support running both as `python engine/main.py` and `python -m engine.main`
_ROOT = str(Path(__file__).resolve().parent.parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from engine.audio_pipeline import AudioPipeline
from engine.broadcast_encoder import BroadcastEncoder, find_ffmpeg_binary, probe_video_encoders
from engine.ipc_server import SidecarServer
from engine.onnx_engine import get_preferred_providers
from engine.virtual_cam import VirtualCamOutput


def run_self_test() -> int:
    """Emit structured JSON health report matching docs/v0.0.1/05 §2.2 and exit 0."""
    providers = get_preferred_providers()

    sd_ok = False
    host_apis: list[str] = []
    try:
        import sounddevice as sd

        host_apis = [str(api.get("name", "")) for api in sd.query_hostapis()]
        sd_ok = True
    except Exception:
        sd_ok = False

    vcam_import_ok = False
    try:
        import pyvirtualcam  # noqa: F401

        vcam_import_ok = True
    except Exception:
        vcam_import_ok = False

    ffmpeg_path = find_ffmpeg_binary()
    encoders = probe_video_encoders(ffmpeg_path) if ffmpeg_path else []

    is_ok = bool(sd_ok and len(providers) > 0)
    report = {
        "ok": is_ok,
        "python": platform.python_version(),
        "providers": providers,
        "sounddevice": {
            "ok": sd_ok,
            "hostApis": host_apis,
        },
        "pyvirtualcam": {
            "importOk": vcam_import_ok,
        },
        "ffmpeg": {
            "available": ffmpeg_path is not None,
            "encoders": encoders,
        },
    }
    print(json.dumps(report), flush=True)
    return 0 if is_ok else 1


def _is_parent_alive(parent_pid: int) -> bool:
    if parent_pid <= 0:
        return True
    if sys.platform == "win32":
        from ctypes import wintypes

        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        SYNCHRONIZE = 0x00100000
        STILL_ACTIVE = 259
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.GetExitCodeProcess.restype = wintypes.BOOL
        kernel32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        kernel32.CloseHandle.restype = wintypes.BOOL
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        handle = kernel32.OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, False, int(parent_pid)
        )
        if not handle or handle in (-1, ctypes.c_void_p(-1).value):
            return False
        try:
            exit_code = wintypes.DWORD(0)
            ok = kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code))
            if not ok:
                return False
            return exit_code.value == STILL_ACTIVE
        finally:
            kernel32.CloseHandle(handle)
    else:
        try:
            os.kill(parent_pid, 0)
            return True
        except OSError:
            return False


async def _parent_pid_watchdog(parent_pid: int, shutdown_event: asyncio.Event) -> None:
    if parent_pid <= 0:
        return
    while not shutdown_event.is_set():
        await asyncio.sleep(1.0)
        if not _is_parent_alive(parent_pid):
            shutdown_event.set()
            return


async def _serve(args: argparse.Namespace) -> int:
    shutdown_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, shutdown_event.set)
        except (NotImplementedError, ValueError):
            try:
                signal.signal(sig, lambda _s, _f: loop.call_soon_threadsafe(shutdown_event.set))
            except Exception:
                pass

    server_ref: list[SidecarServer] = []

    def emit(ev: dict) -> None:
        if server_ref:
            server_ref[0].emit_event_threadsafe(ev)

    encoder = BroadcastEncoder(on_error=emit)
    vcam = VirtualCamOutput(on_error=emit)
    audio = AudioPipeline(
        on_device_disconnected=emit,
        on_onnx_status=emit,
        on_onnx_error=emit,
        audio_tee=encoder.feed_audio,
    )

    session_token = args.token or os.environ.pop("FAKE_VISUAL_SESSION_TOKEN", "")
    server = SidecarServer(
        port=args.port,
        token=session_token,
        audio_pipeline=audio,
        virtual_cam=vcam,
        broadcast_encoder=encoder,
        watchdog_timeout_sec=args.watchdog_sec,
        shutdown_event=shutdown_event,
    )
    server_ref.append(server)

    def on_ready(bound_port: int) -> None:
        ready_msg = {
            "event": "ready",
            "port": bound_port,
            "pid": os.getpid(),
            "providers": get_preferred_providers(),
            "ffmpegAvailable": encoder.ffmpeg_available,
            "encoders": encoder.encoders,
        }
        print(json.dumps(ready_msg), flush=True)

    parent_task = asyncio.create_task(_parent_pid_watchdog(args.parent_pid, shutdown_event))
    try:
        await server.run(on_ready=on_ready)
    finally:
        parent_task.cancel()
        try:
            await parent_task
        except BaseException:
            pass
        audio.stop()
        vcam.stop()
        encoder.stop_all()

    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fake Visual Studio Python 3.11 Sidecar")
    parser.add_argument("--port", type=int, default=0, help="Local TCP port on 127.0.0.1")
    parser.add_argument("--token", type=str, default="", help="Per-session authentication token")
    parser.add_argument("--parent-pid", type=int, default=0, help="Parent Electron PID watchdog")
    parser.add_argument(
        "--watchdog-sec",
        type=float,
        default=5.0,
        help="Ping heartbeat timeout in seconds (default: 5.0)",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run bundled binary/provider health check and exit",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.self_test:
        return run_self_test()
    if not args.token:
        print(json.dumps({"event": "error", "message": "Missing --token"}), flush=True)
        return 2
    return asyncio.run(_serve(args))


if __name__ == "__main__":
    raise SystemExit(main())
