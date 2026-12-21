"""Unit tests for FFmpeg discovery, encoder priority, command builders, privacy & redaction."""

from __future__ import annotations

import time

import numpy as np

from engine.audio_pipeline import AudioPipeline
from engine.broadcast_encoder import (
    BroadcastEncoder,
    build_record_command,
    build_stream_command,
    find_ffmpeg_binary,
    probe_video_encoders,
    redact_secrets,
    resolve_encoder,
)
from engine.protocol import RecordConfig, StreamConfig, encode_fv01_frame, parse_fv01_frame


def test_ffmpeg_binary_discovered_and_encoders_probed():
    path = find_ffmpeg_binary()
    assert path is not None
    assert path.lower().endswith("ffmpeg.exe")
    encoders = probe_video_encoders(path)
    assert "libx264" in encoders
    # Ensure probe executes real 1-frame checks (only working encoders listed)
    assert len(encoders) >= 1
    assert all(e in ("h264_nvenc", "h264_amf", "h264_qsv", "libx264") for e in encoders)


def test_encoder_priority_resolution():
    assert resolve_encoder("auto", ["h264_nvenc", "h264_amf", "libx264"]) == "h264_nvenc"
    assert resolve_encoder("auto", ["h264_amf", "h264_qsv", "libx264"]) == "h264_amf"
    assert resolve_encoder("auto", ["h264_qsv", "libx264"]) == "h264_qsv"
    assert resolve_encoder("auto", ["libx264"]) == "libx264"
    assert resolve_encoder("nvenc", ["libx264"]) == "libx264"


def test_build_record_commands_video_and_audio_only():
    mkv_cfg = RecordConfig.from_dict(
        {"action": "start", "mode": "video_audio", "format": "mkv", "width": 1280, "height": 720, "fps": 30}
    )
    cmd_mkv = build_record_command("ffmpeg.exe", mkv_cfg, "out.mkv", "libx264", r"\\.\pipe\a", "pipe:0")
    assert "rawvideo" in cmd_mkv and "rgba" in cmd_mkv and "libx264" in cmd_mkv and "out.mkv" in cmd_mkv

    wav_cfg = RecordConfig.from_dict({"action": "start", "mode": "audio_only", "format": "wav"})
    cmd_wav = build_record_command("ffmpeg.exe", wav_cfg, "out.wav", "libx264", "pipe:0", None)
    assert "rawvideo" not in cmd_wav
    assert "pcm_s24le" in cmd_wav and "out.wav" in cmd_wav

    m4a_cfg = RecordConfig.from_dict({"action": "start", "mode": "audio_only", "format": "m4a"})
    cmd_m4a = build_record_command("ffmpeg.exe", m4a_cfg, "out.m4a", "libx264", "pipe:0", None)
    assert "rawvideo" not in cmd_m4a
    assert "aac" in cmd_m4a and "out.m4a" in cmd_m4a


def test_build_stream_command_and_secret_redaction():
    secret = "live_super_secret_stream_key_12345"
    cfg = StreamConfig.from_dict(
        {
            "action": "start",
            "platform": "youtube",
            "rtmpUrl": "rtmps://a.rtmps.youtube.com/live2",
            "streamKey": secret,
            "fps": 30,
            "videoBitrateKbps": 4500,
        }
    )
    cmd = build_stream_command("ffmpeg.exe", cfg, "libx264", r"\\.\pipe\a", "pipe:0")
    assert "-f" in cmd and "flv" in cmd and "-g" in cmd and "60" in cmd
    joined = " ".join(cmd)
    redacted = redact_secrets(joined, (secret,))
    assert secret not in redacted
    assert "***REDACTED***" in redacted


def test_fv01_roundtrip_and_post_processed_audio_tee():
    rgba = bytes([10, 20, 30, 255] * 4)
    pkt = encode_fv01_frame(2, 2, rgba)
    w, h, view = parse_fv01_frame(pkt)
    assert (w, h) == (2, 2)
    assert bytes(view) == rgba

    captured: list[np.ndarray] = []
    pipe = AudioPipeline(audio_tee=captured.append)
    pipe.set_muted(True)
    loud = np.ones(256, dtype=np.float32) * 0.5
    # First block ramps down; second block must be strictly silent in the FFmpeg tee
    pipe.process_offline_block(loud)
    pipe.process_offline_block(loud)
    assert np.all(captured[-1] == 0.0)


def test_broadcast_encoder_starts_without_blocking_and_resolves_hw_probe():
    t0 = time.monotonic()
    enc = BroadcastEncoder()
    elapsed = time.monotonic() - t0
    assert elapsed < 1.0, f"Expected non-blocking BroadcastEncoder init (<1s), got {elapsed:.2f}s"
    if enc.ffmpeg_path:
        assert "libx264" in enc.encoders
        probed = enc._ensure_encoders_probed(timeout=10.0)
        assert "libx264" in probed
        assert all(e in ("h264_nvenc", "h264_amf", "h264_qsv", "libx264") for e in probed)
