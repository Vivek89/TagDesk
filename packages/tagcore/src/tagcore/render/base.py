from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Iterable

from ..layout import Bars, Drawing, Text


class Renderer(ABC):
    """Template method: walks a Drawing and hands each primitive to the backend."""

    def page(self, d: Drawing, copies: int = 1) -> None:
        self.start(d, copies)
        for item in d.items:
            if isinstance(item, Text):
                self.text(item)
            else:
                self.bars(item)
        self.finish(d, copies)

    def batch(self, jobs: Iterable[tuple[Drawing, int]]) -> bytes:
        for d, copies in jobs:
            self.page(d, copies)
        return self.result()

    def start(self, d: Drawing, copies: int) -> None: ...
    def finish(self, d: Drawing, copies: int) -> None: ...

    @abstractmethod
    def text(self, t: Text) -> None: ...

    @abstractmethod
    def bars(self, b: Bars) -> None: ...

    @abstractmethod
    def result(self) -> bytes: ...


class DotRenderer(Renderer):
    """Base for raw printer languages, which place everything on whole printer dots."""

    def __init__(self, dpi: int = 203, darkness: int | None = None, speed: int | None = None):
        self.dpi, self.darkness, self.speed = dpi, darkness, speed
        self.out: list[str] = []

    def dots(self, mm: float) -> int:
        return round(mm * self.dpi / 25.4)

    def bar_rects(self, b: Bars) -> Iterable[tuple[int, int, int, int]]:
        """(x, y, w, h) in dots for each bar, snapped so every module is the same width."""
        x0, md = self.dots(b.x), max(1, self.dots(b.module))
        for start, n in b.runs():
            yield x0 + start * md, self.dots(b.y), n * md, self.dots(b.h)
