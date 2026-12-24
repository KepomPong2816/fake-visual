"""Pluggable ONNX Runtime DirectML voice changer engine with strict fail-closed mute (ADR-21/22)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from scipy.signal import resample_poly

from engine.protocol import SAMPLE_RATE, make_onnx_error, make_onnx_status

PREFERRED_PROVIDERS = ["DmlExecutionProvider", "CPUExecutionProvider"]
PITCH_HINT_NAMES = ("pitch", "f0_up_key", "pitch_shift", "f0_shift", "semitones")


def get_preferred_providers() -> list[str]:
    """Return available ONNX Runtime providers ordered DirectML -> CPU."""
    try:
        import onnxruntime as ort

        avail = ort.get_available_providers()
        ordered = [p for p in PREFERRED_PROVIDERS if p in avail]
        return ordered or list(avail)
    except Exception:
        return []


def _is_float_type(type_str: str) -> bool:
    return "float" in type_str.lower()


def _is_audio_shape(shape: list[Any]) -> tuple[bool, str | None]:
    """Accept rank-2 [1, T] or rank-3 [1, 1, T] audio tensors."""
    if len(shape) == 2:
        b = shape[0]
        if b in (1, None, "batch", "B") or isinstance(b, str):
            return True, "[1,T]"
    elif len(shape) == 3:
        b, c = shape[0], shape[1]
        b_ok = b in (1, None, "batch", "B") or isinstance(b, str)
        c_ok = c in (1, None, "channels", "C") or isinstance(c, str)
        if b_ok and c_ok:
            return True, "[1,1,T]"
    return False, None


def _is_scalar_or_1d_shape(shape: list[Any]) -> bool:
    if len(shape) == 0:
        return True
    if len(shape) == 1 and (shape[0] in (1, None) or isinstance(shape[0], str)):
        return True
    return False


class OnnxVoiceEngine:
    """Loads & executes custom .onnx voice models with optional .onnx.json manifest.

    Safety Invariant (ADR-22):
      On ANY load error, manifest mismatch, tensor mismatch, runtime exception,
      or NaN/Inf output, sets `fail_closed = True` and returns zeros forever
      until the user loads a valid model or switches back to a DSP preset.
    """

    def __init__(self, pipeline_sample_rate: int = SAMPLE_RATE) -> None:
        self.pipeline_sample_rate = pipeline_sample_rate
        self.session: Any = None
        self.provider: str | None = None
        self.model_path: str | None = None
        self.manifest_found: bool = False
        self.model_sample_rate: int = pipeline_sample_rate
        self.block_size: int | None = None
        self.input_audio_name: str | None = None
        self.output_audio_name: str | None = None
        self.input_layout: str = "[1,T]"
        self.pitch_input_name: str | None = None
        self.pitch_input_is_int: bool = False
        self.pitch_input_dtype: Any = np.float32
        self.pitch_input_rank: int = 1
        self.pitch_mode: str = "semitones"
        self.normalize: bool = False
        self.input_tensors: list[dict[str, Any]] = []
        self.output_tensors: list[dict[str, Any]] = []
        self.fail_closed: bool = False
        self.last_error: dict[str, Any] | None = None
        self._in_fifo = np.zeros(0, dtype=np.float32)
        self._out_fifo = np.zeros(0, dtype=np.float32)

    def unload(self) -> None:
        self.session = None
        self.provider = None
        self.model_path = None
        self.manifest_found = False
        self.model_sample_rate = self.pipeline_sample_rate
        self.block_size = None
        self.input_audio_name = None
        self.output_audio_name = None
        self.input_layout = "[1,T]"
        self.pitch_input_name = None
        self.pitch_mode = "semitones"
        self.normalize = False
        self.input_tensors = []
        self.output_tensors = []
        self.fail_closed = False
        self.last_error = None
        self._in_fifo = np.zeros(0, dtype=np.float32)
        self._out_fifo = np.zeros(0, dtype=np.float32)

    def _fail(self, code: str, message: str) -> tuple[dict[str, Any], dict[str, Any]]:
        self.session = None
        self.fail_closed = True
        err = make_onnx_error(code, message)
        self.last_error = err
        return self.get_status(), err

    def get_status(self) -> dict[str, Any]:
        return make_onnx_status(
            loaded=self.session is not None and not self.fail_closed,
            provider=self.provider,
            model_path=self.model_path,
            manifest_found=self.manifest_found,
            sample_rate=self.model_sample_rate if self.session is not None else None,
            block_size=self.block_size,
            input_tensors=self.input_tensors,
            output_tensors=self.output_tensors,
        )

    def load_model(self, model_path: str) -> tuple[dict[str, Any], dict[str, Any] | None]:
        self.unload()
        self.model_path = model_path
        path = Path(model_path)

        if not path.is_file():
            return self._fail("LOAD_FAILED", f"Model file not found: {model_path}")

        try:
            import onnxruntime as ort

            providers = get_preferred_providers() or ["CPUExecutionProvider"]
            self.session = ort.InferenceSession(str(path), providers=providers)
            active_providers = self.session.get_providers()
            self.provider = active_providers[0] if active_providers else "CPUExecutionProvider"
        except Exception as exc:
            return self._fail("LOAD_FAILED", f"Failed to load ONNX session: {exc}")

        inputs = list(self.session.get_inputs())
        outputs = list(self.session.get_outputs())
        self.input_tensors = [
            {"name": i.name, "shape": list(i.shape), "dtype": str(i.type)} for i in inputs
        ]
        self.output_tensors = [
            {"name": o.name, "shape": list(o.shape), "dtype": str(o.type)} for o in outputs
        ]

        inputs_by_name = {i.name: i for i in inputs}
        outputs_by_name = {o.name: o for o in outputs}

        # Optional sidecar manifest: <model>.onnx.json
        manifest_path = Path(f"{model_path}.json")
        manifest: dict[str, Any] = {}
        if manifest_path.is_file():
            self.manifest_found = True
            try:
                raw_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                if not isinstance(raw_manifest, dict):
                    raise ValueError("Manifest root must be a JSON object")
                manifest = raw_manifest
            except Exception as exc:
                return self._fail("MANIFEST_MISMATCH", f"Invalid .onnx.json manifest: {exc}")

            if "sample_rate" in manifest:
                sr = manifest["sample_rate"]
                if not isinstance(sr, int) or isinstance(sr, bool) or not (8000 <= sr <= 96000):
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest sample_rate must be integer 8000..96000, got {sr!r}",
                    )
                self.model_sample_rate = sr

            if "block_size" in manifest:
                bs = manifest["block_size"]
                if not isinstance(bs, int) or isinstance(bs, bool) or not (128 <= bs <= 16384):
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest block_size must be integer 128..16384, got {bs!r}",
                    )
                self.block_size = bs

            if "input_layout" in manifest:
                layout = manifest["input_layout"]
                if layout not in ("[1,T]", "[1,1,T]"):
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest input_layout must be '[1,T]' or '[1,1,T]', got {layout!r}",
                    )
                self.input_layout = layout

            if "pitch_mode" in manifest:
                pm = manifest["pitch_mode"]
                if pm not in ("semitones", "ratio"):
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest pitch_mode must be 'semitones' or 'ratio', got {pm!r}",
                    )
                self.pitch_mode = pm

            if "normalize" in manifest:
                if not isinstance(manifest["normalize"], bool):
                    return self._fail("MANIFEST_MISMATCH", "Manifest normalize must be boolean")
                self.normalize = manifest["normalize"]

            if "input_audio_name" in manifest:
                name = manifest["input_audio_name"]
                if name not in inputs_by_name:
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest input_audio_name {name!r} not found in model inputs",
                    )
                self.input_audio_name = name

            if "output_audio_name" in manifest:
                name = manifest["output_audio_name"]
                if name not in outputs_by_name:
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest output_audio_name {name!r} not found in model outputs",
                    )
                self.output_audio_name = name

            if "pitch_input_name" in manifest and manifest["pitch_input_name"] is not None:
                pname = manifest["pitch_input_name"]
                if pname not in inputs_by_name:
                    return self._fail(
                        "MANIFEST_MISMATCH",
                        f"Manifest pitch_input_name {pname!r} not found in model inputs",
                    )
                self.pitch_input_name = pname

        # Resolve / validate audio input tensor
        audio_in = inputs_by_name.get(self.input_audio_name) if self.input_audio_name else None
        if audio_in is None:
            for cand in inputs:
                ok_shape, _ = _is_audio_shape(list(cand.shape))
                if ok_shape and _is_float_type(str(cand.type)):
                    audio_in = cand
                    break
        if audio_in is None:
            return self._fail(
                "TENSOR_MISMATCH",
                "No float32 audio input tensor matching [1, T] or [1, 1, T] found.",
            )

        ok_in_shape, inferred_layout = _is_audio_shape(list(audio_in.shape))
        if not ok_in_shape or not _is_float_type(str(audio_in.type)):
            return self._fail(
                "TENSOR_MISMATCH",
                f"Input tensor {audio_in.name!r} ({audio_in.type}, {audio_in.shape}) is not float32 [1,T]/[1,1,T].",
            )
        self.input_audio_name = audio_in.name
        if "input_layout" in manifest:
            if inferred_layout and self.input_layout != inferred_layout:
                return self._fail(
                    "MANIFEST_MISMATCH",
                    f"Manifest input_layout {self.input_layout!r} does not match model layout {inferred_layout!r}",
                )
        elif inferred_layout:
            self.input_layout = inferred_layout

        # Infer/validate fixed block size against static last tensor dimension
        last_dim = audio_in.shape[-1] if audio_in.shape else None
        if isinstance(last_dim, int) and 128 <= last_dim <= 16384:
            if self.block_size is None:
                self.block_size = last_dim
            elif "block_size" in manifest and self.block_size != last_dim:
                return self._fail(
                    "MANIFEST_MISMATCH",
                    f"Manifest block_size {self.block_size} does not match static model dimension {last_dim}",
                )

        # Resolve / validate audio output tensor
        audio_out = outputs_by_name.get(self.output_audio_name) if self.output_audio_name else None
        if audio_out is None:
            for cand in outputs:
                ok_shape, _ = _is_audio_shape(list(cand.shape))
                if ok_shape and _is_float_type(str(cand.type)):
                    audio_out = cand
                    break
        if audio_out is None:
            return self._fail(
                "TENSOR_MISMATCH",
                "No float32 audio output tensor matching [1, T] or [1, 1, T] found.",
            )
        ok_out_shape, _ = _is_audio_shape(list(audio_out.shape))
        if not ok_out_shape or not _is_float_type(str(audio_out.type)):
            return self._fail(
                "TENSOR_MISMATCH",
                f"Output tensor {audio_out.name!r} ({audio_out.type}, {audio_out.shape}) is not float32 [1,T]/[1,1,T].",
            )
        self.output_audio_name = audio_out.name

        # Auto-match / validate optional pitch input
        pitch_in = inputs_by_name.get(self.pitch_input_name) if self.pitch_input_name else None
        if "pitch_input_name" in manifest and manifest["pitch_input_name"] is not None:
            if pitch_in is None or pitch_in.name == self.input_audio_name:
                return self._fail(
                    "MANIFEST_MISMATCH",
                    f"Manifest pitch_input_name {manifest['pitch_input_name']!r} conflicts with audio input.",
                )
            if not _is_scalar_or_1d_shape(list(pitch_in.shape)):
                return self._fail(
                    "MANIFEST_MISMATCH",
                    f"Manifest pitch_input_name {pitch_in.name!r} must be scalar or 1D, got {pitch_in.shape}",
                )
        if pitch_in is None:
            for cand in inputs:
                if cand.name == self.input_audio_name:
                    continue
                if any(h in cand.name.lower() for h in PITCH_HINT_NAMES) and _is_scalar_or_1d_shape(
                    list(cand.shape)
                ):
                    pitch_in = cand
                    break
        if pitch_in is not None:
            self.pitch_input_name = pitch_in.name
            t_lower = str(pitch_in.type).lower()
            self.pitch_input_is_int = "int" in t_lower
            if "int32" in t_lower:
                self.pitch_input_dtype = np.int32
            elif "int" in t_lower:
                self.pitch_input_dtype = np.int64
            else:
                self.pitch_input_dtype = np.float32
            self.pitch_input_rank = len(list(pitch_in.shape))

        self.fail_closed = False
        self.last_error = None
        return self.get_status(), None

    def _run_chunk(self, chunk: np.ndarray, pitch_semitones: float) -> np.ndarray:
        if self.session is None or not self.input_audio_name or not self.output_audio_name:
            self.fail_closed = True
            raise RuntimeError("ONNX session is not initialized.")

        # Optional resampling into model sample rate
        if self.model_sample_rate != self.pipeline_sample_rate:
            g = math.gcd(self.model_sample_rate, self.pipeline_sample_rate)
            up = self.model_sample_rate // g
            down = self.pipeline_sample_rate // g
            model_in = resample_poly(chunk, up, down).astype(np.float32, copy=False)
        else:
            model_in = chunk.astype(np.float32, copy=False)

        # Normalize fixed block_size length after resampling (fixes 44100 Hz 1025 != 1024 mismatch)
        if self.block_size is not None and model_in.shape[0] != self.block_size:
            if model_in.shape[0] > self.block_size:
                model_in = model_in[: self.block_size]
            else:
                padded_in = np.zeros(self.block_size, dtype=np.float32)
                padded_in[: model_in.shape[0]] = model_in
                model_in = padded_in

        if self.input_layout == "[1,1,T]":
            feed_audio = model_in.reshape(1, 1, -1)
        else:
            feed_audio = model_in.reshape(1, -1)

        feed: dict[str, Any] = {self.input_audio_name: feed_audio}

        if self.pitch_input_name:
            val = (
                2.0 ** (pitch_semitones / 12.0)
                if self.pitch_mode == "ratio"
                else float(pitch_semitones)
            )
            dtype = self.pitch_input_dtype
            if self.pitch_input_rank == 0:
                feed[self.pitch_input_name] = np.array(val, dtype=dtype)
            else:
                feed[self.pitch_input_name] = np.array([val], dtype=dtype)

        results = self.session.run([self.output_audio_name], feed)
        raw_out = np.asarray(results[0], dtype=np.float32).reshape(-1)
        if not np.all(np.isfinite(raw_out)):
            raise ValueError("ONNX model produced NaN or Inf output")

        if self.normalize:
            peak = float(np.max(np.abs(raw_out))) if raw_out.size else 0.0
            if peak > 1e-6:
                raw_out = raw_out * (0.9 / peak)

        # Resample back to pipeline sample rate if needed
        if self.model_sample_rate != self.pipeline_sample_rate:
            g = math.gcd(self.model_sample_rate, self.pipeline_sample_rate)
            up = self.pipeline_sample_rate // g
            down = self.model_sample_rate // g
            out = resample_poly(raw_out, up, down).astype(np.float32, copy=False)
        else:
            out = raw_out

        # Guarantee exact length matching chunk
        if out.shape[0] > chunk.shape[0]:
            out = out[: chunk.shape[0]]
        elif out.shape[0] < chunk.shape[0]:
            padded = np.zeros(chunk.shape[0], dtype=np.float32)
            padded[: out.shape[0]] = out
            out = padded
        return out

    def process_block(
        self, block: np.ndarray, pitch_semitones: float = 0.0
    ) -> tuple[np.ndarray, dict[str, Any] | None]:
        """Run ONNX inference; fail-closed to exact silence on any error."""
        n = block.shape[0]
        zeros = np.zeros(n, dtype=np.float32)
        if self.fail_closed or self.session is None:
            return zeros, None

        try:
            # Convert fixed model block size into pipeline sample count
            if self.block_size is None:
                out = self._run_chunk(block, pitch_semitones)
                return out, None

            target_pipeline_chunk = max(
                1,
                int(round(self.block_size * (self.pipeline_sample_rate / self.model_sample_rate))),
            )
            if target_pipeline_chunk == n and self._in_fifo.size == 0 and self._out_fifo.size == 0:
                return self._run_chunk(block, pitch_semitones), None

            self._in_fifo = np.concatenate((self._in_fifo, block.astype(np.float32, copy=False)))
            while self._in_fifo.size >= target_pipeline_chunk:
                chunk = self._in_fifo[:target_pipeline_chunk]
                self._in_fifo = self._in_fifo[target_pipeline_chunk:]
                processed = self._run_chunk(chunk, pitch_semitones)
                self._out_fifo = np.concatenate((self._out_fifo, processed))

            if self._out_fifo.size >= n:
                out = self._out_fifo[:n]
                self._out_fifo = self._out_fifo[n:]
                return out, None

            # Initial prime latency before first full chunk is filled -> silence (never raw!)
            return zeros, None
        except Exception as exc:
            self.fail_closed = True
            self.session = None
            err = make_onnx_error("RUNTIME_ERROR", f"ONNX runtime failure: {exc}")
            self.last_error = err
            return zeros, err
