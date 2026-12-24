"""Subprocess integration test for WS auth (4001), ping/pong, devices & watchdog exit."""

from __future__ import annotations

import asyncio
import json
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest

from engine.protocol import make_device_disconnected


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _ws_connect(url: str):
    try:
        from websockets.asyncio.client import connect  # type: ignore[import-not-found]

        return connect(url)
    except Exception:
        from websockets.client import connect  # type: ignore[no-redef]

        return connect(url)


def test_device_disconnected_schema():
    ev = make_device_disconnected("input", 3, "Blue Yeti", "DEVICE_LOST")
    assert ev == {
        "type": "device_disconnected",
        "role": "input",
        "deviceId": 3,
        "deviceName": "Blue Yeti",
        "reason": "DEVICE_LOST",
        "silenced": True,
    }


def test_ipc_auth_rejection_and_watchdog_exit():
    port = _free_port()
    token = secrets.token_hex(16)
    main_py = str(Path(__file__).resolve().parent.parent / "main.py")

    proc = subprocess.Popen(
        [sys.executable, main_py, "--port", str(port), "--token", token, "--watchdog-sec", "1.5"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )

    try:
        assert proc.stdout is not None
        ready_line = proc.stdout.readline()
        assert ready_line, "Sidecar failed to emit ready JSON"
        ready = json.loads(ready_line)
        assert ready["event"] == "ready"
        assert ready["port"] == port

        async def exercise() -> None:
            url = f"ws://127.0.0.1:{port}"

            # 1. Invalid token and non-dict JSON auth payloads must be rejected with close code 4001
            for bad_payload in (
                json.dumps({"type": "auth", "token": "wrong-token"}),
                "[]",
                "null",
            ):
                async with _ws_connect(url) as ws_bad:
                    await ws_bad.send(bad_payload)
                    with pytest.raises(Exception):
                        await asyncio.wait_for(ws_bad.recv(), timeout=2.0)
                    assert ws_bad.close_code == 4001

            # 1b. Control role socket must return explicit control_ack
            async with _ws_connect(url) as ws_ctrl:
                await ws_ctrl.send(json.dumps({"type": "auth", "token": token, "role": "control"}))
                auth_ok = json.loads(await asyncio.wait_for(ws_ctrl.recv(), timeout=2.0))
                assert auth_ok["type"] == "auth_ok"
                await ws_ctrl.send(json.dumps({"type": "set_mute", "muted": False}))
                ack = json.loads(await asyncio.wait_for(ws_ctrl.recv(), timeout=2.0))
                assert ack["type"] == "control_ack" and ack["ok"] is True
                await ws_ctrl.send(json.dumps({"type": "unknown_cmd_xyz"}))
                nack = json.loads(await asyncio.wait_for(ws_ctrl.recv(), timeout=2.0))
                assert nack["type"] == "control_ack" and nack["ok"] is False

            # 2. Valid token succeeds, responds to ping and get_devices
            async with _ws_connect(url) as ws_ok:
                await ws_ok.send(json.dumps({"type": "auth", "token": token}))
                auth_ok = json.loads(await asyncio.wait_for(ws_ok.recv(), timeout=2.0))
                assert auth_ok["type"] == "auth_ok"
                assert isinstance(auth_ok["providers"], list)

                await ws_ok.send(json.dumps({"type": "ping", "ts": 12345}))
                got_pong = False
                for _ in range(10):
                    msg = json.loads(await asyncio.wait_for(ws_ok.recv(), timeout=2.0))
                    if msg["type"] == "pong":
                        assert msg["ts"] == 12345
                        got_pong = True
                        break
                assert got_pong

                await ws_ok.send(json.dumps({"type": "get_devices"}))
                got_devices = False
                for _ in range(10):
                    msg = json.loads(await asyncio.wait_for(ws_ok.recv(), timeout=2.0))
                    if msg["type"] == "devices":
                        assert "inputs" in msg and "outputs" in msg and "drivers" in msg
                        got_devices = True
                        break
                assert got_devices

                # Stop pinging and wait for watchdog to close server cleanly
                start_wait = time.monotonic()
                while proc.poll() is None and (time.monotonic() - start_wait) < 8.0:
                    await asyncio.sleep(0.1)

        asyncio.run(exercise())
        exit_code = proc.wait(timeout=5.0)
        assert exit_code == 0, f"Expected clean watchdog exit 0, got {exit_code}"
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=3.0)
