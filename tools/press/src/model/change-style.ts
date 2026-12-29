import { t } from "../text.ts";
import { twinName } from "./built-in-styles.ts";
import {
	entryOf,
	groundOf,
	isCharacter,
	ownFormat,
	relatedStyle,
	styleSettings,
} from "./held-style.ts";
import { listProperty, withIndent, withListIndent } from "./indents.ts";
import { listNamed, NO_LIST } from "./list-names.ts";
import { addList, FIRST_LEVEL_INDENT, newLevels } from "./new-list.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { StyleFormat } from "./own-format.ts";
import type { OfficePackage } from "./package.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { type GivenStyle, NO_STYLE } from "./style-arguments.ts";
import { basesOf } from "./style-bases.ts";
import {
	changeStyle,
	formatOf,
	withFormat,
	withStyleSwitch,
	withStyleValue,
	withTwinsLike,
} from "./style-elements.ts";
import { shownStyleFormat, withGivenFormat } from "./style-format.ts";
import { checkedNames, freeStyleName } from "./style-names.ts";
import type { StyleEntry } from "./styles.ts";
import { element } from "./xml.ts";

/** One step of changing a style, from the document's package to the next one. */
type Step = (document: OpenDocument, id: string) => OfficePackage;

/** The name that a renamed style's character style gets. */
function withTwinNamed(document: OpenDocument, { link }: StyleEntry, name: string): OfficePackage {
	if (link === undefined) return document.pack;
	const twin = freeStyleName(document, twinName(name));
	return changeStyle(document, link, (style) => withStyleValue(style, "w:name", twin));
}

/** Gives a style a name, a built-in one another name that it goes by. */
function rename(document: OpenDocument, id: string, text: string): OfficePackage {
	const entry = entryOf(document, id);
	const names = checkedNames(document, text, entry);
	const [first, ...others] = names;
	const listed = (all: readonly string[]) => (all.length === 0 ? undefined : all.join(","));
	if (!entry.isCustom) {
		const aliases = listed(names.filter((name) => name !== entry.name));
		return changeStyle(document, id, (style) => withStyleValue(style, "w:aliases", aliases));
	}
	const pack = changeStyle(document, id, (style) => {
		const named = withStyleValue(style, "w:name", first);
		return others.length === 0 ? named : withStyleValue(named, "w:aliases", listed(others));
	});
	if (first === entry.name) return pack;
	return withTwinNamed(openDocument(pack), entry, first);
}

function changeBase(document: OpenDocument, id: string, name: string): OfficePackage {
	const entry = entryOf(document, id);
	if (name === NO_STYLE) {
		return changeStyle(document, id, (style) => withoutProperties(style, "w:basedOn"));
	}
	const base = relatedStyle(document, name, isCharacter(entry));
	const holder = openDocument(base.pack);
	if (basesOf(holder.looks.styles.entries, base.id).has(id)) {
		throw new Error(t("problem.style-circle"));
	}
	return changeStyle(holder, id, (style) => withStyleValue(style, "w:basedOn", base.id));
}

function changeNext(document: OpenDocument, id: string, name: string): OfficePackage {
	const entry = entryOf(document, id);
	if (isCharacter(entry)) throw new Error(t("problem.not-paragraph-style", { name: entry.name }));
	const next = relatedStyle(document, name, false);
	const written = next.id === id ? undefined : next.id;
	return changeStyle(openDocument(next.pack), id, (style) =>
		withStyleValue(style, "w:next", written),
	);
}

/** A style's own paragraph properties without the list that it puts them in, or against that of its base. */
function withoutList(document: OpenDocument, id: string): StyleFormat {
	const format = ownFormat(document, id);
	const bare = withoutProperties(format.paragraph, "w:numPr");
	const isOwn = bare.children.length < format.paragraph.children.length;
	const paragraph = isOwn ? withListIndent(bare) : bare;
	const left = { ...format, paragraph };
	const { numbering } = shownStyleFormat(groundOf(document, id), left);
	if (numbering === NO_LIST) return left;
	const none = element("w:numPr", {}, [element("w:numId", { "w:val": 0 })]);
	return { ...left, paragraph: withProperty(paragraph, none) };
}

/** Puts the paragraphs of a style in a list of its own, at that's first level, or in none. */
function changeList(document: OpenDocument, id: string, name: string): OfficePackage {
	const entry = entryOf(document, id);
	if (isCharacter(entry)) throw new Error(t("problem.not-paragraph-style", { name: entry.name }));
	if (styleSettings(document, id).numbering === name) return document.pack;
	if (name === NO_LIST) {
		return changeStyle(document, id, (style) => withFormat(style, withoutList(document, id)));
	}
	const format = listNamed(document.looks, name);
	if (format === undefined) throw new Error(t("problem.no-list", { name }));
	const levels = newLevels(format, new Set()).map((level, at) =>
		at === 0 ? withProperty(level, element("w:pStyle", { "w:val": id })) : level,
	);
	const { pack, list } = addList(document.pack, document.main, levels);
	return changeStyle({ ...document, pack }, id, (style) => {
		const own = formatOf(style);
		const listed = withProperty(own.paragraph, listProperty(list, 0));
		return withFormat(style, { ...own, paragraph: withIndent(listed, FIRST_LEVEL_INDENT) });
	});
}

/** Gives a style formatting. A style of text alone takes none of paragraphs. */
function changeFormat(document: OpenDocument, id: string, given: GivenStyle): OfficePackage {
	const ground = groundOf(document, id);
	const { paragraph, tabs } = given;
	if (ground.isCharacter && (paragraph !== undefined || tabs !== undefined)) {
		throw new Error(t("problem.not-paragraph-style", { name: ground.name }));
	}
	const format = withGivenFormat(ground, ownFormat(document, id), given);
	return changeStyle(document, id, (style) => withFormat(style, format));
}

function changeSwitches(
	document: OpenDocument,
	id: string,
	{ addToGallery, autoUpdate }: GivenStyle,
): OfficePackage {
	const entry = entryOf(document, id);
	if (autoUpdate === true && (isCharacter(entry) || entry.isDefault)) {
		throw new Error(t("problem.style-not-automatic", { name: entry.name }));
	}
	return changeStyle(document, id, (style) => {
		const listed = withStyleSwitch(style, "w:qFormat", addToGallery ?? entry.isQuick);
		return withStyleSwitch(listed, "w:autoRedefine", autoUpdate ?? entry.isAutomatic);
	});
}

/** The step that changes a setting to a value, or none for one that is left out. */
function step<Value>(
	value: Value | undefined,
	change: (document: OpenDocument, id: string, value: Value) => OfficePackage,
): Step[] {
	return value === undefined ? [] : [(document, id) => change(document, id, value)];
}

/** The steps that change what is given of a style, those that others stand on first. */
function stepsOf(given: GivenStyle): Step[] {
	return [
		...step(given.name, rename),
		...step(given.basedOn, changeBase),
		...step(given.next, changeNext),
		...step(given.numbering, changeList),
		...step(given, changeFormat),
		...step(given, changeSwitches),
	];
}

/** The document's package with some settings of one of its styles changed. */
export function withStyleChanged(
	document: OpenDocument,
	id: string,
	given: GivenStyle,
): OfficePackage {
	const pack = stepsOf(given).reduce(
		(changed, next) => next(openDocument(changed), id),
		document.pack,
	);
	return withTwinsLike({ ...document, pack }, id);
}
