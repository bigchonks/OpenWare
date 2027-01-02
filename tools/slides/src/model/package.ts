import { unzipSync, type Zippable, zipSync } from "fflate";
import { parseXml } from "./parse-xml.ts";
import { randomNumber } from "./random-number.ts";
import {
	childElements,
	childrenNamed,
	element,
	withAttribute,
	withChildren,
	withoutElements,
	writeXml,
	type XmlElement,
} from "./xml.ts";

/**
 * An Office Open XML package: its parts by path, such as ppt/presentation.xml. A part keeps the
 * bytes it was read with until an edit gives it a new root element, so what the tool does not
 * change is written back as it was. Packages never change: an edit makes a new one.
 */
export interface OfficePackage {
	readonly parts: ReadonlyMap<string, Uint8Array | XmlElement>;
}

export interface Relationship {
	readonly id: string;
	/** The last word of its type, such as slideLayout, which the standard's two variants share. */
	readonly kind: string;
	/** The path of the part it leads to, or an address outside the package. */
	readonly target: string;
	/** Its whole type, as the file writes it. */
	readonly type: string;
	readonly isExternal: boolean;
}

const CONTENT_TYPES = "[Content_Types].xml";
const RELATIONSHIPS_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships";
/** The namespace of the attributes that name relationships, and what the types of those begin with. */
export const OFFICE_RELATIONSHIPS =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** The most bytes a package may unpack to, so that a small file cannot fill the memory. */
const MAX_UNPACKED = 1024 ** 3;

/** The files that are packed already, which are stored as they are. */
const PACKED = /\.(png|jpe?g|gif|mp[34]|m4[av]|webm|ogg|zip|xlsx|docx)$/i;

const parsed = new WeakMap<Uint8Array, XmlElement>();

/** Unpacks a file. Throws when it is no Office Open XML package. */
export function readPackage(bytes: Uint8Array): OfficePackage {
	let total = 0;
	const files = unzipSync(bytes, {
		filter: (file) => {
			total += file.originalSize;
			if (total > MAX_UNPACKED) throw new Error("The package is too large");
			return !file.name.endsWith("/");
		},
	});
	const parts = new Map(Object.entries(files));
	if (!parts.has(CONTENT_TYPES)) throw new Error("The file is no Office Open XML package");
	return { parts };
}

/** Packs a package as the bytes of a file, its content types first as readers expect. */
export function writePackage(pack: OfficePackage): Uint8Array {
	const paths = [...pack.parts.keys()].sort(
		(a, b) => Number(b === CONTENT_TYPES) - Number(a === CONTENT_TYPES),
	);
	const files: Zippable = {};
	for (const path of paths) {
		const part = pack.parts.get(path);
		if (part === undefined) continue;
		const data = part instanceof Uint8Array ? part : writeXml(part);
		files[path] = [data, { level: PACKED.test(path) ? 0 : 6 }];
	}
	return zipSync(files, { mtime: new Date(1980, 0, 1) });
}

/** The root element of the XML part at `path`, or undefined when the package has no such part. */
export function findPart(pack: OfficePackage, path: string): XmlElement | undefined {
	const part = pack.parts.get(path);
	if (part === undefined || !(part instanceof Uint8Array)) return part;
	const known = parsed.get(part);
	if (known !== undefined) return known;
	const root = parseXml(part);
	parsed.set(part, root);
	return root;
}

/** The root element of the XML part at `path`. Throws when the package has no such part. */
export function readPart(pack: OfficePackage, path: string): XmlElement {
	const root = findPart(pack, path);
	if (root === undefined) throw new Error(`The package has no part ${path}`);
	return root;
}

/** The package with `content`, such as a root element, as the content of the part at `path`. */
export function withPart(
	pack: OfficePackage,
	path: string,
	content: Uint8Array | XmlElement,
): OfficePackage {
	return { parts: new Map(pack.parts).set(path, content) };
}

/** The path of the part holding the relationships of the part at `path`, or of the package for "". */
export function relationshipsPath(path: string): string {
	const slash = path.lastIndexOf("/") + 1;
	return `${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`;
}

