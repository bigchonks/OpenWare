"""Large PDFs for the merge benchmark, generated on demand so no large binaries live in git."""

from pathlib import Path

from pypdf import PdfWriter


def merge_inputs(target: Path, pages: int = 40) -> Path:
    directory = target / "pdf-toolkit" / "merge"
    directory.mkdir(parents=True, exist_ok=True)
    for name in ("large-a.pdf", "large-b.pdf"):
        path = directory / name
        if not path.is_file():
            writer = PdfWriter()
            for _ in range(pages):
                writer.add_blank_page(612, 792)
            with path.open("wb") as handle:
                writer.write(handle)
    return target
