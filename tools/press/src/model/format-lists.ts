import { changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import { currentDocument, selection } from "./document.ts";
import { outsideList } from "./edit-text.ts";
import { ensureStyle } from "./ensure-style.ts";
import { applyParagraphs, selectedParagraphs } from "./format-paragraphs.ts";
import { listProperty, withListIndent } from "./indents.ts";
import { LIST_PARAGRAPH } from "./list-paragraph-style.ts";
import { addList, LEVELS, newLevel, replaceLevel, withLabel } from "./new-list.ts";
import type { ListLevel, ListPlace } from "./numbering.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { withProperty } from "./properties.ts";
import { isEmpty } from "./selection.ts";
import { type Block, type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";
import { element, type XmlElement } from "./xml.ts";

/** What a command makes of the bullets or numbers of paragraphs. */
export interface ListFormat {
	/** The elements of a w:lvl that make its label at a level from 0, such as w:numFmt and w:lvlText. */
	labelAt(level: number): readonly XmlElement[];
	/** A level of a new list with it, a w:lvl, below the first and one that has another label. */
	lowerLevel(level: number): XmlElement;
	/** Whether a level has this format already: its items stay as they are, and paragraphs beside them join their list. */
	isIn(level: ListLevel): boolean;
}

/** The change of a list format as Undo names and repeats it. */
interface ListCommand {
	readonly name: string;
	repeat(): void;
}

/** A package with what a change needs of lists, and the place in them that each paragraph gets. */
interface Placed {
	readonly pack: OfficePackage;
	readonly places: ReadonlyMap<ParagraphBlock, ListPlace>;
}

/** The place in a list that only the cursor is in, all of whose items a command then changes. */
function cursorLevel({ looks }: OpenDocument): ListPlace | undefined {
	const selected = selection();
	if (selected.kind !== "text" || !isEmpty(selected)) return undefined;
	const [block] = selectedParagraphs();
	return block && looks.paragraph(block).list;
}

/** The items of a list at one of its levels, in every text of the document. */
function itemsAt({ stories, looks }: OpenDocument, { list, level }: ListPlace): ParagraphBlock[] {
	return stories.flatMap(paragraphsWithin).filter((block) => {
		const place = looks.paragraph(block).list;
		return place?.list === list && place.level === level;
	});
}

/** The paragraphs whose bullets or numbers a command changes. */
function listedParagraphs(document: OpenDocument): readonly ParagraphBlock[] {
	const place = cursorLevel(document);
	return place === undefined ? selectedParagraphs() : itemsAt(document, place);
}

/** The level of a list that a paragraph is in, or undefined for one in none. */
export function levelOf({ looks }: OpenDocument, block: ParagraphBlock): ListLevel | undefined {
	const { list } = looks.paragraph(block);
	return list && looks.lists.levelAt(list);
}

/** Paragraphs that follow one another, and what stands before and after them. */
interface Neighbours {
	readonly items: readonly ParagraphBlock[];
	readonly beside: readonly (Block | undefined)[];
}

/** The stretches of a text's blocks that are all among `wanted`. */
function stretchesIn({ blocks }: Story, wanted: ReadonlySet<Block>): Neighbours[] {
	const stretches: ParagraphBlock[][] = [];
	let last: ParagraphBlock[] | undefined;
	for (const block of blocks) {
		if (block.kind === "table" || !wanted.has(block)) {
			last = undefined;
		} else if (last === undefined) {
			last = [block];
			stretches.push(last);
		} else {
			last.push(block);
		}
	}
	return stretches.map((items) => {
		const [first] = items;
		const start = first === undefined ? 0 : blocks.indexOf(first);
		return { items, beside: [blocks[start - 1], blocks[start + items.length]] };
	});
}

function stretchesOf(paragraphs: readonly ParagraphBlock[]): Neighbours[] {
	const wanted = new Set(paragraphs);
	const stories = new Set(paragraphs.map(({ story }) => story));
	return [...stories].flatMap((story) => stretchesIn(story, wanted));
}

/** The level that a paragraph has or gets in a list. */
function depthOf({ looks }: OpenDocument, block: ParagraphBlock): number {
	return looks.paragraph(block).list?.level ?? 0;
}

/** The list beside paragraphs that has the format at the levels they are on, or undefined for none. */
function listBeside(
	document: OpenDocument,
	{ items, beside }: Neighbours,
	format: ListFormat,
): string | undefined {
	const { looks } = document;
	const depths = new Set(items.map((block) => depthOf(document, block)));
	const lists = beside.flatMap((block) => {
		const place = block?.kind === "paragraph" ? looks.paragraph(block).list : undefined;
		return place === undefined ? [] : [place.list];
	});
	const hasFormat = (list: string, level: number) => {
		const read = looks.lists.levelAt({ list, level });
		return read !== undefined && format.isIn(read);
	};
	return lists.find((list) => [...depths].every((level) => hasFormat(list, level)));
}

/** The levels of a new list whose first level, and each that `depths` names, has the format's label. */
function newLevels(format: ListFormat, depths: ReadonlySet<number>): XmlElement[] {
	return Array.from({ length: LEVELS }, (_, at) =>
		at === 0 || depths.has(at) ? newLevel(at, format.labelAt(at)) : format.lowerLevel(at),
	);
}

/** Puts paragraphs in the list beside them that has the format, or else in one new list. */
function putInLists(
	document: OpenDocument,
	pack: OfficePackage,
	format: ListFormat,
	paragraphs: readonly ParagraphBlock[],
): Placed {
	const found = stretchesOf(paragraphs).map((stretch) => ({
		items: stretch.items,
		list: listBeside(document, stretch, format),
	}));
	const alone = found.filter(({ list }) => list === undefined).flatMap(({ items }) => items);
	const depths = new Set(alone.map((block) => depthOf(document, block)));
	const added =
		alone.length === 0
			? { pack, list: "" }
			: addList(pack, document.main, newLevels(format, depths));
	const places = found.flatMap(({ items, list = added.list }) =>
		items.map((block) => [block, { list, level: depthOf(document, block) }] as const),
	);
	return { pack: added.pack, places: new Map(places) };
}

/** Gives all the items of a list at a level the format, which leaves them in the list. */
function changeLevel(
	document: OpenDocument,
	pack: OfficePackage,
	place: ListPlace,
	{ level, format }: { level: ListLevel; format: ListFormat },
): Placed {
	const changed = withLabel(level.element, format.labelAt(place.level));
	return {
		pack: replaceLevel(pack, document.main, place, changed),
		places: new Map(itemsAt(document, place).map((block) => [block, place])),
	};
}

function placeParagraphs(document: OpenDocument, pack: OfficePackage, format: ListFormat): Placed {
	const place = cursorLevel(document);
	const level = place && document.looks.lists.levelAt(place);
	if (place !== undefined && level !== undefined) {
		if (format.isIn(level)) return { pack, places: new Map() };
		return changeLevel(document, pack, place, { level, format });
	}
	const changed = selectedParagraphs().filter((block) => {
		const own = levelOf(document, block);
		return own === undefined || !format.isIn(own);
	});
	return putInLists(document, pack, format, changed);
}

/** Changes the levels of lists that the selected paragraphs are in, and puts those in no list in a new one. */
function placeInOwnLists(document: OpenDocument, pack: OfficePackage, format: ListFormat): Placed {
	const { looks } = document;
	const places = new Map<ParagraphBlock, ListPlace>();
	let changed = pack;
	const unlisted: ParagraphBlock[] = [];
	for (const block of selectedParagraphs()) {
		const place = looks.paragraph(block).list;
		const level = levelOf(document, block);
		if (place === undefined || level === undefined) {
			unlisted.push(block);
		} else if (!places.has(block)) {
			const next = changeLevel(document, changed, place, { level, format });
			changed = next.pack;
			for (const [item, itsPlace] of next.places) places.set(item, itsPlace);
		}
	}
	const added = putInLists(document, changed, format, unlisted);
	return { pack: added.pack, places: new Map([...places, ...added.places]) };
}

/** The change that puts a paragraph at a place in a list, in the style `style` where that is given. */
function placing(
	{ looks }: OpenDocument,
	[block, place]: readonly [ParagraphBlock, ListPlace],
	style: string | undefined,
): ParagraphChange {
	const known = looks.paragraph(block).list;
	const isThere = known?.list === place.list && known.level === place.level;
	const added = [
		...(isThere ? [] : [listProperty(place.list, place.level)]),
		...(style === undefined ? [] : [element("w:pStyle", { "w:val": style })]),
	];
	return (paragraph) =>
		changeProperties(paragraph, (own) => added.reduce(withProperty, withListIndent(own)));
}

/** Puts paragraphs at their places in lists as one step, those in Normal in List Paragraph. */
function applyPlaces({ name, repeat }: ListCommand, document: OpenDocument, placed: Placed): void {
	const { looks } = document;
	if (placed.places.size === 0) return;
	const isNormal = (block: ParagraphBlock) =>
		looks.paragraph(block).styleId === looks.styles.paragraphDefault;
	const styled = [...placed.places.keys()].some(isNormal)
		? ensureStyle({ ...document, pack: placed.pack }, LIST_PARAGRAPH)
		: { pack: placed.pack, id: undefined };
	const changes = [...placed.places].map(([block, place]) => {
		const style = isNormal(block) ? styled.id : undefined;
		return [block, placing(document, [block, place], style)] as const;
	});
	applyParagraphs(name, styled.pack, new Map(changes), repeat);
}

/** Gives the paragraphs that a command acts on a format of list. `pack` is the document's package with what the format needs added. */
export function applyListFormat(
	command: ListCommand,
	pack: OfficePackage,
	format: ListFormat,
): void {
	const document = currentDocument();
	applyPlaces(command, document, placeParagraphs(document, pack, format));
}

/** Gives the lists that the selected paragraphs are in another format at those paragraphs' levels, and the others a new list. */
export function changeListFormat(command: ListCommand, format: ListFormat): void {
	const document = currentDocument();
	applyPlaces(command, document, placeInOwnLists(document, document.pack, format));
}

/** Takes the bullets and numbers of the paragraphs that a command acts on away. */
export function removeLists({ name, repeat }: ListCommand): void {
	const document = currentDocument();
	const listed = listedParagraphs(document).filter(
		(block) => document.looks.paragraph(block).list !== undefined,
	);
	if (listed.length === 0) return;
	const changes = listed.map((block): [ParagraphBlock, ParagraphChange] => {
		const outside = outsideList(document, block);
		return [block, (paragraph) => changeProperties(paragraph, () => outside)];
	});
	applyParagraphs(name, document.pack, new Map(changes), repeat);
}
