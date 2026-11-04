import io
import struct
import zipfile
from pathlib import Path
from typing import Any

from pypdf import PdfReader
from pypdf.errors import PyPdfError

TEXT_LIMIT = 400


def _outline(items: list[Any], reader: PdfReader) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for item in items:
        if isinstance(item, list):
            if result:
                result[-1]["children"] = _outline(item, reader)
            continue
        try:
            number = reader.get_destination_page_number(item)
        except (PyPdfError, ValueError, KeyError, TypeError):
            number = None
        page = number + 1 if number is not None else None
        result.append({"title": str(item.title), "page": page})
    return result


def pdf_summary(data: bytes) -> dict[str, Any]:
    try:
        reader = PdfReader(io.BytesIO(data))
        pages = [
            {
                "number": index + 1,
                "text": (page.extract_text() or "").strip()[:TEXT_LIMIT],
                "rotation": page.rotation % 360,
                "width": round(float(page.mediabox.width)),
                "height": round(float(page.mediabox.height)),
            }
            for index, page in enumerate(reader.pages)
        ]
        metadata: dict[str, Any] = dict(reader.metadata or {})
        return {
            "type": "pdf",
            "page_count": len(pages),
            "title": metadata.get("/Title"),
            "author": metadata.get("/Author"),
            "bookmarks": _outline(reader.outline, reader),
            "pages": pages,
        }
    except (PyPdfError, ValueError, KeyError, TypeError, OSError) as error:
        return {"type": "pdf", "error": f"Cannot read this PDF: {error}"}


def _image_size(data: bytes) -> tuple[int, int] | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        width, height = struct.unpack(">II", data[16:24])
        return int(width), int(height)
    return None


def describe(data: bytes, name: str) -> dict[str, Any]:
    """A summary of a downloaded file that a model can read: pages and text for PDFs, entries for ZIPs."""
    base: dict[str, Any] = {"name": name, "bytes": len(data)}
    if data.startswith(b"%PDF"):
        return base | pdf_summary(data)
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = [
                    describe(archive.read(info), info.filename) for info in archive.infolist()[:50]
                ]
            return base | {"type": "zip", "entries": entries}
        except zipfile.BadZipFile as error:
            return base | {"type": "zip", "error": str(error)}
    size = _image_size(data)
    if size is not None:
        return base | {"type": "png", "width": size[0], "height": size[1]}
    try:
        return base | {"type": "text", "text": data.decode("utf-8")[:2000]}
    except UnicodeDecodeError:
        return base | {"type": "binary"}


def describe_path(path: Path) -> dict[str, Any]:
    return describe(path.read_bytes(), path.name)
