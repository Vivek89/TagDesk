# One-folder build (starts faster and trips fewer antivirus heuristics than one-file).
#   uv run --group build pyinstaller packages/desktop/installer/tagdesk.spec --noconfirm
import os
from PyInstaller.utils.hooks import collect_data_files

here = SPECPATH
a = Analysis(
    [os.path.join(here, "launch.py")],
    datas=collect_data_files("reportlab"),
    hiddenimports=["win32print", "PySide6.QtSvg"],
    excludes=["tkinter"],
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="TagDesk", console=False)
coll = COLLECT(exe, a.binaries, a.datas, name="TagDesk")
