import {
	type OoxmlPackage,
	openPackage,
	packageProblems,
	type Relationship,
} from "../../harness/office/package.ts";
import { type OfficeTheme as PptxTheme, readTheme } from "../../harness/office/theme.ts";
import {
	descendants,
	find,
	findAll,
	numberAt,
	textIn,
	type XmlElement,
} from "../../harness/office/xml.ts";
import { allShapes, type PptxShape, readShapes, textBody } from "./pptx-shapes.ts";

// A saved presentation read as the spec's criteria read it: an Office Open XML package, its parts
// and relationships, and a summary of the presentation, its masters, layouts and slides. It reads
// any .pptx, .potx or .ppsx, and throws on a package that is not well formed.

const EMU_PER_POINT = 12_700;
const MS = "http://schemas.microsoft.com/office/2018/10/relationships/";

export {
	type OoxmlPackage,
	openPackage,
	type PptxTheme,
	packageProblems,
	type Relationship,
	readTheme,
};

// The presentation

export interface PptxLayout {
	readonly path: string;
	/** p:cSld's name, such as Title Only. */
	readonly name: string;
	/** p:sldLayout's type, such as titleOnly. */
	readonly type: string;
	readonly shapes: readonly PptxShape[];
	readonly xml: XmlElement;
}

export interface PptxMaster {
	readonly path: string;
	readonly theme: PptxTheme;
	readonly layouts: readonly PptxLayout[];
	readonly shapes: readonly PptxShape[];
	readonly xml: XmlElement;
}

export interface PptxTransition {
	/** The effect's element, such as p:fade, p:push or p:newsflash; empty for a transition with none. */
	readonly effect: string;
	/** The effect element's attributes, such as {dir: "u"}. */
	readonly options: Readonly<Record<string, string>>;
	/** Seconds: p14:dur, else spd (fast 0.5, med 0.75, slow 1). */
	readonly duration: number;
	/** advClick: true unless it is 0. */
	readonly advanceOnClick: boolean;
	/** advTm in seconds, or null. */
	readonly advanceAfter: number | null;
	/** The p:transition element, from mc:AlternateContent's mc:Choice when it is in one. */
	readonly xml: XmlElement;
}

export interface PptxAnimation {
	/** The name of the shape it animates (p:spTgt's spid), or null. */
	readonly shape: string | null;
	/** presetClass, such as entr, emph, exit or path. */
	readonly presetClass: string;
	readonly presetId: number;
	readonly presetSubtype: number;
	/** nodeType, such as clickEffect, withEffect or afterEffect. */
	readonly nodeType: string;
	/** Its start delay in seconds (p:stCondLst's p:cond delay). */
	readonly delay: number;
	/** The longest dur of its behaviours, in seconds. */
	readonly duration: number;
	/** Its p:cTn element. */
	readonly xml: XmlElement;
}

export interface PptxComment {
	readonly author: string;
	readonly text: string;
	/** status resolved. */
	readonly resolved: boolean;
	/** The name of the shape it is anchored to (ac:spMk), or null for the slide. */
	readonly anchor: string | null;
	readonly replies: readonly { readonly author: string; readonly text: string }[];
	readonly xml: XmlElement;
}

export interface PptxSlide {
	readonly path: string;
	/** The name of its layout. */
	readonly layout: string;
	/** The position of its slide master in `masters`, from 1. */
	readonly master: number;
	/** show="0". */
	readonly hidden: boolean;
	/** Its notes page's body text, paragraphs joined by "\n"; empty when it has none. */
	readonly notes: string;
	readonly transition: PptxTransition | null;
	/** The effects of its p:timing in order. */
	readonly animations: readonly PptxAnimation[];
	/** Its modern comments (p188:cm). */
	readonly comments: readonly PptxComment[];
	readonly shapes: readonly PptxShape[];
	readonly xml: XmlElement;
}

