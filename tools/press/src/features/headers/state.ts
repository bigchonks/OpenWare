import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { wholeNumber } from "../../model/arguments.ts";
import { withHeaderAt } from "../../model/blank-headers.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import {
	applyEdit,
	bodySelection,
	currentDocument,
	headerPage,
	mode,
	select,
	selection,
	setHeaderPage,
} from "../../model/document.ts";
import { editedHeader } from "../../model/edited-header.ts";
import { ensureBuiltInStyle } from "../../model/ensure-built-in-style.ts";
import {
	DESIGN_COLOURS,
	designContent,
	designProperties,
	designText,
	HEADER_DESIGNS,
	type HeaderDesign,
	type HeaderDesignName,
} from "../../model/header-designs.ts";
import {
	type HeaderPlace,
	type HeaderSide,
	headerIn,
	headerStyle,
	isSameHeader,
} from "../../model/header-place.ts";
import { readElements, spansWithin } from "../../model/inline.ts";
import type { LaidPage } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isBlank } from "../../model/open-document.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { lengthOf, storyAt } from "../../model/places.ts";
import { cursorAt, cursorPlace, type Selection } from "../../model/selection.ts";
import { currentLayout, firstPageOf, linkedKinds, selectedPage } from "../../model/state.ts";
import { paragraphsWithin } from "../../model/stories.ts";
import { watermarkRuns } from "../../model/watermarks.ts";
import { element, findChild, withChildren, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { samplePicture } from "./logic/sample-picture.ts";

const EDIT = { header: "header.edit", footer: "header.edit-footer" } as const;
const INSERT = { header: "header.insert", footer: "header.insert-footer" } as const;
const REMOVE = { header: "header.remove", footer: "header.remove-footer" } as const;
const PREVIOUS = "header.previous";
const NEXT = "header.next";
const CLOSE = "header.close";

/** The kinds in the order that Previous and Next go through a section's headers. */
const ORDER = ["first", "primary", "even"] as const;

/** Whether the cursor is in a header or footer. */
export function isInHeader(): boolean {
	return editedHeader() !== undefined;
}

/** The place, from 0, of the page that the cursor is on. */
function cursorPage(): number {
	return selectedPage(currentLayout(), selection()) - 1;
}

function pageAt(index: number): LaidPage {
	const page = currentLayout().pages[index];
	if (page === undefined) throw new Error(t("problem.no-page", { number: index + 1 }));
	return page;
}

/** Puts the cursor at the start of a header or footer, on the page given. */
function enter(place: HeaderPlace, page: number): void {
	const where = headerIn(place);
	const document = withHeaderAt(currentDocument(), where);
	const [first] = paragraphsWithin(storyAt(document, where));
	if (first === undefined) throw new Error(t("problem.no-text"));
	batch(() => {
		setHeaderPage(page);
		select(cursorAt({ in: first.story.where, paragraph: first.number, offset: 0 }));
	});
}

function editCommand(side: HeaderSide): Command {
	return {
		run: (args) => {
			const page = args.page === undefined ? cursorPage() : wholeNumber(args, "page") - 1;
			enter(pageAt(page)[side].place, page);
		},
	};
}

/** The headers, or the footers, that pages show, in the order that Previous and Next go through them. */
function shownPlaces(side: HeaderSide): HeaderPlace[] {
	const layout = currentLayout();
	const places = layout.document.sections.flatMap((_, index) =>
		ORDER.map((kind): HeaderPlace => ({ side, kind, section: index + 1 })),
	);
	return places.filter((place) => firstPageOf(layout, place) >= 0);
}

/** The header or footer `step` places after the one with the cursor. */
function placeBeside(step: 1 | -1): HeaderPlace | undefined {
	const edited = editedHeader();
	if (edited === undefined) return undefined;
	const places = shownPlaces(edited.side);
	const at = places.findIndex((place) => isSameHeader(place, edited));
	return at < 0 ? undefined : places[at + step];
}

function stepCommand(step: 1 | -1): Command {
	return {
		run: () => {
			const place = placeBeside(step);
			if (place !== undefined) enter(place, firstPageOf(currentLayout(), place));
		},
		disabled: () => placeBeside(step) === undefined,
	};
}

/** What was selected in the body before a header was edited, or the cursor near it where the text there has changed since. */
function returnSelection(): Selection {
	const before = bodySelection();
	const place = cursorPlace(before);
	if (before.kind !== "text" || place === undefined) return before;
	const { paragraphs } = storyAt(currentDocument(), place.in);
	const isThere = [before.anchor, before.head].every(({ paragraph, offset }) => {
		const found = paragraphs[paragraph - 1];
		return found !== undefined && offset <= lengthOf(found);
	});
	if (isThere) return before;
	const paragraph = Math.min(place.paragraph, paragraphs.length);
	const block = paragraphs[paragraph - 1];
	const offset = block === undefined ? 0 : Math.min(place.offset, lengthOf(block));
	return cursorAt({ in: place.in, paragraph, offset });
}

/** Whether a design has the name given, which may be that of anything. */
function isDesignName(name: string): name is HeaderDesignName {
	return Object.hasOwn(HEADER_DESIGNS, name);
}

/** The design that a command's argument names. */
function designArgument({ design }: Arguments, side: HeaderSide): HeaderDesign {
	if (typeof design !== "string") throw new Error(t("problem.text", { name: "design" }));
	if (isDesignName(design)) return HEADER_DESIGNS[design];
	const name = { name: design };
	throw new Error(side === "header" ? t("problem.no-header", name) : t("problem.no-footer", name));
}

/** A header or footer with one paragraph in place of all but its watermark, and the package that holds it. */
function withOnly(
	place: HeaderPlace,
	fill: (pack: OfficePackage, style: string) => XmlElement,
): OfficePackage {
	const where = headerIn(place);
	const document = withHeaderAt(currentDocument(), where);
	const { part } = storyAt(document, where);
	const { pack, id } = ensureBuiltInStyle(document, headerStyle(place.side));
	const root = readPart(pack, part);
	const { attributes, children } = fill(pack, id);
	const [properties, ...content] = children;
	const own = properties === undefined ? [] : [properties];
	const paragraph = element("w:p", attributes, [...own, ...watermarkRuns(root), ...content]);
	return withPart(pack, part, withChildren(root, [paragraph]));
}

/** The first prompt of a header that nothing fills yet, selected, or the cursor at its start where it has none. */
function firstPrompt(place: HeaderPlace, content: readonly XmlElement[]): Selection {
	const prompt = spansWithin(readElements(content).spans).find(
		(span) => findChild(span.element, "w:sdtPr/w:showingPlcHdr") !== undefined,
	);
	const spot = (offset = 0) => ({ paragraph: 1, offset });
	const [anchor, head] = [spot(prompt?.start), spot(prompt?.end)];
	return { kind: "text", in: headerIn(place), anchor, head };
}

function insertDesign(side: HeaderSide, design: HeaderDesign): void {
	const page = cursorPage();
	const { place } = pageAt(page)[side];
	let content: readonly XmlElement[] = [];
	const pack = withOnly(place, (styled, style) => {
		content = designContent(design, styled, currentLayout().pages.length);
		return element("w:p", {}, [designProperties(design, side, style), ...content]);
	});
	batch(() => {
		applyEdit({
			name: side === "header" ? t("headers.header") : t("headers.footer"),
			pack,
			selection: firstPrompt(place, content),
			repeat: () => insertDesign(side, design),
		});
		setHeaderPage(page);
	});
}

/** Whether a page shows a header or footer that the file has none of. */
function isMissing({ kind, section, side }: HeaderPlace): boolean {
	const story = currentDocument().sections[section - 1]?.shown[side][kind];
	return story === undefined || isBlank(story);
}

function removeText(side: HeaderSide): void {
	const { place } = pageAt(cursorPage())[side];
	if (isMissing(place)) return;
	const isEdited = isSameHeader(editedHeader(), place);
	const start = cursorAt({ in: headerIn(place), paragraph: 1, offset: 0 });
	applyEdit({
		name: side === "header" ? t("headers.remove-header") : t("headers.remove-footer"),
		pack: withOnly(place, (_, style) =>
			element("w:p", {}, [element("w:pPr", {}, [element("w:pStyle", { "w:val": style })])]),
		),
		selection: isEdited ? start : selection(),
		repeat: () => removeText(side),
	});
}

/** Makes a command that changes headers, which Viewing does not let. */
function changingCommand(run: Command["run"]): Command {
	return { run, disabled: () => mode() === "Viewing" };
}

function insertCommand(side: HeaderSide): Command {
	return changingCommand((args) => insertDesign(side, designArgument(args, side)));
}

export const commands: Commands = {
	[EDIT.header]: editCommand("header"),
	[EDIT.footer]: editCommand("footer"),
	[INSERT.header]: insertCommand("header"),
	[INSERT.footer]: insertCommand("footer"),
	[REMOVE.header]: changingCommand(() => removeText("header")),
	[REMOVE.footer]: changingCommand(() => removeText("footer")),
	[PREVIOUS]: stepCommand(-1),
	[NEXT]: stepCommand(1),
	[CLOSE]: { run: () => select(returnSelection()), disabled: () => !isInHeader() },
};

/** A header or footer of a page that was clicked while the body is edited. */
interface PointedHeader {
	readonly side: HeaderSide;
	/** The place of its page, from 0. */
	readonly page: number;
}

/** The header or footer that the menu of the text was opened on last, or null for the text itself. */
const [pointedHeader, setPointedHeader] = createSignal<PointedHeader | null>(null);

export { setPointedHeader };

/** Edits the header or footer of a page. */
export function editHeader(session: HeadlessSession, { side, page }: PointedHeader): void {
	void runCommand(session, EDIT[side], { page: page + 1 });
}

/** A design drawn with the document's colours. */
function sampleOf({ parts, look, line, fill }: HeaderDesign, side: HeaderSide): string {
	const { colours } = currentDocument().looks.theme;
	const colourOf = (colour: keyof typeof DESIGN_COLOURS) => colours[DESIGN_COLOURS[colour]];
	return samplePicture({
		texts: parts.map(({ at, pieces }) => ({
			at,
			pieces: pieces.map((piece) => {
				const own = { ...look, ...piece.look };
				const text = designText(piece, 1, currentLayout().pages.length);
				return { ...own, text, colour: colourOf(own.colour) };
			}),
		})),
		line: line && { ...line, colour: colourOf(line.colour) },
		fill: fill && colourOf(fill),
		isLineAbove: side === "footer",
	});
}

/** The items of Insert > Header or Insert > Footer. */
function sideMenu(session: HeadlessSession, state: CommandState, side: HeaderSide): MenuAction {
	const { plain } = commandActions(session, state);
	const isHeader = side === "header";
	const names = Object.keys(HEADER_DESIGNS).filter(isDesignName);
	const designs = names.map((design) => ({
		...plain(INSERT[side], HEADER_DESIGNS[design].name()),
		// Drawn only once the menu is open.
		get picture() {
			return sampleOf(HEADER_DESIGNS[design], side);
		},
		run: () => void runCommand(session, INSERT[side], { design }),
	}));
	return {
		label: isHeader ? t("headers.header") : t("headers.footer"),
		submenu: [
			...designs,
			plain(EDIT[side], isHeader ? t("headers.edit-header") : t("headers.edit-footer")),
			plain(REMOVE[side], isHeader ? t("headers.remove-header") : t("headers.remove-footer")),
		],
	};
}

/** The items of the Insert and the Header & Footer menus, the keys, and what the menu of the text holds on a header of a page while the body is edited. */
export function headerActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const edited = editedHeader()?.side;
	const insert = [sideMenu(session, state, "header"), sideMenu(session, state, "footer")];
	const close = plain(CLOSE, t("headers.close"), "Alt+Shift+C");
	const menu: MenuAction[] = [
		...insert,
		{ ...plain(EDIT.header, t("headers.go-to-header")), disabled: edited === "header" },
		{ ...plain(EDIT.footer, t("headers.go-to-footer")), disabled: edited === "footer" },
		plain(PREVIOUS, t("headers.previous")),
		plain(NEXT, t("headers.next")),
		close,
	];
	const onPage = (): MenuAction[] => {
		const pointed = pointedHeader();
		if (pointed === null) return [];
		const isHeader = pointed.side === "header";
		const label = isHeader ? t("headers.edit-header") : t("headers.edit-footer");
		return [{ label, run: () => editHeader(session, pointed) }];
	};
	return { insert, menu, onPage, keys: { close } };
}

/** What a header or footer of a kind is called. */
function kindName({ side, kind }: HeaderPlace): string {
	const isHeader = side === "header";
	switch (kind) {
		case "first":
			return isHeader ? t("headers.first-page-header") : t("headers.first-page-footer");
		case "even":
			return isHeader ? t("headers.even-page-header") : t("headers.even-page-footer");
		case "primary":
			return isHeader ? t("headers.header") : t("headers.footer");
	}
}

/** The header or footer that is edited, with the place of its page from 0 and the name that it shows there, or undefined while the body is edited. */
export function shownHeader() {
	const edited = editedHeader();
	if (edited === undefined) return undefined;
	const { side, kind, section } = edited;
	const layout = currentLayout();
	const { sections } = layout.document;
	const own = sections[section - 1];
	const isLinked = own !== undefined && linkedKinds(own, section, side).includes(kind);
	const parts = [
		kindName(edited),
		...(sections.length > 1 ? [t("headers.section", { number: section })] : []),
		...(isLinked ? [t("headers.same-as-previous")] : []),
	];
	const page = headerPage() ?? Math.max(0, firstPageOf(layout, edited));
	return { side, page, name: parts.join(" - ") };
}
