# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller --onedir spec for Fake Visual Studio Python 3.11 sidecar.

Invariants:
  - upx=False (prevents corrupting DirectML / PortAudio / VC++ DLLs)
  - console=True (Electron spawns with windowsHide: true and reads stdout ready JSON)
  - collect_all for onnxruntime, pyvirtualcam, and _sounddevice_data
"""

import platform
from pathlib import Path
from PyInstaller.utils.hooks import collect_all

ROOT = Path(SPECPATH).parent

datas = []
binaries = []
hiddenimports = [
    "engine",
    "engine.protocol",
    "engine.dsp_processor",
    "engine.onnx_engine",
    "engine.audio_pipeline",
    "engine.device_discovery",
    "engine.virtual_cam",
    "engine.broadcast_encoder",
    "engine.ipc_server",
    "scipy.signal",
    "scipy.special._ufuncs_cxx",
    "websockets.asyncio.server",
    "websockets.asyncio.client",
    "websockets.legacy.server",
]

for pkg in ("onnxruntime", "_sounddevice_data"):
    pkg_datas, pkg_binaries, pkg_hidden = collect_all(pkg)
    datas += pkg_datas
    binaries += pkg_binaries
    hiddenimports += pkg_hidden

# pyvirtualcam has no prebuilt win_arm64 wheel; require it on x64 and allow missing on ARM64 only (BUG-58)
_IS_ARM64 = platform.machine().lower() in ("arm64", "aarch64")
try:
    pkg_datas, pkg_binaries, pkg_hidden = collect_all("pyvirtualcam")
    datas += pkg_datas
    binaries += pkg_binaries
    hiddenimports += pkg_hidden
except Exception:
    if not _IS_ARM64:
        raise

a = Analysis(
    [str(ROOT / "engine" / "main.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "matplotlib", "pytest", "onnx"],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="fake-visual-engine",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="fake-visual-engine",
)
