import { type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import { expect } from "vitest";
import type {
	HeadlessFile,
	SlidesInspection,
	SlidesPrinted,
	SlidesSent,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type MadeDeck,
	makeDeck,
	numbers,
	type ShapeSpec,
	type SlideSpec,
	type Slides,
	word,
	writePptx,
} from "./support.ts";

export { compoundStreams, isCompoundFile } from "../../harness/office/compound.ts";
export { expectSettings } from "../../harness/office/session.ts";

// What part A's tests share beyond support.ts: the settings criteria, file.send-to's,
// file.print's and file.inspect's results, the streams of an encrypted file, and a seeded deck
// like extra.pptx.

// Results

/** Sends the presentation as File > Send To does (file.send-to), to the app `app`. */
export async function sendTo(tool: Slides, app: string, as: "pptx" | "pdf"): Promise<SlidesSent> {
	return (await tool.run("file.send-to", { app, as })) as SlidesSent;
}

/** Prints as the Print dialog's Print does (file.print): the name and pages of the PDF that went to the printer. */
export async function printed(
	tool: Slides,
	settings: Readonly<Record<string, unknown>> = {},
): Promise<{ name: string; pdf: PdfSummary }> {
	const sent = (await tool.run("file.print", settings)) as SlidesPrinted;
	const pdf = await pdfSummary(sent.bytes);
	expect(sent.pages, "the pages file.print resolves with").toBe(pdf.pages.length);
	return { name: sent.name, pdf };
}

/** Inspects the presentation as Document Inspector's Inspect does, for every kind (file.inspect). */
export async function inspect(tool: Slides): Promise<SlidesInspection> {
	return (await tool.run("file.inspect")) as SlidesInspection;
}

/** Whether a PDF page's text holds `text`, whatever spaces the page puts between its letters and words. */
export function pageHolds(page: { readonly text: string }, text: string): boolean {
	const squeezed = (value: string) => value.replace(/\s+/g, "");
	return squeezed(page.text).includes(squeezed(text));
}

// A deck like extra.pptx

/** A deck made for the run, shaped like extra.pptx, and how much of each kind Document Inspector finds in it. */
export interface MadeExtra {
	/** The deck it adds to. */
	readonly deck: MadeDeck;
	readonly file: HeadlessFile;
	/** The author, of the document and of every comment. */
	readonly author: string;
	/** The custom XML part's content. */
	readonly customXml: string;
	/** The shapes added to slide 3 after the deck's: those wholly outside the slide, then the hidden ones. */
	readonly offSlide: readonly string[];
	readonly invisible: readonly string[];
	/** Each slide's notes, empty for a slide without notes. */
	readonly notes: readonly string[];
	/** What file.inspect finds in it of each kind but the document properties, of which it finds some. */
	readonly found: Omit<Required<SlidesInspection>, "properties">;
}

/** A shape wholly outside the slide, past one of its four edges. */
function offSlideShape(values: Random, name: string): ShapeSpec {
	const [width, height] = [values.int(40, 160), values.int(30, 120)];
	const side = values.pick(["left", "right", "above", "below"] as const);
	const left = {
		left: -width - values.int(1, 200),
		right: 960 + values.int(1, 200),
		above: values.int(0, 960 - width),
		below: values.int(0, 960 - width),
	}[side];
	const top = {
		left: values.int(0, 540 - height),
		right: values.int(0, 540 - height),
		above: -height - values.int(1, 100),
		below: 540 + values.int(1, 100),
	}[side];
	return { name, left, top, width, height };
}

/** A shape on the slide, hidden as the Selection pane hides it. */
function hiddenShape(values: Random, name: string): ShapeSpec {
	const [width, height] = [values.int(40, 160), values.int(30, 120)];
	const [left, top] = [values.int(0, 960 - width), values.int(0, 540 - height)];
	return { name, left, top, width, height, hidden: true };
}

/**
 * A deck shaped like extra.pptx with what Document Inspector finds drawn from `values`: an author,
 * comments by them, one custom XML part, shapes off the slide and hidden ones on slide 3, and
 * notes on slide 2 and perhaps others; no ink and no hidden slides.
 */
export function makeExtra(values: Random): MadeExtra {
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const taken = [
		...deck.titles,
		deck.subtitle,
		...deck.points,
		deck.notes,
		...deck.shapes.map((shape) => shape.name),
	];
	const named = () => {
		const name = word(values, taken);
		taken.push(name);
		return name;
	};
	const author = named();
	const customXml = `<data>${named().toLowerCase()}</data>`;
	const offSlide = numbers(1, values.int(1, 2)).map(() => named());
	const invisible = numbers(1, values.int(1, 2)).map(() => named());
	const count = deck.titles.length;
	const others = values.shuffle(numbers(1, count).filter((position) => position !== 2));
	const noted = new Set([2, ...others.slice(0, values.int(0, 2))]);
	const comments = numbers(1, values.int(1, 3)).map(() => ({
		slide: values.int(1, count),
		author,
		text: `${named()} ${named().toLowerCase()}`,
	}));
	const slides = deck.spec.slides.map((slide, index): SlideSpec => {
		const notes = noted.has(index + 1) ? (slide.notes ?? `${named()} ${named()}`) : undefined;
		const shapes =
			index === 2
				? [
						...(slide.shapes ?? []),
						...offSlide.map((name) => offSlideShape(values, name)),
						...invisible.map((name) => hiddenShape(values, name)),
					]
				: slide.shapes;
		return { ...slide, ...(notes === undefined ? {} : { notes }), ...(shapes ? { shapes } : {}) };
	});
	const bytes = writePptx({ slides, author, comments, customXml });
	return {
		deck,
		file: { name: `${named().toLowerCase()}.pptx`, bytes },
		author,
		customXml,
		offSlide,
		invisible,
		notes: slides.map((slide) => slide.notes ?? ""),
		found: {
			comments: comments.length,
			customXml: 1,
			invisible: invisible.length,
			offSlide: offSlide.length,
			notes: noted.size,
			ink: 0,
			hiddenSlides: 0,
		},
	};
}
