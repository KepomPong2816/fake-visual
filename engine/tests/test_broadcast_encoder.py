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


def test_ring_buffer_concurrent_spsc_no_drift():
    import threading
    from engine.audio_pipeline import AudioRingBuffer

    rb = AudioRingBuffer(1024)
    total = 50000
    chunk = 128
    errors: list[Exception] = []
    produced: list[float] = []
    consumed: list[float] = []

    def producer() -> None:
        try:
            sent = 0
            while sent < total:
                n = min(chunk, total - sent)
                data = np.arange(sent, sent + n, dtype=np.float32)
                w = rb.write(data)
                if w > 0:
                    produced.extend(data[:w].tolist())
                    sent += w
                else:
                    time.sleep(0.0001)
        except Exception as exc:
            errors.append(exc)

    def consumer() -> None:
        try:
            got = 0
            dst = np.zeros(chunk, dtype=np.float32)
            while got < total:
                r = rb.read_into(dst)
                if r > 0:
                    consumed.extend(dst[:r].tolist())
                    got += r
                else:
                    time.sleep(0.0001)
        except Exception as exc:
            errors.append(exc)

    tp = threading.Thread(target=producer)
    tc = threading.Thread(target=consumer)
    tp.start()
    tc.start()
    tp.join(timeout=10.0)
    tc.join(timeout=10.0)
    assert not errors, f"SPSC race errors: {errors}"
    assert len(consumed) == total
    assert consumed == produced
    assert rb.available_read() == 0


def test_audio_pipeline_concurrent_config_swap_safe():
    import threading
    from engine.protocol import AudioConfig

    pipe = AudioPipeline()
    errors: list[Exception] = []
    stop = threading.Event()
    block = np.ones(256, dtype=np.float32) * 0.1

    def worker() -> None:
        try:
            while not stop.is_set():
                pipe.process_offline_block(block)
        except Exception as exc:
            errors.append(exc)

    t = threading.Thread(target=worker)
    t.start()
    try:
        for i in range(40):
            if i % 2 == 0:
                pipe.apply_config(AudioConfig(preset="onnx_custom", onnx_model_path=None, block_size=256))
            else:
                pipe.apply_config(AudioConfig(preset="bypass", block_size=256))
    finally:
        stop.set()
        t.join(timeout=5.0)
    assert not errors, f"Concurrent apply_config errors: {errors}"


def test_record_and_stream_even_dim_sanitization():
    rec = RecordConfig.from_dict({"action": "start", "width": 1281, "height": 721})
    assert rec.width == 1280 and rec.height == 720
    rec_hi = RecordConfig.from_dict({"action": "start", "width": 99999, "height": 1})
    assert rec_hi.width == 3840 and rec_hi.height == 120
    st = StreamConfig.from_dict({"action": "start", "width": "bad", "height": 719})
    assert st.width == 1280 and st.height == 718


def test_ffmpeg_session_drops_mismatched_and_backpressured_video():
    import queue
    from engine.broadcast_encoder import _FfmpegSession

    class _FakeProc:
        stdin = None
        stderr = None

        def poll(self):
            return None

    sess = object.__new__(_FfmpegSession)
    sess.audio_only = False
    sess.width = 4
    sess.height = 2
    sess.expected_frame_bytes = 4 * 2 * 4
    sess.dropped_frames = 0
    sess.proc = _FakeProc()  # type: ignore[assignment]
    sess._stop_event = __import__("threading").Event()
    sess._video_queue = queue.Queue(maxsize=2)

    # Wrong dimensions / length must drop immediately
    sess.write_video(2, 2, bytes(2 * 2 * 4))
    assert sess.dropped_frames == 1
    sess.write_video(4, 2, bytes(10))
    assert sess.dropped_frames == 2

    # Backpressure: queue size 2 accepts 2 valid frames, 3rd drops non-blocking
    good = bytes(4 * 2 * 4)
    sess.write_video(4, 2, good)
    sess.write_video(4, 2, good)
    sess.write_video(4, 2, good)
    assert sess.dropped_frames == 3
    assert sess._video_queue.qsize() == 2


def test_redact_userinfo_and_query_secrets_and_clear_last_stream_key():
    url = "rtmps://user123:pass456@ingest.example/live/stream_tail_99?key=queryTok99&token=abc12345"
    safe = redact_secrets(url, ("stream_tail_99",))
    assert "user123:pass456" not in safe
    assert "stream_tail_99" not in safe
    assert "queryTok99" not in safe
    assert "abc12345" not in safe
    assert "rtmps://***REDACTED***@" in safe
    assert "?key=***REDACTED***" in safe
    assert "&token=***REDACTED***" in safe

    errors: list[dict] = []
    enc = BroadcastEncoder(on_error=errors.append)
    enc._last_stream_key = "should_be_cleared"
    enc.configure_streaming(StreamConfig(action="start", rtmp_url="http://evil.example/leak"))
    assert any(e["code"] == "RTMP_CONNECT_FAILED" for e in errors)
    enc.configure_streaming(StreamConfig(action="stop"))
    assert enc._last_stream_key == ""


def test_vcam_paired_profile_validation_and_monitor_disconnect_isolation():
    from engine.protocol import VirtualCamConfig

    mixed = VirtualCamConfig.from_dict({"enabled": True, "width": 1920, "height": 480})
    assert (mixed.width, mixed.height) == (1280, 720)
    valid = VirtualCamConfig.from_dict({"enabled": True, "width": 854, "height": 480})
    assert (valid.width, valid.height) == (854, 480)

    class _BadStatus:
        input_overflow = False
        input_underflow = False
        output_overflow = False
        output_underflow = False
        priming_output = False

        def __bool__(self):
            return True

        def __str__(self):
            return "FATAL_MONITOR_ERROR"

    pipe = AudioPipeline()
    outdata = np.zeros((256, 1), dtype=np.float32)
    pipe._monitor_callback(outdata, 256, None, _BadStatus())
    assert pipe.monitor_lost is True
    assert pipe.stream_lost is False  # Virtual mic & recording must stay alive!

    # Benign priming_output must not disconnect input or output
    class _PrimingStatus:
        input_overflow = False
        input_underflow = False
        output_overflow = False
        output_underflow = False
        priming_output = True

        def __bool__(self):
            return True

    pipe._output_callback(outdata, 256, None, _PrimingStatus())
    assert pipe.stream_lost is False
