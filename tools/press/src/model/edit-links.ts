import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import {
	formatStretch,
	joinRuns,
	type PropertiesChange,
	type Stretch,
	splitSpans,
} from "./edit-inline.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { readElements, readInline } from "./inline.ts";
import { type LinkTarget, linkText } from "./link-target.ts";
import type { FoundObject, TextLink } from "./links.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, relateLink } from "./package.ts";
import { storyAt } from "./places.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import type { StyleSheet } from "./styles.ts";
import { selectedParts } from "./text-parts.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The name of the character style that links have, and of those that they may have. */
export const LINK_STYLE = "Hyperlink";
const LINK_STYLES = [LINK_STYLE, "Followed Hyperlink"];

const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** The declaration of the prefix r where a part's root has none. */
function relationshipPrefix(pack: OfficePackage, part: string) {
	const isDeclared = readPart(pack, part).attributes["xmlns:r"] !== undefined;
	return isDeclared ? {} : { "xmlns:r": RELATIONSHIPS };
}

/** Elements without the links among them, whose content takes their place. */
function unlinked(elements: readonly XmlElement[]): XmlElement[] {
	return elements.flatMap((each) => {
		if (each.name === "w:r") return [each];
		const inside = unlinked(childElements(each));
		if (each.name === "w:hyperlink") return inside;
		return [inside.length === 0 ? each : withChildren(each, inside)];
	});
}

/** A change to a stretch of a paragraph that first takes the links off it: its runs' own properties change, and `wrap` may put it into another element. */
function stretchChange(
	{ from, to }: Stretch,
	change: PropertiesChange,
	wrap: (elements: readonly XmlElement[]) => readonly XmlElement[] = (elements) => elements,
): ParagraphChange {
	return (paragraph) => {
		const own = childElements(paragraph).filter((each) => each.name === "w:pPr");
		const [before, rest] = splitSpans(readInline(paragraph).spans, from);
		const [inside, after] = splitSpans(readElements(rest).spans, to - from);
		const { spans } = readElements(unlinked(inside));
		const changed = formatStretch(spans, { from: 0, to: to - from }, change);
		return withChildren(paragraph, [...own, ...joinRuns([...before, ...wrap(changed), ...after])]);
	};
}

/** The package with what a link in one of its parts needs, and the attributes of its w:hyperlink. */
export function linkAttributes(
	pack: OfficePackage,
	part: string,
	{ address, place, screenTip }: LinkTarget,
) {
	const related = address === null ? undefined : relateLink(pack, part, address);
	const attributes = {
		...(related === undefined ? {} : relationshipPrefix(related.pack, part)),
		"r:id": related?.id,
		"w:anchor": place ?? undefined,
		"w:tooltip": screenTip ?? undefined,
		"w:history": 1,
	};
	return { pack: related?.pack ?? pack, attributes };
}

/** The document's package with the text of a range on a link, each paragraph's on one of its own. */
export function linkRange(
	document: OpenDocument,
	range: PressRange,
	target: LinkTarget,
): OfficePackage {
	const { in: where, paragraph, start, to, end } = range;
	const parts = selectedParts(document, {
		kind: "text",
		in: where,
		anchor: { paragraph, offset: start },
		head: { paragraph: to, offset: end },
	}).filter((each) => each.from < each.to);
	const { part } = storyAt(document, where);
	const styled = ensureBuiltInStyle(document, LINK_STYLE);
	const { pack, attributes } = linkAttributes(styled.pack, part, target);
	const style = element("w:rStyle", { "w:val": styled.id });
	const addStyle: PropertiesChange = (own) => withProperty(own ?? element("w:rPr"), style);
	const wrap = (elements: readonly XmlElement[]) => [element("w:hyperlink", attributes, elements)];
	const changes = parts.map(
		(each) => [each.paragraph, stretchChange(each, addStyle, wrap)] as const,
	);
	return changeParagraphs({ ...document, pack }, new Map(changes));
}

/** Takes the style of links from a run's own properties. */
function withoutLinkStyle(styles: StyleSheet): PropertiesChange {
	return (own) => {
		const style = findChild(own, "w:rStyle")?.attributes["w:val"];
		if (own === undefined || !LINK_STYLES.includes(styles.nameOf(style) ?? "")) return own;
		const left = withoutProperties(own, "w:rStyle");
		return left.children.length === 0 ? undefined : left;
	};
}

/** The document's package without some links on its text, which stays. */
export function unlinkText(document: OpenDocument, links: readonly TextLink[]): OfficePackage {
	const removeStyle = withoutLinkStyle(document.looks.styles);
	const changes = [...Map.groupBy(links, ({ paragraph }) => paragraph)].map(
		([paragraph, inside]) => {
			const change: ParagraphChange = (before) =>
				inside.reduce(
					(changed, { start, end }) =>
						stretchChange({ from: start, to: end }, removeStyle)(changed),
					before,
				);
			return [paragraph, change] as const;
		},
	);
	return changeParagraphs(document, new Map(changes));
}

/** The names of an object with a link in place of the one it has, or with none. */
function withObjectLink(link: XmlElement | undefined): ParagraphChange {
	return (names) => {
		const others = childElements(names).filter((each) => each.name !== "a:hlinkClick");
		return withChildren(names, [...(link === undefined ? [] : [link]), ...others]);
	};
}

function changeNames(
	document: OpenDocument,
	objects: readonly FoundObject[],
	change: ParagraphChange,
): OfficePackage {
	const changes = objects.flatMap(({ drawing: { names }, paragraph: { story } }) =>
		names === undefined ? [] : [[{ element: names, story }, change] as const],
	);
	return changeParagraphs(document, new Map(changes));
}

/** The document's package with a link on each of some objects. */
export function linkObjects(
	document: OpenDocument,
	objects: readonly FoundObject[],
	target: LinkTarget,
): OfficePackage {
	return objects.reduce((pack, object) => {
		const { part } = object.paragraph.story;
		const related = relateLink(pack, part, linkText(target));
		const link = element("a:hlinkClick", {
			"xmlns:a": DRAWING,
			...relationshipPrefix(pack, part),
			"r:id": related.id,
			tooltip: target.screenTip ?? undefined,
		});
		return changeNames({ ...document, pack: related.pack }, [object], withObjectLink(link));
	}, document.pack);
}

/** The document's package without the links on some objects. */
export function unlinkObjects(
	document: OpenDocument,
	objects: readonly FoundObject[],
): OfficePackage {
	return changeNames(document, objects, withObjectLink(undefined));
}
