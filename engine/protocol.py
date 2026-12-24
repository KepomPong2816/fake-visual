"""Protocol definitions, dataclasses, FV01 parser, and event builders for Fake Visual Studio."""

from __future__ import annotations

import struct
from dataclasses import dataclass
from typing import Any, Literal

SAMPLE_RATE = 48000
VALID_BLOCK_SIZES = (256, 512, 1024)
FV01_MAGIC = b"FV01"
FV01_HEADER_SIZE = 8
VALID_VCAM_WIDTHS = (854, 1280, 1920)
VALID_VCAM_HEIGHTS = (480, 720, 1080)
VALID_VCAM_PROFILES = ((854, 480), (1280, 720), (1920, 1080))

EffectType = Literal["none", "ring_mod", "sub_octave", "warm_eq"]

BUILTIN_PRESETS: dict[str, dict[str, Any]] = {
    "bypass": {
        "pitchSemitones": 0.0,
        "formantShift": 0.0,
        "noiseGateDb": -60.0,
        "voiceCleanup": False,
        "effectType": "none",
        "effectMix": 0.0,
    },
    "deep_male": {
        "pitchSemitones": -3.5,
        "formantShift": -0.14,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "none",
        "effectMix": 0.0,
    },
    "female": {
        "pitchSemitones": 4.2,
        "formantShift": 0.18,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "none",
        "effectMix": 0.0,
    },
    "child": {
        "pitchSemitones": 6.5,
        "formantShift": 0.26,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "none",
        "effectMix": 0.0,
    },
    "cartoon": {
        "pitchSemitones": 9.5,
        "formantShift": 0.32,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "none",
        "effectMix": 0.0,
    },
    "monster": {
        "pitchSemitones": -6.5,
        "formantShift": -0.30,
        "noiseGateDb": -50.0,
        "voiceCleanup": False,
        "effectType": "sub_octave",
        "effectMix": 0.45,
    },
    "robot": {
        "pitchSemitones": -0.5,
        "formantShift": -0.08,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "ring_mod",
        "effectMix": 0.65,
    },
    "studio_warm": {
        "pitchSemitones": -0.5,
        "formantShift": -0.04,
        "noiseGateDb": -46.0,
        "voiceCleanup": True,
        "effectType": "warm_eq",
        "effectMix": 0.50,
    },
    "onnx_custom": {
        "pitchSemitones": 0.0,
        "formantShift": 0.0,
        "noiseGateDb": -48.0,
        "voiceCleanup": True,
        "effectType": "none",
        "effectMix": 0.0,
    },
}


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


def parse_fv01_frame(payload: bytes | bytearray | memoryview) -> tuple[int, int, memoryview]:
    """Validate and parse an FV01 binary RGBA video frame."""
    view = memoryview(payload)
    if view.nbytes < FV01_HEADER_SIZE:
        raise ValueError(f"FV01 packet too short: {view.nbytes} bytes")
    magic, width, height = struct.unpack_from("<4sHH", view, 0)
    if magic != FV01_MAGIC:
        raise ValueError(f"Invalid FV01 magic: {magic!r}")
    if width <= 0 or height <= 0:
        raise ValueError(f"Invalid FV01 dimensions: {width}x{height}")
    expected = FV01_HEADER_SIZE + width * height * 4
    if view.nbytes != expected:
        raise ValueError(
            f"FV01 payload size mismatch for {width}x{height}: expected {expected}, got {view.nbytes}"
        )
    return width, height, view[FV01_HEADER_SIZE:]


def encode_fv01_frame(width: int, height: int, rgba: bytes) -> bytes:
    """Encode an RGBA frame into an FV01 binary packet (used by tests & tools)."""
    expected = width * height * 4
    if len(rgba) != expected:
        raise ValueError(f"Expected {expected} RGBA bytes, got {len(rgba)}")
    return struct.pack("<4sHH", FV01_MAGIC, width, height) + rgba


