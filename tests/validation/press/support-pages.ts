import { type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import { expect } from "vitest";
import type {
	HeadlessFile,
	PressIn,
	PressMargins,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectNear } from "../../harness/office/session.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type DocSpec,
	type Docx,
	type DocxField,
	type DocxSection,
	type HeaderSpec,
	type MadeDocument,
	makeLine,
	type PageSpec,
	type Press,
	TOLERANCE,
	word,
	writeDocx,
} from "./support.ts";

// What the tests of pages, headers, page numbers and views share.

/** The primary header or footer of a section, as text.place's `in` names it. */
export const headerOf = (section = 1): PressIn => ({ header: "primary", section });
export const footerOf = (section = 1): PressIn => ({ footer: "primary", section });

/** A file of the run's own, written from `spec` and named after a made-up word. */
export function fileOf(values: Random, spec: DocSpec): HeadlessFile {
	return { name: `${word(values).toLowerCase()}.docx`, bytes: writeDocx(spec) };
}

/** A line like fox.docx's with section breaks before some of its words. */
export interface Sectioned {
	readonly file: HeadlessFile;
	readonly line: MadeDocument;
	/** The text of each paragraph, one to a section. */
	readonly texts: readonly string[];
}

/**
 * The line of makeLine with a section break before each word of `breaks`, by its position; section
 * n has the page setup `pages[n - 1]`, whose `start` is how that section starts, a next page unless given.
 */
export function makeSections(
	values: Random,
	breaks: readonly number[],
	pages: readonly PageSpec[] = [],
): Sectioned {
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const starts = [0, ...breaks.map((position) => line.word(1, position).start)];
	const texts = starts.map((start, index) => text.slice(start, starts[index + 1]));
	const last = texts.length - 1;
	const blocks = texts.map((each, index) =>
		index === last ? each : { text: each, section: pages[index] ?? {} },
	);
	return { file: fileOf(values, { blocks, page: pages[last] ?? {} }), line, texts };
}

/** A header's or footer's content that is one page number, centred, as Number Centre is. */
export const NUMBER_CENTRE: HeaderSpec = [
	{ style: "Footer", align: "centre", text: [{ field: "PAGE", result: "1" }] },
];

/** The header each page shows, in order, and the footer. */
export const headersShown = (tool: Press) => tool.state().pages.map((page) => page.header);
export const footersShown = (tool: Press) => tool.state().pages.map((page) => page.footer);

/** Section `number` of the state, from 1; throws when there is none. */
export function sectionAt(tool: Press, number: number) {
	const { sections } = tool.state().document;
	const found = sections[number - 1];
	if (found === undefined)
		throw new Error(`There is no section ${number}; there are ${sections.length}`);
	return found;
}

/** Section `number` of a saved file, from 1; throws when there is none. */
export function savedSection(docx: Docx, number: number): DocxSection {
	const found = docx.sections[number - 1];
	if (found === undefined)
		throw new Error(`The file has no section ${number}; it has ${docx.sections.length}`);
	return found;
}

/** Page `number` of the state, from 1; throws when there is none. */
export function pageAt(tool: Press, number: number) {
	const { pages } = tool.state();
	const found = pages[number - 1];
	if (found === undefined) throw new Error(`There is no page ${number}; there are ${pages.length}`);
	return found;
}

/** Expects margins, given as [top, right, bottom, left] in points. */
export function expectMargins(
	actual: PressMargins,
	[top, right, bottom, left]: readonly [number, number, number, number],
	label: string,
): void {
	const expected = { top, right, bottom, left };
	for (const side of ["top", "right", "bottom", "left"] as const) {
		expectNear(actual[side], expected[side], TOLERANCE.length, `${label}, ${side} margin`);
	}
}

/** Expects a page's or a section's width and height in points. */
export function expectSize(
	actual: { readonly width: number; readonly height: number },
	width: number,
	height: number,
	label: string,
): void {
	expectNear(actual.width, width, TOLERANCE.length, `${label}, width`);
	expectNear(actual.height, height, TOLERANCE.length, `${label}, height`);
}

/** Expects commands to be in state().disabled, or with `disabled` false not to be. */
export function expectDisabled(tool: Press, commands: readonly string[], disabled = true): void {
	const now = tool.state().disabled;
	const wrong = commands.filter((command) => now.includes(command) !== disabled);
	expect(wrong, disabled ? "enabled, not disabled" : "disabled, not enabled").toEqual([]);
}

/** The fields of a saved file whose code starts with `name`, such as PAGE, in one text or, without `where`, anywhere. */
export function fieldsNamed(docx: Docx, name: string, where?: PressIn | null): DocxField[] {
	return docx.fields.filter(
		(field) =>
			field.code.split(/\s/)[0]?.toUpperCase() === name &&
			(where === undefined || JSON.stringify(field.in) === JSON.stringify(where)),
	);
}

/** Whether an attribute written as a switch, such as w:equalWidth, is on, off, or not there. */
export function switchAt(value: string | undefined): boolean | undefined {
	return value === undefined ? undefined : !["0", "false", "off"].includes(value);
}

/** The document exported as a PDF with the default settings, read. */
export async function exportPdf(tool: Press): Promise<PdfSummary> {
	return await pdfSummary((await tool.save({ format: "pdf" })).bytes);
}
