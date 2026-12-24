"""Unit tests for OnnxVoiceEngine auto-inspection, manifests, resampling & fail-closed mute."""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper

from engine.audio_pipeline import AudioPipeline
from engine.onnx_engine import OnnxVoiceEngine
from engine.protocol import AudioConfig, SAMPLE_RATE


def _make_gain_model(path: Path, shape: list, gain: float = 0.5, in_name: str = "audio", out_name: str = "out") -> None:
    x = helper.make_tensor_value_info(in_name, TensorProto.FLOAT, shape)
    y = helper.make_tensor_value_info(out_name, TensorProto.FLOAT, shape)
    k = helper.make_tensor("gain", TensorProto.FLOAT, [], [gain])
    node = helper.make_node("Mul", [in_name, "gain"], [out_name])
    graph = helper.make_graph([node], "gain_graph", [x], [y], [k])
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    onnx.save(model, str(path))


def _make_nan_model(path: Path) -> None:
    x = helper.make_tensor_value_info("audio", TensorProto.FLOAT, [1, None])
    y = helper.make_tensor_value_info("out", TensorProto.FLOAT, [1, None])
    z = helper.make_tensor("zero", TensorProto.FLOAT, [], [0.0])
    node = helper.make_node("Div", ["audio", "zero"], ["out"])
    graph = helper.make_graph([node], "nan_graph", [x], [y], [z])
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    onnx.save(model, str(path))


def _sine(length: int, freq: float = 440.0, sr: int = SAMPLE_RATE) -> np.ndarray:
    t = np.arange(length, dtype=np.float32) / sr
    return (0.4 * np.sin(2.0 * math.pi * freq * t)).astype(np.float32)


def test_onnx_loads_1_T_and_1_1_T_models(tmp_path: Path):
    m1 = tmp_path / "gain_2d.onnx"
    _make_gain_model(m1, [1, None], gain=0.5)

    eng = OnnxVoiceEngine()
    status, err = eng.load_model(str(m1))
    assert err is None
    assert status["loaded"] is True
    assert status["provider"] in ("DmlExecutionProvider", "CPUExecutionProvider")

    sig = _sine(256)
    out, run_err = eng.process_block(sig)
    assert run_err is None
    assert np.allclose(out, sig * 0.5, atol=1e-4)

    m2 = tmp_path / "gain_3d.onnx"
    _make_gain_model(m2, [1, 1, None], gain=0.25)
    status2, err2 = eng.load_model(str(m2))
    assert err2 is None
    assert status2["loaded"] is True
    out2, run_err2 = eng.process_block(sig)
    assert run_err2 is None
    assert np.allclose(out2, sig * 0.25, atol=1e-4)


def test_onnx_manifest_with_resampling_and_chunking(tmp_path: Path):
    m = tmp_path / "resample_24k.onnx"
    _make_gain_model(m, [1, 256], gain=0.5, in_name="in_wav", out_name="out_wav")
    manifest = {
        "sample_rate": 24000,
        "block_size": 256,
        "input_audio_name": "in_wav",
        "output_audio_name": "out_wav",
        "input_layout": "[1,T]",
        "normalize": False,
    }
    Path(f"{m}.json").write_text(json.dumps(manifest), encoding="utf-8")

    eng = OnnxVoiceEngine(pipeline_sample_rate=48000)
    status, err = eng.load_model(str(m))
    assert err is None
    assert status["loaded"] is True
    assert status["manifestFound"] is True
    assert status["sampleRate"] == 24000
    assert status["blockSize"] == 256

    # Feed 4 blocks of 256 @ 48kHz -> triggers 24kHz chunks of 512 pipeline samples
    sig = _sine(256)
    outputs = [eng.process_block(sig)[0] for _ in range(4)]
    assert all(np.all(np.isfinite(o)) for o in outputs)
    # After chunk priming, output carries non-zero audio
    assert float(np.max(np.abs(np.concatenate(outputs[-2:])))) > 0.05


