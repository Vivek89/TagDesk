from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from tagcore import Job
from tagcore.render import DotRenderer


class Sink(Protocol):
    def send(self, data: bytes, title: str) -> None: ...


class Win32Sink:
    """Sends bytes untouched to a Windows printer queue (RAW datatype)."""

    def __init__(self, printer: str):
        self.printer = printer

    def send(self, data: bytes, title: str) -> None:
        import win32print  # Windows only

        handle = win32print.OpenPrinter(self.printer)
        try:
            win32print.StartDocPrinter(handle, 1, (title, None, "RAW"))
            try:
                win32print.StartPagePrinter(handle)
                win32print.WritePrinter(handle, data)
                win32print.EndPagePrinter(handle)
            finally:
                win32print.EndDocPrinter(handle)
        finally:
            win32print.ClosePrinter(handle)


class FileSink:
    """Writes the printer language to a file (tests, or a 'print to file' port)."""

    def __init__(self, path: str | Path):
        self.path = Path(path)

    def send(self, data: bytes, title: str) -> None:
        self.path.write_bytes(data)


class RawRoute:
    """Encodes the whole batch in ZPL/TSPL and sends it as one job; the printer counts copies."""

    def __init__(self, renderer: Callable[[], DotRenderer], sink: Sink):
        self.renderer, self.sink = renderer, sink

    def print(self, jobs: list[Job], report) -> None:
        r = self.renderer()
        for i, (drawing, copies) in enumerate(jobs, 1):
            r.page(drawing, copies)
            if not report(i, len(jobs)):
                return
        self.sink.send(r.result(), "TagDesk")
