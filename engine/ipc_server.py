"""Authenticated localhost WebSocket server & 5s heartbeat watchdog (ADR-01/02)."""

from __future__ import annotations

import asyncio
import hmac
import json
import time
from typing import Any

from engine.audio_pipeline import AudioPipeline
from engine.broadcast_encoder import BroadcastEncoder, redact_secrets
from engine.device_discovery import list_audio_devices, probe_drivers
from engine.onnx_engine import get_preferred_providers
from engine.protocol import (
    AudioConfig,
    RecordConfig,
    StreamConfig,
    VirtualCamConfig,
    make_telemetry,
    parse_fv01_frame,
)
from engine.virtual_cam import VirtualCamOutput

AUTH_TIMEOUT_SEC = 2.0
CLOSE_UNAUTHORIZED = 4001


def _load_ws_serve():
    """Import websockets serve compatible across v12–v15."""
    try:
        from websockets.asyncio.server import serve  # type: ignore[import-not-found]

        return serve
    except Exception:
        from websockets.server import serve  # type: ignore[no-redef]

        return serve


class SidecarServer:
    """Strictly 127.0.0.1 WebSocket IPC server with constant-time first-message auth."""

    def __init__(
        self,
        *,
        port: int,
        token: str,
        audio_pipeline: AudioPipeline,
        virtual_cam: VirtualCamOutput,
        broadcast_encoder: BroadcastEncoder,
        watchdog_timeout_sec: float = 5.0,
        shutdown_event: asyncio.Event | None = None,
    ) -> None:
        self.port = int(port)
        self._token = token
        self.audio = audio_pipeline
        self.vcam = virtual_cam
        self.encoder = broadcast_encoder
        self.watchdog_timeout_sec = float(watchdog_timeout_sec)
        self.shutdown_event = shutdown_event or asyncio.Event()

        self._loop: asyncio.AbstractEventLoop | None = None
        self._active_ws: Any = None
        self._last_ping_at: float = 0.0
        self._ever_authenticated: bool = False
        self._providers: list[str] = get_preferred_providers()
        self._server: Any = None
        self.bound_port: int = self.port

    def emit_event_threadsafe(self, payload: dict[str, Any]) -> None:
        """Schedule a JSON message push onto the asyncio loop from worker threads."""
        if self._loop is None or self._active_ws is None:
            return
        try:
            raw = json.dumps(payload)
            asyncio.run_coroutine_threadsafe(self._safe_send(self._active_ws, raw), self._loop)
        except Exception:
            pass

    async def _safe_send(self, ws: Any, text: str) -> None:
        try:
            await ws.send(text)
        except Exception:
            pass

    async def _handle_client(self, ws: Any) -> None:
        # Step 1: First-message authentication within 2.0s (never via URL query string)
        try:
            raw_auth = await asyncio.wait_for(ws.recv(), timeout=AUTH_TIMEOUT_SEC)
        except Exception:
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="Auth timeout")
            return

        if not isinstance(raw_auth, str):
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="Invalid auth frame")
            return

        try:
            auth_msg = json.loads(raw_auth)
        except Exception:
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="Malformed auth JSON")
            return

        if not isinstance(auth_msg, dict):
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="Invalid auth payload")
            return

        token_candidate = str(auth_msg.get("token", ""))
        if auth_msg.get("type") != "auth" or not hmac.compare_digest(token_candidate, self._token):
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="Unauthorized")
            return

        role = str(auth_msg.get("role", "renderer"))
        auth_ok_payload = json.dumps(
            {
                "type": "auth_ok",
                "providers": self._providers,
                "ffmpegAvailable": self.encoder.ffmpeg_available,
                "encoders": self.encoder.encoders,
            }
        )

        # Main-process control connection: dispatch privileged commands (e.g. DPAPI stream_config)
        # without displacing the Renderer telemetry stream or watchdog state.
        if role == "control":
            await self._safe_send(ws, auth_ok_payload)
            try:
                async for message in ws:
                    if isinstance(message, str):
                        ok, err_msg = await self._handle_json(ws, message, is_control=True)
                        ack: dict[str, Any] = {"type": "control_ack", "ok": ok}
                        if err_msg:
                            ack["error"] = err_msg
                        await self._safe_send(ws, json.dumps(ack))
            except Exception:
                pass
            return

        # Close any superseded primary renderer socket so old clients stop sending commands (BUG-25)
        old_ws = self._active_ws
        if old_ws is not None and old_ws is not ws:
            try:
                asyncio.create_task(old_ws.close(code=1000, reason="Replaced by new client"))
            except Exception:
                pass

        self._active_ws = ws
        self._ever_authenticated = True
        self._last_ping_at = time.monotonic()

        await self._safe_send(ws, auth_ok_payload)

        # Start 20 Hz telemetry loop
        telemetry_task = asyncio.create_task(self._telemetry_loop(ws))
        try:
            async for message in ws:
                if isinstance(message, (bytes, bytearray)):
                    self._handle_binary(message)
                else:
                    await self._handle_json(ws, message)
        except Exception:
            pass
        finally:
            telemetry_task.cancel()
            try:
                await telemetry_task
            except BaseException:
                pass
            if self._active_ws is ws:
                self._active_ws = None

    def _handle_binary(self, payload: bytes | bytearray) -> None:
        try:
            w, h, rgba = parse_fv01_frame(payload)
        except ValueError:
            return
        if self.vcam.active:
            self.vcam.submit_frame(w, h, rgba)
        if self.encoder.recording or self.encoder.streaming:
            self.encoder.feed_video(w, h, rgba)

    async def _handle_json(
        self, ws: Any, raw: str, *, is_control: bool = False
    ) -> tuple[bool, str | None]:
        try:
            msg = json.loads(raw)
        except Exception:
            return False, "Malformed JSON message."
        if not isinstance(msg, dict):
            return False, "Message root must be a JSON object."
        mtype = msg.get("type")

        if is_control and mtype not in (
            "stream_config",
            "record_config",
            "set_mute",
            "shutdown",
            "get_devices",
        ):
            return False, f"Disallowed control command: {mtype}"

        try:
            if mtype == "ping":
                if not is_control:
                    self._last_ping_at = time.monotonic()
                await self._safe_send(ws, json.dumps({"type": "pong", "ts": msg.get("ts", 0)}))
                return True, None

            if mtype == "get_devices":
                inputs, outputs = await asyncio.to_thread(list_audio_devices)
                drivers = probe_drivers(
                    ffmpeg_available=self.encoder.ffmpeg_available,
                    encoders=self.encoder.encoders,
                    inputs=inputs,
                    outputs=outputs,
                )
                await self._safe_send(
                    ws,
                    json.dumps(
                        {
                            "type": "devices",
                            "inputs": inputs,
                            "outputs": outputs,
                            "drivers": drivers,
                        }
                    ),
                )
                return True, None

            if mtype == "audio_config":
                cfg = AudioConfig.from_dict(msg)
                await asyncio.to_thread(self.audio.apply_config, cfg)
                return True, None

            if mtype == "set_mute":
                self.audio.set_muted(bool(msg.get("muted", False)))
                return True, None

            if mtype == "virtual_cam_config":
                vcfg = VirtualCamConfig.from_dict(msg)
                await asyncio.to_thread(self.vcam.configure, vcfg)
                return True, None

            if mtype == "record_config":
                rcfg = RecordConfig.from_dict(msg)
                await asyncio.to_thread(self.encoder.configure_recording, rcfg)
                return True, None

            if mtype == "stream_config":
                scfg = StreamConfig.from_dict(msg)
                await asyncio.to_thread(self.encoder.configure_streaming, scfg)
                return True, None

            if mtype == "shutdown":
                self.shutdown_event.set()
                return True, None

            return False, f"Unknown command type: {mtype}"
        except Exception as exc:
            safe_err = redact_secrets(str(exc), (self._token,))
            await self._safe_send(
                ws,
                json.dumps(
                    {
                        "type": "broadcast_error",
                        "scope": "stream" if mtype == "stream_config" else "record",
                        "code": "INVALID_COMMAND",
                        "message": safe_err,
                    }
                ),
            )
            return False, safe_err

    async def _telemetry_loop(self, ws: Any) -> None:
        while True:
            await asyncio.sleep(0.05)  # ~20 Hz
            payload = make_telemetry(
                input_db=self.audio.input_db,
                output_db=self.audio.output_db,
                latency_ms=self.audio.latency_ms,
                backend=self.audio.backend,
                muted=self.audio.is_muted,
                standby_mode=self.audio.standby_mode,
                onnx_fail_closed=self.audio.onnx_fail_closed,
                vcam_active=self.vcam.active,
                vcam_fps=self.vcam.fps,
                vcam_dropped_frames=self.vcam.dropped_frames,
                recording=self.encoder.recording,
                recording_file=self.encoder.recording_file,
                recording_duration_sec=self.encoder.recording_duration_sec,
                streaming=self.encoder.streaming,
                stream_bitrate_kbps=self.encoder.stream_bitrate_kbps,
                stream_dropped_frames=self.encoder.stream_dropped_frames,
                xruns=self.audio.xruns,
            )
            await self._safe_send(ws, json.dumps(payload))

    async def _watchdog_loop(self) -> None:
        while not self.shutdown_event.is_set():
            await asyncio.sleep(0.25)
            if not self._ever_authenticated:
                continue
            elapsed = time.monotonic() - self._last_ping_at
            if elapsed > self.watchdog_timeout_sec:
                self.shutdown_event.set()
                return

    async def run(self, on_ready: Any = None) -> None:
        self._loop = asyncio.get_running_loop()
        serve = _load_ws_serve()

        # Bind strictly to 127.0.0.1 — NEVER 0.0.0.0
        async with serve(
            self._handle_client,
            "127.0.0.1",
            self.port,
            max_size=16 * 1024 * 1024,  # accommodates 1080p30 RGBA FV01 packets (~8.3 MB)
            ping_interval=None,
        ) as server:
            self._server = server
            try:
                sockets = server.sockets
                if sockets:
                    self.bound_port = int(sockets[0].getsockname()[1])
            except Exception:
                pass

            if on_ready:
                on_ready(self.bound_port)

            watchdog_task = asyncio.create_task(self._watchdog_loop())
            try:
                await self.shutdown_event.wait()
            finally:
                watchdog_task.cancel()
                try:
                    await watchdog_task
                except BaseException:
                    pass
