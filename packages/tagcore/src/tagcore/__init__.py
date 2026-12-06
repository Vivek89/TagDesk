"""tagcore: the TagDesk engine shared by the web and desktop apps."""
from .barcode import BarcodeError, code128
from .batch import Batch, Job, Row, Summary
from .importers import Table, load, save
from .layout import Bars, Drawing, Text, layout
from .models import (
    BARCODE, CARE, COMPANY, PRESETS, SPECIAL_SECTIONS, Align, ColumnSet, Company, Design, Field,
    FieldType, Issue, Level, Orientation, Section, Slot, Template,
)
from .render import RAW_RENDERERS, PdfRenderer, Renderer, SvgRenderer, TsplRenderer, ZplRenderer, to_svg
from .validate import RULES, validate

__version__ = "0.1.0"