@dataclass
class AudioConfig:
    input_id: int | None = None
    output_id: int | None = None
    monitor_output_id: int | None = None
    monitor_enabled: bool = False
    block_size: int = 256
    preset: str = "bypass"
    pitch_semitones: float = 0.0
    formant_shift: float = 0.0
    noise_gate_db: float = -60.0
    voice_cleanup: bool = False
    onnx_model_path: str | None = None
    effect_type: str = "none"
    effect_mix: float = 0.0

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> AudioConfig:
        preset = str(data.get("preset", "bypass"))
        preset_defaults = BUILTIN_PRESETS.get(preset, {})
        raw_block = int(data.get("blockSize", data.get("block_size", 256)))
        block_size = raw_block if raw_block in VALID_BLOCK_SIZES else 256

        effect_type = str(
            data.get(
                "effectType",
                data.get("effect_type", preset_defaults.get("effectType", "none")),
            )
        )
        if effect_type not in ("none", "ring_mod", "sub_octave", "warm_eq"):
            effect_type = "none"

        raw_input = data.get("inputId", data.get("input_id"))
        raw_output = data.get("outputId", data.get("output_id"))
        raw_monitor = data.get("monitorOutputId", data.get("monitor_output_id"))

        return cls(
            input_id=int(raw_input) if raw_input is not None else None,
            output_id=int(raw_output) if raw_output is not None else None,
            monitor_output_id=int(raw_monitor) if raw_monitor is not None else None,
            monitor_enabled=bool(data.get("monitorEnabled", data.get("monitor_enabled", False))),
            block_size=block_size,
            preset=preset,
            pitch_semitones=_clamp(
                data.get("pitchSemitones", data.get("pitch_semitones", preset_defaults.get("pitchSemitones", 0.0))),
                -12.0,
                12.0,
            ),
            formant_shift=_clamp(
                data.get("formantShift", data.get("formant_shift", preset_defaults.get("formantShift", 0.0))),
                -0.5,
                0.5,
            ),
            noise_gate_db=_clamp(
                data.get("noiseGateDb", data.get("noise_gate_db", preset_defaults.get("noiseGateDb", -60.0))),
                -70.0,
                -15.0,
            ),
            voice_cleanup=bool(
                data.get("voiceCleanup", data.get("voice_cleanup", preset_defaults.get("voiceCleanup", False)))
            ),
            onnx_model_path=(
                str(data.get("onnxModelPath", data.get("onnx_model_path")))
                if data.get("onnxModelPath", data.get("onnx_model_path"))
                else None
            ),
            effect_type=effect_type,
            effect_mix=_clamp(
                data.get("effectMix", data.get("effect_mix", preset_defaults.get("effectMix", 0.0))),
                0.0,
                1.0,
            ),
        )


@dataclass
class VirtualCamConfig:
    enabled: bool = False
    width: int = 1280
    height: int = 720
    fps: int = 30
    mirror: bool = False

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> VirtualCamConfig:
        try:
            width = int(data.get("width", 1280))
            height = int(data.get("height", 720))
        except (TypeError, ValueError):
            width, height = 1280, 720
        if (width, height) not in VALID_VCAM_PROFILES:
            width, height = 1280, 720
        try:
            fps = int(data.get("fps", 30))
        except (TypeError, ValueError):
            fps = 30
        if fps not in (30, 60):
            fps = 30
        return cls(
            enabled=bool(data.get("enabled", False)),
            width=width,
            height=height,
            fps=fps,
            mirror=bool(data.get("mirror", False)),
        )


def _sanitize_even_dim(raw: Any, default: int, lo: int = 160, hi: int = 3840) -> int:
    """Parse dimension safely, clamp into [lo, hi], and force even for H.264/yuv420p."""
    try:
        val = int(raw)
    except (TypeError, ValueError):
        val = default
    val = int(_clamp(val, lo, hi))
    if val % 2 != 0:
        val = max(lo, val - 1)
    return val


@dataclass
class RecordConfig:
    action: Literal["start", "stop"] = "stop"
    mode: Literal["video_audio", "audio_only"] = "video_audio"
    format: Literal["mkv", "mp4", "wav", "m4a"] = "mkv"
    output_dir: str = ""
    width: int = 1280
    height: int = 720
    fps: int = 30
    video_bitrate_kbps: int = 6000
    audio_bitrate_kbps: int = 192
    encoder: str = "auto"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> RecordConfig:
        action = "start" if data.get("action") == "start" else "stop"
        mode = "audio_only" if data.get("mode") == "audio_only" else "video_audio"
        raw_fmt = str(data.get("format", "wav" if mode == "audio_only" else "mkv")).lower()
        fmt = raw_fmt if raw_fmt in ("mkv", "mp4", "wav", "m4a") else ("wav" if mode == "audio_only" else "mkv")
        fps = 60 if int(data.get("fps", 30)) == 60 else 30
        encoder = str(data.get("encoder", "auto")).lower()
        if encoder not in ("auto", "nvenc", "amf", "qsv", "libx264"):
            encoder = "auto"
        return cls(
            action=action,
            mode=mode,
            format=fmt,  # type: ignore[arg-type]
            output_dir=str(data.get("outputDir", data.get("output_dir", ""))),
            width=_sanitize_even_dim(data.get("width", 1280), 1280, 160, 3840),
            height=_sanitize_even_dim(data.get("height", 720), 720, 120, 2160),
            fps=fps,
            video_bitrate_kbps=int(_clamp(data.get("videoBitrateKbps", data.get("video_bitrate_kbps", 6000)), 500, 50000)),
            audio_bitrate_kbps=int(_clamp(data.get("audioBitrateKbps", data.get("audio_bitrate_kbps", 192)), 64, 320)),
            encoder=encoder,
        )


