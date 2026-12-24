"""Windows audio device enumeration (WASAPI-first) and DirectShow virtual camera probing."""

from __future__ import annotations

import re
import sys
from typing import Any

VB_CABLE_KEYWORDS = ("vb-audio", "cable input", "cable output", "vb-cable")
VOICEMEETER_KEYWORDS = ("voicemeeter",)
OBS_VCAM_KEYWORDS = ("obs virtual camera", "obs-camera")
UNITY_VCAM_KEYWORDS = ("unity video capture", "unity capture")

DIRECTSHOW_VIDEO_CLSID = r"SOFTWARE\Classes\CLSID\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\Instance"

_BT_INDIRECT_RE = re.compile(
    r"^(?P<prefix>[^()]+?)\s*\(@System32\\drivers\\[^;]+;%1\s+(?P<role>[^%]+)%0\s*;\s*\((?P<dev>.+?)\)\s*\)\s*$",
    re.IGNORECASE,
)
_BT_GENERIC_INDIRECT_RE = re.compile(
    r"^(?P<prefix>[^()]+?)\s*\(@System32\\drivers\\[^;]+;[^;]*;\s*\((?P<dev>.+?)\)\s*\)\s*$",
    re.IGNORECASE,
)
_GHOST_EMPTY_RE = re.compile(r".*\(\s*\)\s*\)?\s*$")


def clean_device_name(name: str) -> str:
    """Clean raw Windows PortAudio/Bluetooth indirect resource strings into human-readable names."""
    cleaned = name.replace("\r", " ").replace("\n", " ").replace("\x00", " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    m = _BT_INDIRECT_RE.match(cleaned)
    if m:
        prefix = m.group("prefix").strip()
        role = m.group("role").strip()
        dev = m.group("dev").strip()
        return f"{prefix} ({dev} {role})"
    m2 = _BT_GENERIC_INDIRECT_RE.match(cleaned)
    if m2:
        prefix = m2.group("prefix").strip()
        dev = m2.group("dev").strip()
        return f"{prefix} ({dev})"
    return cleaned


def is_ghost_device_name(name: str) -> bool:
    """Filter empty-parenthesis ghost entries like 'Headphones ()' or 'Headset ()'."""
    return bool(_GHOST_EMPTY_RE.match(name.strip()))


def is_virtual_cable_name(name: str) -> bool:
    low = name.lower()
    return any(k in low for k in VB_CABLE_KEYWORDS) or any(k in low for k in VOICEMEETER_KEYWORDS)


def list_audio_devices(sd_module: Any = None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Enumerate input & output audio devices prioritizing Windows WASAPI."""
    if sd_module is None:
        try:
            import sounddevice as sd_module  # type: ignore[no-redef]
        except Exception:
            return [], []

    try:
        raw_devices = sd_module.query_devices()
        hostapis = sd_module.query_hostapis()
        default_in, default_out = sd_module.default.device
    except Exception:
        return [], []

    def host_name(idx: int) -> str:
        if 0 <= idx < len(hostapis):
            return str(hostapis[idx].get("name", ""))
        return ""

    inputs: list[dict[str, Any]] = []
    outputs: list[dict[str, Any]] = []

    for idx, dev in enumerate(raw_devices):
        try:
            if not isinstance(dev, dict):
                continue
            raw_name = dev.get("name")
            if raw_name is None:
                continue
            name = clean_device_name(str(raw_name))
            if not name or is_ghost_device_name(name):
                continue
            raw_hostapi = dev.get("hostapi")
            api = host_name(int(raw_hostapi) if raw_hostapi is not None else -1)
            raw_sr = dev.get("default_samplerate")
            sample_rate = float(raw_sr) if raw_sr is not None else 48000.0
            max_in = int(dev.get("max_input_channels") or 0)
            max_out = int(dev.get("max_output_channels") or 0)
            is_vc = is_virtual_cable_name(name)
        except Exception:
            continue

        if max_in > 0:
            inputs.append(
                {
                    "id": idx,
                    "name": name,
                    "hostApi": api,
                    "maxChannels": max_in,
                    "defaultSampleRate": sample_rate,
                    "isDefault": idx == default_in,
                    "isVirtualCable": is_vc,
                }
            )
        if max_out > 0:
            outputs.append(
                {
                    "id": idx,
                    "name": name,
                    "hostApi": api,
                    "maxChannels": max_out,
                    "defaultSampleRate": sample_rate,
                    "isDefault": idx == default_out,
                    "isVirtualCable": is_vc,
                }
            )

    def sort_key(item: dict[str, Any]) -> tuple[int, int, str]:
        api_low = item["hostApi"].lower()
        api_rank = 0 if "wasapi" in api_low else 1 if "wdm" in api_low else 2 if "directsound" in api_low else 3
        return (api_rank, 0 if item["isDefault"] else 1, item["name"].lower())

    inputs.sort(key=sort_key)
    outputs.sort(key=sort_key)
    return inputs, outputs


def probe_virtual_cam_registry(names_override: list[str] | None = None) -> dict[str, bool]:
    """Read-only scan of Windows DirectShow video capture CLSID registry entries."""
    if names_override is not None:
        names = [n.lower() for n in names_override]
    else:
        names = []
        if sys.platform == "win32":
            import winreg

            views = [winreg.KEY_READ]
            for extra in (getattr(winreg, "KEY_WOW64_64KEY", 0), getattr(winreg, "KEY_WOW64_32KEY", 0)):
                if extra:
                    views.append(winreg.KEY_READ | extra)

            for view in views:
                for root_key in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                    try:
                        with winreg.OpenKey(root_key, DIRECTSHOW_VIDEO_CLSID, 0, view) as key:
                            i = 0
                            while True:
                                try:
                                    sub_name = winreg.EnumKey(key, i)
                                    i += 1
                                except OSError:
                                    break
                                try:
                                    with winreg.OpenKey(key, sub_name, 0, view) as sub:
                                        friendly, _ = winreg.QueryValueEx(sub, "FriendlyName")
                                        names.append(str(friendly).lower())
                                except OSError:
                                    continue
                    except OSError:
                        continue

    obs = any(any(k in n for k in OBS_VCAM_KEYWORDS) for n in names)
    unity = any(any(k in n for k in UNITY_VCAM_KEYWORDS) for n in names)
    return {
        "obsVirtualCam": obs,
        "unityCapture": unity,
        "virtualCam": obs or unity,
    }


def probe_drivers(
    *,
    ffmpeg_available: bool = False,
    encoders: list[str] | None = None,
    inputs: list[dict[str, Any]] | None = None,
    outputs: list[dict[str, Any]] | None = None,
    vcam_names_override: list[str] | None = None,
) -> dict[str, Any]:
    """Assemble exact DriverProbeResult payload for WebSocket `devices` response."""
    all_devs = (inputs or []) + (outputs or [])
    vb_cable = any(
        any(k in str(d.get("name", "")).lower() for k in VB_CABLE_KEYWORDS) for d in all_devs
    )
    voicemeeter = any(
        any(k in str(d.get("name", "")).lower() for k in VOICEMEETER_KEYWORDS) for d in all_devs
    )
    vcam = probe_virtual_cam_registry(names_override=vcam_names_override)
    return {
        "vbCable": vb_cable,
        "voiceMeeter": voicemeeter,
        "obsVirtualCam": vcam["obsVirtualCam"],
        "unityCapture": vcam["unityCapture"],
        "virtualCam": vcam["virtualCam"],
        "ffmpeg": bool(ffmpeg_available),
        "encoders": list(encoders or []),
    }
