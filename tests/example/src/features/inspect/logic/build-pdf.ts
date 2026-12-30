const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 56;
const FONT_SIZE = 10;
const LINE = 14;
const LINES_PER_PAGE = Math.floor((HEIGHT - 2 * MARGIN) / LINE);

/** A PDF string. The built-in font has only the characters of ASCII here; others print as "?". */
const pdfText = (text: string) =>
	`(${text.replace(/[^ -~]/g, "?").replace(/[\\()]/g, (character) => `\\${character}`)})`;

function pageContent(lines: readonly string[]): string {
	const shown = lines.map((line) => `${pdfText(line)} Tj T*`).join("\n");
	return `BT /F1 ${FONT_SIZE} Tf ${LINE} TL ${MARGIN} ${HEIGHT - MARGIN - FONT_SIZE} Td\n${shown}\nET`;
}

/** The text as an A4 PDF, in a fixed-width font that every reader has. */
export function buildPdf(text: string): Uint8Array<ArrayBuffer> {
	const lines = text.replace(/\n$/, "").split("\n");
	const pages = Array.from({ length: Math.ceil(lines.length / LINES_PER_PAGE) }, (_, page) =>
		lines.slice(page * LINES_PER_PAGE, (page + 1) * LINES_PER_PAGE),
	);
	const pageId = (index: number) => 4 + index * 2;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(" ")}] >>`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
		...pages.flatMap((page, index) => {
			const content = pageContent(page);
			return [
				`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(index) + 1} 0 R >>`,
				`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
			];
		}),
	];
	let file = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = file.length;
		file += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
	const size = objects.length + 1;
	file += `xref\n0 ${size}\n0000000000 65535 f \n${table}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`;
	return new TextEncoder().encode(file);
}
