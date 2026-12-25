const REFERENCES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

/** Text as web content for other apps, a paragraph for each line, with a mark on it that tells one copy from another. */
export function linesHtml(text: string, mark: string): string {
	const written = text.replace(/[&<>]/g, (sign) => REFERENCES[sign] ?? sign);
	const paragraphs = written.split("\n").map((line) => `<p>${line}</p>`);
	return `<div data-press-copy="${mark}">${paragraphs.join("")}</div>`;
}
