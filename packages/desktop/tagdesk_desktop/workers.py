"""Background jobs on the Qt thread pool, so loading and printing never freeze the window."""
from __future__ import annotations

import logging
from collections.abc import Callable

from PySide6.QtCore import QObject, QRunnable, QThreadPool, Signal

log = logging.getLogger(__name__)
_live: set[Task] = set()  # keep Python wrappers alive until their signals fire


class _Signals(QObject):
    done = Signal(object)
    failed = Signal(str)
    progress = Signal(int, int)


class Task(QRunnable):
    """Runs fn(*args) off the UI thread. With progress=True, fn also gets report(done, total) -> keep_going."""

    def __init__(self, fn: Callable, *args, progress: bool = False):
        super().__init__()
        self.fn, self.args, self.with_progress = fn, args, progress
        self.signals = _Signals()
        self.cancelled = False

    def cancel(self) -> None:
        self.cancelled = True

    def _report(self, done: int, total: int) -> bool:
        self.signals.progress.emit(done, total)
        return not self.cancelled

    def run(self) -> None:
        try:
            result = self.fn(*self.args, report=self._report) if self.with_progress else self.fn(*self.args)
        except Exception as e:  # reported to the UI, never crashes the worker
            log.exception("Background task failed")
            self.signals.failed.emit(str(e))
        else:
            self.signals.done.emit(result)
        finally:
            _live.discard(self)


def submit(fn: Callable, *args, on_done: Callable | None = None, on_failed: Callable | None = None,
           progress: bool = False) -> Task:
    task = Task(fn, *args, progress=progress)
    if on_done:
        task.signals.done.connect(on_done)
    if on_failed:
        task.signals.failed.connect(on_failed)
    task.setAutoDelete(False)
    _live.add(task)
    QThreadPool.globalInstance().start(task)
    return task