def test_onnx_fail_closed_on_corrupt_manifest_and_tensor_mismatch(tmp_path: Path):
    eng = OnnxVoiceEngine()

    # Corrupt file -> LOAD_FAILED
    bad = tmp_path / "corrupt.onnx"
    bad.write_bytes(b"not an onnx protobuf")
    _, err = eng.load_model(str(bad))
    assert err is not None and err["code"] == "LOAD_FAILED" and err["muted"] is True
    assert eng.fail_closed is True
    sig = _sine(256)
    assert np.all(eng.process_block(sig)[0] == 0.0)

    # Manifest mismatch -> MANIFEST_MISMATCH
    m_ok = tmp_path / "ok.onnx"
    _make_gain_model(m_ok, [1, None], in_name="audio", out_name="out")
    Path(f"{m_ok}.json").write_text(json.dumps({"input_audio_name": "missing_name"}), encoding="utf-8")
    _, err_m = eng.load_model(str(m_ok))
    assert err_m is not None and err_m["code"] == "MANIFEST_MISMATCH" and err_m["muted"] is True
    assert eng.fail_closed is True
    assert np.all(eng.process_block(sig)[0] == 0.0)

    # Bad tensor rank (4D) -> TENSOR_MISMATCH
    m_4d = tmp_path / "bad_4d.onnx"
    x4 = helper.make_tensor_value_info("x", TensorProto.FLOAT, [1, 1, 1, 256])
    y4 = helper.make_tensor_value_info("y", TensorProto.FLOAT, [1, 1, 1, 256])
    g4 = helper.make_graph([helper.make_node("Identity", ["x"], ["y"])], "g4", [x4], [y4])
    mdl4 = helper.make_model(g4, opset_imports=[helper.make_opsetid("", 17)])
    mdl4.ir_version = 8
    onnx.save(mdl4, str(m_4d))
    _, err_t = eng.load_model(str(m_4d))
    assert err_t is not None and err_t["code"] == "TENSOR_MISMATCH" and err_t["muted"] is True
    assert eng.fail_closed is True


def test_onnx_44100_fixed_block_size_resampling_and_strict_manifest(tmp_path: Path):
    m = tmp_path / "fixed_44k.onnx"
    _make_gain_model(m, [1, 1024], gain=0.5)
    Path(f"{m}.json").write_text(
        json.dumps({"sample_rate": 44100, "block_size": 1024, "input_layout": "[1,T]"}),
        encoding="utf-8",
    )
    eng = OnnxVoiceEngine(pipeline_sample_rate=48000)
    status, err = eng.load_model(str(m))
    assert err is None and status["loaded"] is True
    sig = _sine(256)
    for _ in range(12):
        out, run_err = eng.process_block(sig)
        assert run_err is None
        assert eng.fail_closed is False
        assert np.all(np.isfinite(out))

    # Manifest layout mismatch must fail closed
    Path(f"{m}.json").write_text(
        json.dumps({"input_layout": "[1,1,T]"}),
        encoding="utf-8",
    )
    _, err_layout = eng.load_model(str(m))
    assert err_layout is not None and err_layout["code"] == "MANIFEST_MISMATCH"

    # Manifest static block_size mismatch must fail closed
    Path(f"{m}.json").write_text(
        json.dumps({"block_size": 512}),
        encoding="utf-8",
    )
    _, err_bs = eng.load_model(str(m))
    assert err_bs is not None and err_bs["code"] == "MANIFEST_MISMATCH"


def test_onnx_runtime_nan_triggers_fail_closed_and_sm3_priority(tmp_path: Path):
    m_nan = tmp_path / "nan.onnx"
    _make_nan_model(m_nan)

    errors: list[dict] = []
    tee_blocks: list[np.ndarray] = []
    pipe = AudioPipeline(on_onnx_error=errors.append, audio_tee=tee_blocks.append)
    pipe.config = AudioConfig.from_dict({"preset": "onnx_custom", "onnxModelPath": str(m_nan)})
    status, load_err = pipe.onnx.load_model(str(m_nan))
    assert load_err is None and status["loaded"] is True

    # Zero input produces 0/0 = NaN inside Div node -> fail-closed!
    out = pipe.process_offline_block(np.zeros(256, dtype=np.float32))
    assert np.all(out == 0.0)
    assert pipe.onnx_fail_closed is True
    assert any(e["code"] == "RUNTIME_ERROR" and e["muted"] is True for e in errors)

    # SM-3 guarantee: toggling Soft Mute OFF NEVER leaks raw loud speech while fail-closed!
    pipe.set_muted(False)
    loud = _sine(256)
    leaked = pipe.process_offline_block(loud)
    assert np.all(leaked == 0.0)
    assert np.all(tee_blocks[-1] == 0.0)
    # Meanwhile raw inputDb telemetry remains active
    assert pipe.input_db > -20.0
