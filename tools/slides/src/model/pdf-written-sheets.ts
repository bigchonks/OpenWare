import { language } from "@openware/tool-sdk/text";
import { t } from "../text.ts";
import type { CommentThread } from "./comment-threads.ts";
import { moved } from "./matrix.ts";
import { outlineLines } from "./outline-lines.ts";
import type { Sheet, SheetSize } from "./pdf-sheet.ts";
import { drawLines } from "./pdf-text.ts";
import { ownText, plainParagraph } from "./plain-paragraph.ts";
import type { DrawnSlide } from "./presentation.ts";
import { type LaidLine, type LayoutParagraph, layOutText } from "./text-layout.ts";

/** The room left free on each side of a page of text, in points. */
const MARGIN = 48;

/** The colour of what matters less, such as a comment's date. */
const MUTED = "#595959";

/** The sizes of text and the room between its parts, in points. */
const TEXT_SIZE = 12;
const TITLE_SIZE = 14;
const DETAIL_SIZE = 10;
const PART_SPACE = 14;
const LINE_SPACE = 4;
const LEVEL_INDENT = 18;

/** How far a slide's title in the outline hangs after its number. */
const NUMBER_ROOM = 30;

/** Lines that fit on one page, with the place in the text where the page starts. */
interface PageLines {
	readonly top: number;
	readonly lines: LaidLine[];
}

/** Shares the lines of a text out over pages with `room` points of height. */
function pagesOf(lines: readonly LaidLine[], room: number): PageLines[] {
	const pages: PageLines[] = [];
	for (const line of lines) {
		const page = pages.at(-1);
		if (page === undefined || line.bottom - page.top > room)
			pages.push({ top: line.top, lines: [line] });
		else page.lines.push(line);
	}
	return pages;
}

/** Pages of text, as many as it takes. */
async function writtenSheets(
	paragraphs: readonly LayoutParagraph[],
	size: SheetSize,
): Promise<Omit<Sheet, "slides">[]> {
	const { lines } = await layOutText(ownText(paragraphs), size.width - 2 * MARGIN);
	return pagesOf(lines, size.height - 2 * MARGIN).map((page) => ({
		size,
		draw: async (canvas) => {
			canvas.transform(moved(MARGIN, MARGIN - page.top));
			await drawLines(canvas, page.lines, "P");
		},
	}));
}

/** A slide's title and body text, as the Outline lists them. */
function outlineParagraphs(slide: DrawnSlide, position: number): LayoutParagraph[] {
	const title = plainParagraph(slide.title, {
		size: TITLE_SIZE,
		isBold: true,
		label: String(position),
		hanging: NUMBER_ROOM,
		spaceBefore: PART_SPACE,
	});
	const lines = outlineLines(slide.objects).map(({ text, level }) =>
		plainParagraph(text, {
			size: TEXT_SIZE,
			marginLeft: NUMBER_ROOM + (level - 1) * LEVEL_INDENT,
			spaceBefore: LINE_SPACE,
		}),
	);
	return [title, ...lines];
}

/** The outline of slides, each with its position in the presentation. The comments of all of them follow its last page. */
export async function outlineSheets(
	slides: readonly { readonly slide: DrawnSlide; readonly position: number }[],
	size: SheetSize,
): Promise<Sheet[]> {
	const paragraphs = slides.flatMap(({ slide, position }) => outlineParagraphs(slide, position));
	const sheets = await writtenSheets(paragraphs, size);
	return sheets.map((sheet, index) => ({
		...sheet,
		slides: index === sheets.length - 1 ? slides.map(({ slide }) => slide) : [],
	}));
}

/** When a comment was posted, as the person's language writes it, or empty where the file gives no date. */
function writtenDate(date: string): string {
	const time = new Date(date);
	if (Number.isNaN(time.getTime())) return "";
	return time.toLocaleString(language(), { dateStyle: "medium", timeStyle: "short" });
}

/** A comment's author, date and text. */
function commentParagraphs(
	{ author, date, text }: Pick<CommentThread, "author" | "date" | "text">,
	marginLeft: number,
): LayoutParagraph[] {
	const style = { size: TEXT_SIZE, marginLeft };
	const posted = writtenDate(date);
	const detail = { size: DETAIL_SIZE, colour: MUTED, marginLeft };
	return [
		plainParagraph(author, { ...style, isBold: true, spaceBefore: PART_SPACE }),
		...(posted === "" ? [] : [plainParagraph(posted, detail)]),
		...text.split("\n").map((line) => plainParagraph(line, { ...style, spaceBefore: LINE_SPACE })),
	];
}

/** The pages that list a slide's comment threads, each with its replies. */
export async function commentSheets(
	threads: readonly CommentThread[],
	position: number,
	size: SheetSize,
): Promise<Sheet[]> {
	const heading = plainParagraph(t("export-pdf.comments-on", { number: position }), {
		size: TITLE_SIZE,
		isBold: true,
	});
	const listed = threads.flatMap((thread) => [
		...commentParagraphs(thread, 0),
		...thread.replies.flatMap((reply) => commentParagraphs(reply, LEVEL_INDENT)),
	]);
	const sheets = await writtenSheets([heading, ...listed], size);
	return sheets.map((sheet) => ({ ...sheet, slides: [] }));
}
