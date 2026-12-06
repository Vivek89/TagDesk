from .base import DotRenderer, Renderer
from .pdf import PdfRenderer
from .svg import SvgRenderer, to_svg
from .tspl import TsplRenderer
from .zpl import ZplRenderer

RAW_RENDERERS: dict[str, type[DotRenderer]] = {"zpl": ZplRenderer, "tspl": TsplRenderer}

__all__ = ["RAW_RENDERERS", "DotRenderer", "PdfRenderer", "Renderer", "SvgRenderer", "TsplRenderer", "ZplRenderer", "to_svg"]