export interface Pptx extends OoxmlPackage {
	/** The main part's path, ppt/presentation.xml as a rule, and its content type. */
	readonly main: string;
	readonly mainType: string;
	/** p:sldSz in points, with its type attribute, such as screen4x3, when it has one. */
	readonly size: { readonly width: number; readonly height: number; readonly type: string | null };
	/** p:notesSz in points. */
	readonly notesSize: { readonly width: number; readonly height: number };
	/** The slide masters in p:sldMasterIdLst's order. */
	readonly masters: readonly PptxMaster[];
	readonly slides: readonly PptxSlide[];
	/** p14:sectionLst's sections, each with its slides' positions from 1. */
	readonly sections: readonly { readonly name: string; readonly slides: readonly number[] }[];
	/** docProps/core.xml's elements by name, such as dc:title and dc:creator, and docProps/app.xml's, such as Slides and HiddenSlides. */
	readonly properties: Readonly<Record<string, string>>;
}

function readMaster(pack: OoxmlPackage, path: string): PptxMaster {
	const xml = pack.xml(path);
	const shapes = readShapes(xml);
	const layouts = findAll(xml, "p:sldLayoutIdLst/p:sldLayoutId").map((entry) => {
		const layout = pack.related(path, entry.attributes["r:id"] ?? "") ?? "";
		const root = pack.xml(layout);
		return {
			path: layout,
			name: find(root, "p:cSld")?.attributes.name ?? "",
			type: root.attributes.type ?? "cust",
			shapes: readShapes(root, [shapes]),
			xml: root,
		};
	});
	return { path, theme: readTheme(pack, pack.related(path, "theme") ?? ""), layouts, shapes, xml };
}

const SPEEDS: Record<string, number> = { fast: 0.5, med: 0.75, slow: 1 };

function readTransition(root: XmlElement): PptxTransition | null {
	const xml =
		find(root, "p:transition") ??
		findAll(root, "mc:AlternateContent")
			.map((each) => find(each, "mc:Choice/p:transition"))
			.find(Boolean);
	if (xml === undefined) return null;
	const effect = xml.children.find((child) => !["p:sndAc", "p:extLst"].includes(child.name));
	const after = numberAt(xml, "advTm");
	const duration = numberAt(xml, "p14:dur");
	return {
		effect: effect?.name ?? "",
		options: effect?.attributes ?? {},
		duration:
			duration === undefined ? (SPEEDS[xml.attributes.spd ?? "fast"] ?? 0.5) : duration / 1000,
		advanceOnClick: xml.attributes.advClick !== "0" && xml.attributes.advClick !== "false",
		advanceAfter: after === undefined ? null : after / 1000,
		xml,
	};
}

function readAnimations(root: XmlElement, names: ReadonlyMap<string, string>): PptxAnimation[] {
	return descendants(find(root, "p:timing"), "p:cTn")
		.filter((node) => node.attributes.presetClass !== undefined)
		.map((node) => {
			const target = descendants(node, "p:spTgt")[0]?.attributes.spid;
			const durations = descendants(node, "p:cTn").map((each) => numberAt(each, "dur") ?? 0);
			return {
				shape: target === undefined ? null : (names.get(target) ?? null),
				presetClass: node.attributes.presetClass ?? "",
				presetId: numberAt(node, "presetID") ?? 0,
				presetSubtype: numberAt(node, "presetSubtype") ?? 0,
				nodeType: node.attributes.nodeType ?? "",
				delay: (numberAt(find(node, "p:stCondLst/p:cond"), "delay") ?? 0) / 1000,
				duration: Math.max(0, ...durations) / 1000,
				xml: node,
			};
		});
}

function readComments(
	pack: OoxmlPackage,
	path: string,
	names: ReadonlyMap<string, string>,
): PptxComment[] {
	const part = pack.relationships(path).find((each) => each.type === `${MS}comments`)?.target;
	if (part === undefined) return [];
	const authorsPart = pack
		.relationships("ppt/presentation.xml")
		.find((each) => each.type === `${MS}authors`)?.target;
	const authors = new Map(
		authorsPart === undefined
			? []
			: findAll(pack.xml(authorsPart), "p188:author").map((each) => [
					each.attributes.id ?? "",
					each.attributes.name ?? "",
				]),
	);
	const said = (element: XmlElement) => ({
		author: authors.get(element.attributes.authorId ?? "") ?? "",
		text: textBody(find(element, "p188:txBody"))?.text ?? "",
	});
	return findAll(pack.xml(part), "p188:cm").map((comment) => {
		const anchor = descendants(comment, "ac:spMk")[0]?.attributes.id;
		return {
			...said(comment),
			resolved: comment.attributes.status === "resolved",
			anchor: anchor === undefined ? null : (names.get(anchor) ?? null),
			replies: findAll(comment, "p188:replyLst/p188:reply").map(said),
			xml: comment,
		};
	});
}