/** The path a relationship's target names, read from the folder of the part at `source`. */
function resolveTarget(source: string, target: string): string {
	if (target.startsWith("/")) return target.slice(1);
	const steps = source.split("/").slice(0, -1);
	for (const step of target.split("/")) {
		if (step === "..") steps.pop();
		else if (step !== ".") steps.push(step);
	}
	return steps.join("/");
}

/** The last word of a relationship's type. */
function kindOf(type: string): string {
	return type.split("/").at(-1) ?? "";
}

function readRelationship(source: string, { attributes }: XmlElement): Relationship {
	const { Target: target = "", Type: type = "" } = attributes;
	const isExternal = attributes.TargetMode === "External";
	return {
		id: attributes.Id ?? "",
		kind: kindOf(type),
		target: isExternal ? target : resolveTarget(source, target),
		type,
		isExternal,
	};
}

/** The relationships of the part at `path`, or of the package itself for "". */
export function relationshipsOf(pack: OfficePackage, path: string): Relationship[] {
	const root = findPart(pack, relationshipsPath(path));
	return childrenNamed(root, "Relationship").map((each) => readRelationship(path, each));
}

/** The path of the first part that the part at `path` is related to as `kind`. */
export function relatedPart(pack: OfficePackage, path: string, kind: string): string | undefined {
	return relationshipsOf(pack, path).find((each) => each.kind === kind)?.target;
}

/** The paths of the images that the part at `path` shows, by the ids of their relationships. */
export function imagesOf(pack: OfficePackage, path: string): ReadonlyMap<string, string> {
	const images = relationshipsOf(pack, path).filter((each) => each.kind === "image");
	return new Map(images.map((each) => [each.id, each.target]));
}

/**
 * The kinds of relationship that a part has one of at most. Its id tells the kind and not a number,
 * so that two people who both add such a part to a presentation add the same relationship.
 */
const SINGLE: ReadonlySet<string> = new Set([
	"notesMaster",
	"handoutMaster",
	"tableStyles",
	"viewProps",
	"core-properties",
	"extended-properties",
]);

/** `prefix` and a number, drawn at random, that together are not among `taken`. */
function freeName(prefix: string, taken: ReadonlySet<string>): string {
	const number = randomNumber({ least: 1 }, (each) => taken.has(`${prefix}${each}`));
	return `${prefix}${number}`;
}

/** The id of a new relationship of a type beside those `taken`. */
function relationshipId(type: string, taken: ReadonlySet<string>): string {
	const kind = kindOf(type);
	const single = `rId_${kind}`;
	return SINGLE.has(kind) && !taken.has(single) ? single : freeName("rId", taken);
}

/** The package with another relationship of the part at `source`, and its id. */
function addRelationship(
	pack: OfficePackage,
	source: string,
	{ type, target, isExternal }: Pick<Relationship, "type" | "target" | "isExternal">,
): { pack: OfficePackage; id: string } {
	const path = relationshipsPath(source);
	const root = findPart(pack, path) ?? element("Relationships", { xmlns: RELATIONSHIPS_NAMESPACE });
	const taken = new Set(childElements(root).map((each) => each.attributes.Id ?? ""));
	const id = relationshipId(type, taken);
	const added = element("Relationship", {
		Id: id,
		Type: type,
		Target: isExternal ? target : `/${target}`,
		TargetMode: isExternal ? "External" : undefined,
	});
	return { pack: withPart(pack, path, withChildren(root, [...root.children, added])), id };
}

/** The package with a relationship of the part at `source` to a target, the one it has already where it has one, and its id. */
export function relationshipTo(
	pack: OfficePackage,
	source: string,
	wanted: Pick<Relationship, "type" | "target" | "isExternal">,
): { pack: OfficePackage; id: string } {
	const { type, target, isExternal } = wanted;
	const known = relationshipsOf(pack, source).find(
		(each) => each.type === type && each.target === target && each.isExternal === isExternal,
	);
	return known === undefined ? addRelationship(pack, source, wanted) : { pack, id: known.id };
}

