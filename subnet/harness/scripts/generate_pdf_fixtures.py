"""Writes the PDF toolkit fixtures in product/fixtures/pdf-toolkit/. Run: uv run harness/scripts/generate_pdf_fixtures.py"""

import struct
import zlib
from pathlib import Path

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

OUT = Path(__file__).resolve().parents[3] / "product/fixtures/pdf-toolkit"
FONT = DictionaryObject(
    {
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    }
)


def _page_text(writer: PdfWriter, text: str) -> None:
    page = writer.add_blank_page(612, 792)
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 36 Tf 72 680 Td ({text}) Tj ET".encode())
    page[NameObject("/Contents")] = writer._add_object(stream)
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): FONT})}
    )


def document(name: str, pages: int, bookmarks: bool) -> bytes:
    writer = PdfWriter()
    for number in range(1, pages + 1):
        _page_text(writer, f"{name} page {number}")
        if bookmarks:
            writer.add_outline_item(f"{name} {number}", number - 1)
    writer.add_metadata(
        {"/Title": name, "/Author": "Suite Fixtures", "/Producer": "Suite Fixtures"}
    )
    path = OUT / f"{name.lower()}.pdf"
    with path.open("wb") as handle:
        writer.write(handle)
    return path.read_bytes()


def png(width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        )

    rows = b"".join(b"\x00" + bytes((40, 120, 200)) * width for _ in range(height))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 9))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    alpha = document("Alpha", 3, bookmarks=True)
    document("Beta", 2, bookmarks=True)
    document("Gamma", 1, bookmarks=False)
    (OUT / "broken.pdf").write_bytes(alpha[: len(alpha) // 3])
    (OUT / "notes.txt").write_text("These are notes, not a PDF.\n")
    (OUT / "photo.png").write_bytes(png(400, 300))


if __name__ == "__main__":
    main()