function readSlide(pack: OoxmlPackage, path: string, masters: readonly PptxMaster[]): PptxSlide {
	const xml = pack.xml(path);
	const layoutPath = pack.related(path, "slideLayout");
	const master = masters.findIndex((each) =>
		each.layouts.some((layout) => layout.path === layoutPath),
	);
	const layout = masters[master]?.layouts.find((each) => each.path === layoutPath);
	const shapes = readShapes(xml, [layout?.shapes ?? [], masters[master]?.shapes ?? []]);
	const names = new Map(allShapes(shapes).map((shape) => [String(shape.id), shape.name]));
	const notesPath = pack.related(path, "notesSlide");
	const notesBody =
		notesPath === undefined
			? undefined
			: readShapes(pack.xml(notesPath)).find((shape) => shape.placeholder?.type === "body");
	return {
		path,
		layout: layout?.name ?? "",
		master: master + 1,
		hidden: xml.attributes.show === "0" || xml.attributes.show === "false",
		notes: notesBody?.text?.text ?? "",
		transition: readTransition(xml),
		animations: readAnimations(xml, names),
		comments: readComments(pack, path, names),
		shapes,
		xml,
	};
}

function readSections(root: XmlElement, ids: readonly string[]): Pptx["sections"] {
	const list = descendants(root, "p14:sectionLst")[0];
	return findAll(list, "p14:section").map((section) => ({
		name: section.attributes.name ?? "",
		slides: findAll(section, "p14:sldIdLst/p14:sldId").map(
			(each) => ids.indexOf(each.attributes.id ?? "") + 1,
		),
	}));
}

function readProperties(pack: OoxmlPackage): Record<string, string> {
	const parts = ["docProps/core.xml", "docProps/app.xml"].filter((path) => pack.has(path));
	return Object.fromEntries(
		parts.flatMap((path) => pack.xml(path).children.map((child) => [child.name, textIn(child)])),
	);
}

const points = (element: XmlElement | undefined, x: string, y: string) => ({
	width: (numberAt(element, x) ?? 0) / EMU_PER_POINT,
	height: (numberAt(element, y) ?? 0) / EMU_PER_POINT,
});

/** A presentation, template or show read from its bytes or from a saved file. */
export function readPptx(file: Uint8Array | { readonly bytes: Uint8Array }): Pptx {
	const pack = openPackage(file instanceof Uint8Array ? file : file.bytes);
	const main = pack.related("", "officeDocument");
	if (main === undefined)
		throw new Error("The package has no main part (officeDocument relationship)");
	const root = pack.xml(main);
	const masters = findAll(root, "p:sldMasterIdLst/p:sldMasterId").map((entry) =>
		readMaster(pack, pack.related(main, entry.attributes["r:id"] ?? "") ?? ""),
	);
	const entries = findAll(root, "p:sldIdLst/p:sldId");
	const slides = entries.map((entry) =>
		readSlide(pack, pack.related(main, entry.attributes["r:id"] ?? "") ?? "", masters),
	);
	const size = find(root, "p:sldSz");
	return {
		...pack,
		main,
		mainType: pack.contentType(main) ?? "",
		size: { ...points(size, "cx", "cy"), type: size?.attributes.type ?? null },
		notesSize: points(find(root, "p:notesSz"), "cx", "cy"),
		masters,
		slides,
		sections: readSections(
			root,
			entries.map((entry) => entry.attributes.id ?? ""),
		),
		properties: readProperties(pack),
	};
}

/** The shape named `name` on a slide of a read presentation, in a group or not; throws when there is none. */
export function shapeNamed(slide: PptxSlide, name: string): PptxShape {
	const found = allShapes(slide.shapes).find((shape) => shape.name === name);
	if (found === undefined) {
		throw new Error(
			`${slide.path} has no shape named ${name}; it has ${allShapes(slide.shapes)
				.map((shape) => shape.name)
				.join(", ")}`,
		);
	}
	return found;
}

export type {
	PptxColour,
	PptxFill,
	PptxLine,
	PptxParagraph,
	PptxRun,
	PptxShape,
	PptxText,
} from "./pptx-shapes.ts";
