import type { PressPage } from "@openware/tool-sdk/headless";
import type { Drawing } from "./drawing.ts";
import { headerAround } from "./edited-header.ts";
import type { LaidPage, Layout, PlacedLine, PlacedObject } from "./layout.ts";
import type { Line } from "./lines.ts";
import type { LookedPiece } from "./looks.ts";
import { PAGE_SIDES } from "./page-borders.ts";
import { type PageNumbers, pageFieldText } from "./page-fields.ts";
import { objectAround } from "./places.ts";
import type { ParagraphBlock } from "./stories.ts";

/** The part of a piece of text that a line shows, a field that tells of pages reading as it does on that page. */
function shownPart(piece: LookedPiece, { start, end }: Line, numbers?: PageNumbers): string {
	const field = pageFieldText(piece, numbers);
	if (field !== undefined) return start <= piece.start && piece.start < end ? field : "";
	return piece.text.slice(Math.max(0, start - piece.start), Math.max(0, end - piece.start));
}

/** The text of a page's lines, "\n" between paragraphs, without breaks and the hidden text that does not show. */
function textOf(layout: Layout, lines: readonly PlacedLine[], numbers?: PageNumbers): string {
	const parts: string[] = [];
	let block: ParagraphBlock | undefined;
	for (const { box } of lines) {
		const { pieces } = layout.document.looks.paragraph(box.block);
		const text = pieces
			.filter((piece) => !piece.look.hidden || layout.marks.hidden)
			.map((piece) => shownPart(piece, box.line, numbers))
			.join("")
			.replaceAll("\f", "");
		if (block === box.block) parts[parts.length - 1] += text;
		else parts.push(text);
		({ block } = box);
	}
	return parts.join("\n");
}

/** The objects with text in an object, itself among them. */
function withText(drawing: Drawing): Drawing[] {
	const inside = drawing.children.flatMap(withText);
	return drawing.text === undefined ? inside : [drawing, ...inside];
}

/** The objects with text in the header and footer of a page, as they read there. */
function headerObjects(layout: Layout, { objects }: LaidPage, numbers: PageNumbers) {
	const isInHeader = ({ anchored }: PlacedObject) =>
		headerAround(layout.document, anchored.paragraph.story.where) !== undefined;
	return objects.filter(isInHeader).flatMap(({ drawing, lines }) =>
		withText(drawing).map(({ name }) => {
			const own = lines.filter(({ box }) => objectAround(box.block.story.where) === name);
			return { name, text: textOf(layout, own, numbers) };
		}),
	);
}

/** The border of a page as the state tells it: its first side stands for all of them. */
function borderState({ border }: LaidPage): PressPage["border"] {
	if (border === null) return null;
	const sides = PAGE_SIDES.filter((side) => border.sides[side] !== undefined);
	const [first] = sides.map((side) => border.sides[side]);
	return { sides, art: first?.art ?? null, width: first?.lineWidth ?? 0 };
}

/** The watermark of a page as the state tells it. */
function watermarkState({ watermark }: LaidPage): PressPage["watermark"] {
	if (watermark === null) return null;
	const { look, width, height } = watermark;
	return look.kind === "text" ? look : { kind: "picture", width, height, washout: look.washout };
}

type PageState = Pick<
	PressPage,
	| "section"
	| "width"
	| "height"
	| "margins"
	| "text"
	| "header"
	| "footer"
	| "headerObjects"
	| "border"
	| "watermark"
>;

/** The pages as the state tells them. */
export function pageStates(layout: Layout): PageState[] {
	return layout.pages.map((laid, page) => {
		const { section, width, height, pageMargins, body, header, footer } = laid;
		const numbers = layout.numbersOn(page);
		return {
			...{ section, width, height, margins: pageMargins },
			text: textOf(layout, body.lines),
			header: textOf(layout, header.lines, numbers),
			footer: textOf(layout, footer.lines, numbers),
			headerObjects: headerObjects(layout, laid, numbers),
			border: borderState(laid),
			watermark: watermarkState(laid),
		};
	});
}
