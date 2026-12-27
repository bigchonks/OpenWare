import type { Flow, PlacedBox } from "./flow.ts";
import { numberText } from "./number-text.ts";
import { bulletLabel } from "./numbering.ts";
import type { OpenDocument } from "./open-document.ts";
import type { PageNumbers } from "./page-fields.ts";
import { type ChapterNumbers, PLAIN_NUMBERING, separatorText } from "./page-numbering.ts";
import type { TextPage } from "./paginate.ts";
import type { ParagraphBlock } from "./stories.ts";

/** The paragraphs whose first lines are among some boxes, those in tables too, but for header rows that show again. */
function paragraphsStarting(boxes: readonly PlacedBox[]): ParagraphBlock[] {
	return boxes.flatMap(({ box }) => {
		if (box.kind === "row") {
			return box.isRepeat ? [] : box.cells.flatMap((cell) => paragraphsStarting(cell.boxes));
		}
		return box.line.start === 0 ? [box.block] : [];
	});
}

/** The name of the style of the headings that start chapters. */
function chapterStyle({ level }: ChapterNumbers): string {
	return `Heading ${level}`;
}

/** Follows the numbers of the chapters through the pages of a document. */
class ChapterReader {
	private readonly document: OpenDocument;
	private readonly flow: Flow;
	/** The styles that start chapters in any section. */
	private readonly styles: ReadonlySet<string>;
	/** The last number of each style on the pages read so far. */
	private readonly numbers = new Map<string, string>();

	constructor(document: OpenDocument, flow: Flow) {
		this.document = document;
		this.flow = flow;
		const chapters = document.sections.flatMap(({ numbering }) => numbering.chapter ?? []);
		this.styles = new Set(chapters.map(chapterStyle));
	}

	/** Reads the chapters that start on the next page. */
	read({ regions }: TextPage): void {
		if (this.styles.size === 0) return;
		for (const paragraph of regions.flatMap(({ boxes }) => paragraphsStarting(boxes))) {
			const { style } = this.document.looks.paragraph(paragraph);
			if (!this.styles.has(style)) continue;
			const number = this.numberOf(paragraph);
			if (number !== "") this.numbers.set(style, number);
		}
	}

	/** What stands before a page's number: the last chapter's and the separator, or nothing without a numbered chapter. */
	before(chapter: ChapterNumbers | undefined): string {
		if (chapter === undefined) return "";
		const number = this.numbers.get(chapterStyle(chapter));
		return number === undefined ? "" : `${number}${separatorText(chapter.separator)}`;
	}

	/** The number of a paragraph without its full stop, empty for one that has none. */
	private numberOf(paragraph: ParagraphBlock): string {
		const { list } = this.document.looks.paragraph(paragraph);
		const level = list && this.document.looks.lists.levelAt(list);
		if (level === undefined || bulletLabel(level) !== undefined) return "";
		return (this.flow.labelOf(paragraph) ?? "").trim().replace(/\.$/, "");
	}
}

/** What the fields that tell of pages read on each page of a document. */
export function numberPages(
	document: OpenDocument,
	flow: Flow,
	pages: readonly TextPage[],
): PageNumbers[] {
	const chapters = new ChapterReader(document, flow);
	let number = 0;
	return pages.map((page, index) => {
		const { format, start, chapter } =
			document.sections[page.section]?.numbering ?? PLAIN_NUMBERING;
		const isFirst = pages[index - 1]?.section !== page.section;
		number = (isFirst ? start : undefined) ?? number + 1;
		chapters.read(page);
		return {
			...{ page: index + 1, pages: pages.length, number },
			text: `${chapters.before(chapter)}${numberText(number, format)}`,
		};
	});
}