@dataclass
class StreamConfig:
    action: Literal["start", "stop"] = "stop"
    platform: Literal["youtube", "twitch", "custom"] = "youtube"
    rtmp_url: str = ""
    stream_key: str = ""
    width: int = 1280
    height: int = 720
    fps: int = 30
    video_bitrate_kbps: int = 4500
    audio_bitrate_kbps: int = 160
    encoder: str = "auto"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> StreamConfig:
        action = "start" if data.get("action") == "start" else "stop"
        raw_plat = str(data.get("platform", "youtube")).lower()
        platform = raw_plat if raw_plat in ("youtube", "twitch", "custom") else "custom"
        fps = 60 if int(data.get("fps", 30)) == 60 else 30
        encoder = str(data.get("encoder", "auto")).lower()
        if encoder not in ("auto", "nvenc", "amf", "qsv", "libx264"):
            encoder = "auto"
        return cls(
            action=action,
            platform=platform,  # type: ignore[arg-type]
            rtmp_url=str(data.get("rtmpUrl", data.get("rtmp_url", ""))).strip(),
            stream_key=str(data.get("streamKey", data.get("stream_key", ""))).strip(),
            width=_sanitize_even_dim(data.get("width", 1280), 1280, 160, 3840),
            height=_sanitize_even_dim(data.get("height", 720), 720, 120, 2160),
            fps=fps,
            video_bitrate_kbps=int(_clamp(data.get("videoBitrateKbps", data.get("video_bitrate_kbps", 4500)), 500, 25000)),
            audio_bitrate_kbps=int(_clamp(data.get("audioBitrateKbps", data.get("audio_bitrate_kbps", 160)), 64, 320)),
            encoder=encoder,
        )


def make_telemetry(
    *,
    input_db: float,
    output_db: float,
    latency_ms: float,
    backend: str,
    muted: bool,
    standby_mode: bool,
    onnx_fail_closed: bool,
    vcam_active: bool,
    vcam_fps: float,
    vcam_dropped_frames: int,
    recording: bool,
    recording_file: str | None,
    recording_duration_sec: float,
    streaming: bool,
    stream_bitrate_kbps: float,
    stream_dropped_frames: int,
    xruns: int,
) -> dict[str, Any]:
    return {
        "type": "telemetry",
        "inputDb": round(float(input_db), 2),
        "outputDb": round(float(output_db), 2),
        "latencyMs": round(float(latency_ms), 2),
        "backend": "onnx" if backend == "onnx" else "dsp",
        "muted": bool(muted),
        "standbyMode": bool(standby_mode),
        "onnxFailClosed": bool(onnx_fail_closed),
        "vcamActive": bool(vcam_active),
        "vcamFps": round(float(vcam_fps), 1),
        "vcamDroppedFrames": int(vcam_dropped_frames),
        "recording": bool(recording),
        "recordingFile": recording_file,
        "recordingDurationSec": round(float(recording_duration_sec), 1),
        "streaming": bool(streaming),
        "streamBitrateKbps": round(float(stream_bitrate_kbps), 1),
        "streamDroppedFrames": int(stream_dropped_frames),
        "xruns": int(xruns),
    }


def make_onnx_status(
    *,
    loaded: bool,
    provider: str | None = None,
    model_path: str | None = None,
    manifest_found: bool = False,
    sample_rate: int | None = None,
    block_size: int | None = None,
    input_tensors: list[dict[str, Any]] | None = None,
    output_tensors: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {
        "type": "onnx_status",
        "loaded": bool(loaded),
        "provider": provider,
        "modelPath": model_path,
        "manifestFound": bool(manifest_found),
        "sampleRate": sample_rate,
        "blockSize": block_size,
        "inputTensors": input_tensors or [],
        "outputTensors": output_tensors or [],
    }


def make_onnx_error(code: str, message: str) -> dict[str, Any]:
    return {
        "type": "onnx_error",
        "code": code,
        "message": message,
        "muted": True,
    }


def make_device_disconnected(
    role: str,
    device_id: int | None,
    device_name: str,
    reason: str,
) -> dict[str, Any]:
    return {
        "type": "device_disconnected",
        "role": role,
        "deviceId": device_id,
        "deviceName": device_name,
        "reason": reason,
        "silenced": True,
    }


def make_broadcast_error(scope: str, code: str, message: str) -> dict[str, Any]:
    return {
        "type": "broadcast_error",
        "scope": scope,
        "code": code,
        "message": message,
    }