/** The package without the relationships of the part at `source` that have one of `ids`. */
export function withoutRelationships(
	pack: OfficePackage,
	source: string,
	ids: ReadonlySet<string>,
): OfficePackage {
	const path = relationshipsPath(source);
	const root = findPart(pack, path);
	if (root === undefined || ids.size === 0) return pack;
	return withPart(
		pack,
		path,
		withoutElements(root, ({ attributes }) => ids.has(attributes.Id ?? "")),
	);
}

/** The package with a relationship from the part at `source` to the one at `target`, and its id. */
export function relateParts(
	pack: OfficePackage,
	source: string,
	kind: string,
	target: string,
): { pack: OfficePackage; id: string } {
	const type = `${OFFICE_RELATIONSHIPS}/${kind}`;
	return addRelationship(pack, source, { type, target, isExternal: false });
}

/** The package with the part at `source` related to the one at `target`, in place of the first it is related to as `kind`. */
export function withRelatedPart(
	pack: OfficePackage,
	source: string,
	{ kind, target }: Pick<Relationship, "kind" | "target">,
): OfficePackage {
	const path = relationshipsPath(source);
	const root = readPart(pack, path);
	const known = relationshipsOf(pack, source).find((each) => each.kind === kind);
	const changed = childElements(root).map((each) =>
		each.attributes.Id === known?.id ? withAttribute(each, "Target", `/${target}`) : each,
	);
	return withPart(pack, path, withChildren(root, changed));
}

/** The content type of the part at `path`, its own or its extension's. */
export function contentTypeOf(pack: OfficePackage, path: string): string {
	const types = childElements(findPart(pack, CONTENT_TYPES));
	const own = types.find((each) => each.attributes.PartName === `/${path}`);
	const extension = path.split(".").at(-1)?.toLowerCase();
	const usual = types.find((each) => each.attributes.Extension?.toLowerCase() === extension);
	return (own ?? usual)?.attributes.ContentType ?? "";
}

/** The package with the content type of the part at `path` set to `type`. */
export function withContentType(pack: OfficePackage, path: string, type: string): OfficePackage {
	const root = readPart(pack, CONTENT_TYPES);
	const others = childElements(root).filter((each) => each.attributes.PartName !== `/${path}`);
	const own = element("Override", { PartName: `/${path}`, ContentType: type });
	return withPart(pack, CONTENT_TYPES, withChildren(root, [...others, own]));
}

/** The package without the parts at `paths`, their relationships and their content types. */
export function withoutParts(pack: OfficePackage, paths: ReadonlySet<string>): OfficePackage {
	const parts = new Map(pack.parts);
	for (const path of paths) {
		parts.delete(path);
		parts.delete(relationshipsPath(path));
	}
	const types = withoutElements(readPart(pack, CONTENT_TYPES), ({ attributes }) =>
		paths.has(attributes.PartName?.slice(1) ?? ""),
	);
	return { parts: parts.set(CONTENT_TYPES, types) };
}

/** A free path for a new part, such as ppt/slides/slide1834.xml for the prefix ppt/slides/slide. */
export function freePartPath(pack: OfficePackage, prefix: string, extension = ".xml"): string {
	const paths = [...pack.parts.keys()].filter((path) => path.endsWith(extension));
	const taken = new Set(paths.map((path) => path.slice(0, path.length - extension.length)));
	return `${freeName(prefix, taken)}${extension}`;
}

/** A package with no parts but its content types. */
export function emptyPackage(): OfficePackage {
	const types = element(
		"Types",
		{ xmlns: "http://schemas.openxmlformats.org/package/2006/content-types" },
		[
			element("Default", {
				Extension: "rels",
				ContentType: "application/vnd.openxmlformats-package.relationships+xml",
			}),
			element("Default", { Extension: "xml", ContentType: "application/xml" }),
		],
	);
	return { parts: new Map([[CONTENT_TYPES, types]]) };
}
