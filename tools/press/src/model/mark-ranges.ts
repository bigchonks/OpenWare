import type { PressPlace } from "@openware/tool-sdk/headless";
import { readInline, spansWithin } from "./inline.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";
import { childElements, type XmlElement } from "./xml.ts";

/** A stretch of a text between two marks that share an id. */
export interface MarkedRange {
	/** The element that starts it, or that stands for it alone. */
	readonly mark: XmlElement;
	readonly start: PressPlace;
	readonly end: PressPlace;
}

/** The names of the elements that mark a kind of range. */
export interface MarkNames {
	readonly start: string;
	readonly end: string;
	/** An element that marks a place alone where no range has its id. */
	readonly point?: string;
}

/** A range while its text is read. */
interface Reading {
	readonly mark: XmlElement;
	start?: PressPlace;
	end?: PressPlace;
}

function placeIn({ story, number }: ParagraphBlock, offset: number): PressPlace {
	return { in: story.where, paragraph: number, offset };
}

/** Reads the marked ranges of a text. One that starts between two paragraphs starts at the second of them. */
class MarkReader {
	private readonly names: MarkNames;
	private readonly blocks: ReadonlyMap<XmlElement, ParagraphBlock>;
	private readonly byId = new Map<string, Reading>();
	private readonly read: Reading[] = [];
	private last: PressPlace | undefined;

	constructor(story: Story, names: MarkNames) {
		this.names = names;
		this.blocks = new Map(paragraphsWithin(story).map((block) => [block.element, block]));
	}

	readFrom(holder: XmlElement | undefined): MarkedRange[] {
		this.walk(holder);
		return this.read.flatMap(({ mark, start, end }) =>
			start === undefined ? [] : [{ mark, start, end: end ?? start }],
		);
	}

	private walk(parent: XmlElement | undefined): void {
		for (const child of childElements(parent)) {
			const block = this.blocks.get(child);
			if (block !== undefined) this.paragraph(block);
			else if (this.isRangeMark(child)) this.mark(child, undefined);
			else if (child.name !== "mc:Fallback") this.walk(child);
		}
	}

	private isRangeMark({ name }: XmlElement): boolean {
		return name === this.names.start || name === this.names.end;
	}

	private paragraph(block: ParagraphBlock): void {
		const start = placeIn(block, 0);
		for (const waiting of this.read) waiting.start ??= start;
		for (const span of spansWithin(readInline(block.element).spans)) {
			this.mark(span.element, placeIn(block, span.start));
		}
		this.last = placeIn(block, readInline(block.element).text.length);
	}

	private mark(element: XmlElement, place: PressPlace | undefined): void {
		const id = element.attributes["w:id"] ?? "";
		const isPoint = element.name === this.names.point && !this.byId.has(id);
		if (element.name === this.names.start || isPoint) this.begin(id, element, place);
		else if (element.name === this.names.end) this.finish(id, place ?? this.last);
	}

	private begin(id: string, mark: XmlElement, start: PressPlace | undefined): void {
		const started: Reading = start === undefined ? { mark } : { mark, start };
		this.byId.set(id, started);
		this.read.push(started);
	}

	private finish(id: string, end: PressPlace | undefined): void {
		const ended = this.byId.get(id);
		if (ended?.start !== undefined && end !== undefined) ended.end = end;
	}
}

/** The ranges that marks of some names make in a text, in the order they start in. */
export function markedRanges(story: Story, names: MarkNames): MarkedRange[] {
	return new MarkReader(story, names).readFrom(story.trail.at(-1));
}
