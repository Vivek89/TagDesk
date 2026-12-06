"""Printing routes (strategy pattern): the Windows driver, or raw ZPL/TSPL bytes."""
from __future__ import annotations

from collections.abc import Callable
from enum import StrEnum
from typing import Protocol

from pydantic import BaseModel
from PySide6.QtPrintSupport import QPrinterInfo

from tagcore import RAW_RENDERERS, Job

Report = Callable[[int, int], bool]  # (done, total) -> keep going?


class Route(StrEnum):
    DRIVER = "driver"
    ZPL = "zpl"
    TSPL = "tspl"


class PrintSettings(BaseModel):
    printer: str = ""  # empty = Windows default
    route: Route = Route.DRIVER
    dpi: int = 300
    darkness: int | None = None  # raw routes only
    speed: int | None = None


class PrintRoute(Protocol):
    def print(self, jobs: list[Job], report: Report) -> None: ...


def make_route(s: PrintSettings) -> PrintRoute:
    from .driver_print import DriverRoute
    from .raw_print import RawRoute, Win32Sink

    if s.route == Route.DRIVER:
        return DriverRoute(s.printer)
    renderer = RAW_RENDERERS[s.route.value]
    return RawRoute(lambda: renderer(s.dpi, s.darkness, s.speed), Win32Sink(s.printer or default_printer()))


def printer_names() -> list[str]:
    return QPrinterInfo.availablePrinterNames()


def default_printer() -> str:
    return QPrinterInfo.defaultPrinterName()
