"""Unit tests for WASAPI-first device sorting & driver detection heuristics."""

from __future__ import annotations

from types import SimpleNamespace

from engine.device_discovery import (
    clean_device_name,
    is_ghost_device_name,
    is_virtual_cable_name,
    list_audio_devices,
    probe_drivers,
    probe_virtual_cam_registry,
)


def _mock_sounddevice():
    devices = [
        {
            "name": "Blue Yeti (MME)",
            "hostapi": 0,
            "max_input_channels": 2,
            "max_output_channels": 0,
            "default_samplerate": 48000.0,
        },
        {
            "name": "Blue Yeti (WASAPI)",
            "hostapi": 1,
            "max_input_channels": 2,
            "max_output_channels": 0,
            "default_samplerate": 48000.0,
        },
        {
            "name": "CABLE Input (VB-Audio Virtual Cable)",
            "hostapi": 1,
            "max_input_channels": 0,
            "max_output_channels": 2,
            "default_samplerate": 48000.0,
        },
        {
            "name": "VoiceMeeter Aux Input",
            "hostapi": 0,
            "max_input_channels": 0,
            "max_output_channels": 2,
            "default_samplerate": 48000.0,
        },
    ]
    hostapis = [{"name": "MME"}, {"name": "Windows WASAPI"}]
    return SimpleNamespace(
        query_devices=lambda: devices,
        query_hostapis=lambda: hostapis,
        default=SimpleNamespace(device=(1, 2)),
    )


def test_wasapi_first_sorting_and_virtual_cable_tagging():
    inputs, outputs = list_audio_devices(sd_module=_mock_sounddevice())
    assert inputs[0]["name"] == "Blue Yeti (WASAPI)"
    assert inputs[0]["isDefault"] is True
    assert outputs[0]["isVirtualCable"] is True
    assert outputs[0]["name"] == "CABLE Input (VB-Audio Virtual Cable)"
    assert is_virtual_cable_name("VoiceMeeter Input") is True
    assert is_virtual_cable_name("Realtek Speakers") is False


def test_virtual_cam_registry_heuristics_and_driver_summary():
    res = probe_virtual_cam_registry(names_override=["OBS Virtual Camera", "Random Cam"])
    assert res == {"obsVirtualCam": True, "unityCapture": False, "virtualCam": True}

    res_unity = probe_virtual_cam_registry(names_override=["Unity Video Capture"])
    assert res_unity == {"obsVirtualCam": False, "unityCapture": True, "virtualCam": True}

    inputs, outputs = list_audio_devices(sd_module=_mock_sounddevice())
    drivers = probe_drivers(
        ffmpeg_available=True,
        encoders=["h264_nvenc", "libx264"],
        inputs=inputs,
        outputs=outputs,
        vcam_names_override=["OBS Virtual Camera"],
    )
    assert drivers == {
        "vbCable": True,
        "voiceMeeter": True,
        "obsVirtualCam": True,
        "unityCapture": False,
        "virtualCam": True,
        "ffmpeg": True,
        "encoders": ["h264_nvenc", "libx264"],
    }


def test_clean_bluetooth_names_and_filter_ghost_entries():
    raw_bt = "Headset (@System32\\drivers\\bthhfenum.sys,#2;%1 Hands-Free%0\r\n;(EarFun Wave Pro))"
    assert clean_device_name(raw_bt) == "Headset (EarFun Wave Pro Hands-Free)"
    assert is_ghost_device_name("Headphones ()") is True
    assert is_ghost_device_name("Headset ()") is True
    assert is_ghost_device_name("Microphone (Blue Yeti)") is False

    fake_sd = SimpleNamespace(
        query_devices=lambda: [
            {
                "name": "Headphones ()",
                "hostapi": 0,
                "max_input_channels": 0,
                "max_output_channels": 2,
                "default_samplerate": 48000.0,
            },
            {
                "name": raw_bt,
                "hostapi": 0,
                "max_input_channels": 1,
                "max_output_channels": 0,
                "default_samplerate": 16000.0,
            },
        ],
        query_hostapis=lambda: [{"name": "Windows WASAPI"}],
        default=SimpleNamespace(device=(1, -1)),
    )
    ins, outs = list_audio_devices(sd_module=fake_sd)
    assert len(outs) == 0
    assert len(ins) == 1
    assert ins[0]["name"] == "Headset (EarFun Wave Pro Hands-Free)"


def test_list_audio_devices_survives_none_fields():
    fake_sd = SimpleNamespace(
        query_devices=lambda: [
            {"name": None, "hostapi": None, "max_input_channels": 1, "max_output_channels": 0},
            {
                "name": "Valid Mic",
                "hostapi": 0,
                "max_input_channels": 1,
                "max_output_channels": 0,
                "default_samplerate": None,
            },
        ],
        query_hostapis=lambda: [{"name": "Windows WASAPI"}],
        default=SimpleNamespace(device=(1, -1)),
    )
    ins, outs = list_audio_devices(sd_module=fake_sd)
    assert len(ins) == 1
    assert ins[0]["name"] == "Valid Mic"
    assert ins[0]["defaultSampleRate"] == 48000.0
    assert outs == []
