import { unzipSync, type Zippable, zipSync } from "fflate";
import { parseXml } from "./parse-xml.ts";
import type { PictureInfo } from "./picture-file.ts";
import { randomId } from "./random-id.ts";
import { withWord2010 } from "./with-ignorable.ts";
import {
	childElements,
	childrenNamed,
	element,
	withChildren,
	writeXml,
	type XmlElement,
} from "./xml.ts";

/**
 * An Office Open XML package: its parts by path, such as word/document.xml. A part keeps the
 * bytes it was read with until an edit gives it a new root element, so what the tool does not
 * change is written back as it was. Packages never change: an edit makes a new one.
 */
export interface OfficePackage {
	readonly parts: ReadonlyMap<string, Uint8Array | XmlElement>;
}

export interface Relationship {
	readonly id: string;
	/** The last word of its type, such as styles, which the standard's two variants share. */
	readonly kind: string;
	/** The path of the part it leads to, an address outside the package, or # and a bookmark's name. */
	readonly target: string;
}

const CONTENT_TYPES = "[Content_Types].xml";
const RELATIONSHIPS_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** What the types of the relationships that the standard does not name start with, by their last words. */
const OTHER_RELATIONSHIPS: Readonly<Record<string, string>> = {
	"core-properties": "http://schemas.openxmlformats.org/package/2006/relationships/metadata",
	commentsExtended: "http://schemas.microsoft.com/office/2011/relationships",
	chartEx: "http://schemas.microsoft.com/office/2014/relationships",
};

/**
 * The kinds of part that a document has one of at the most. Two people who add one at the same
 * moment add the same, which is there once when what they did comes together.
 */
const ONLY_ONE: ReadonlySet<string> = new Set([
	...["officeDocument", "core-properties", "extended-properties"],
	...["theme", "settings", "styles", "numbering"],
	...["footnotes", "endnotes", "comments", "commentsExtended"],
]);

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
		const data = part instanceof Uint8Array ? part : writeXml(withWord2010(part));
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

/** The package with `root` as the content of the part at `path`. */
export function withPart(pack: OfficePackage, path: string, root: XmlElement): OfficePackage {
	return { parts: new Map(pack.parts).set(path, root) };
}

/** A path that starts with `prefix` and a number, and that no part has with any extension. */
export function freePath({ parts }: OfficePackage, prefix: string, extension: string): string {
	const taken = new Set([...parts.keys()].map((path) => path.replace(/\.[^./]*$/, "")));
	return `${freeName(prefix, taken)}${extension}`;
}

/** The package with a picture at a path of its own, related to the part at `source`, and that relationship's id. */
export function withPicture(
	pack: OfficePackage,
	source: string,
	{ bytes, extension, type }: Pick<PictureInfo, "extension" | "type"> & { bytes: Uint8Array },
): { pack: OfficePackage; id: string } {
	const path = freePath(pack, "word/media/image", `.${extension}`);
	const held = { parts: new Map(pack.parts).set(path, bytes) };
	return relateParts(withContentType(held, path, type), source, "image", path);
}

/** The path of the part holding the relationships of the part at `path`, or of the package for "". */
function relationshipsPath(path: string): string {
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

function readRelationship(source: string, { attributes }: XmlElement): Relationship {
	const target = attributes.Target ?? "";
	const isWhole = attributes.TargetMode === "External" || target.startsWith("#");
	return {
		id: attributes.Id ?? "",
		kind: (attributes.Type ?? "").split("/").at(-1) ?? "",
		target: isWhole ? target : resolveTarget(source, target),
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

/** `prefix` and a number, together not among `taken`. */
function freeName(prefix: string, taken: ReadonlySet<string>): string {
	return `${prefix}${randomId((number) => taken.has(`${prefix}${number}`))}`;
}

/** The id of a new relationship, which a part that there is one of has the same whoever adds it. */
function relationshipId(kind: string, taken: ReadonlySet<string>): string {
	const usual = `rId-${kind}`;
	return ONLY_ONE.has(kind) && !taken.has(usual) ? usual : freeName("rId", taken);
}

/** The package with a relationship of the part at `source`, and its id. */
function withRelationship(
	pack: OfficePackage,
	source: string,
	kind: string,
	target: Readonly<Record<string, string | undefined>>,
): { pack: OfficePackage; id: string } {
	const path = relationshipsPath(source);
	const root = findPart(pack, path) ?? element("Relationships", { xmlns: RELATIONSHIPS_NAMESPACE });
	const taken = new Set(childElements(root).map((each) => each.attributes.Id ?? ""));
	const id = relationshipId(kind, taken);
	const added = element("Relationship", {
		Id: id,
		Type: `${OTHER_RELATIONSHIPS[kind] ?? OFFICE_RELATIONSHIPS}/${kind}`,
		...target,
	});
	return { pack: withPart(pack, path, withChildren(root, [...root.children, added])), id };
}

/** The package with a relationship from the part at `source` to the one at `target`, and its id. */
export function relateParts(
	pack: OfficePackage,
	source: string,
	kind: string,
	target: string,
): { pack: OfficePackage; id: string } {
	return withRelationship(pack, source, kind, { Target: `/${target}` });
}

/**
 * The package with a hyperlink from the part at `source` to an address, or to # and a bookmark's
 * name, and its id. One that leads there already serves again.
 */
export function relateLink(
	pack: OfficePackage,
	source: string,
	target: string,
): { pack: OfficePackage; id: string } {
	const known = relationshipsOf(pack, source).find(
		(each) => each.kind === "hyperlink" && each.target === target,
	);
	if (known !== undefined) return { pack, id: known.id };
	const mode = target.startsWith("#") ? undefined : "External";
	return withRelationship(pack, source, "hyperlink", { Target: target, TargetMode: mode });
}

/** The package where the part at `path` has the relationships of the one at `source` by their ids, and its own only by their kinds. */
export function withRelationshipsOf(
	pack: OfficePackage,
	path: string,
	source: string,
): OfficePackage {
	const relationships = (part: string) =>
		childrenNamed(findPart(pack, relationshipsPath(part)), "Relationship");
	const own = relationships(path).map(({ attributes }) =>
		element("Relationship", { ...attributes, Id: `own-${attributes.Id}` }),
	);
	const taken = relationships(source).map((each) => {
		const { target } = readRelationship(source, each);
		const isInside = each.attributes.TargetMode !== "External" && !target.startsWith("#");
		return element("Relationship", {
			...each.attributes,
			Target: isInside ? `/${target}` : target,
		});
	});
	const root = element("Relationships", { xmlns: RELATIONSHIPS_NAMESPACE }, [...own, ...taken]);
	return withPart(pack, relationshipsPath(path), root);
}

/** The paths of the parts that have relationships, "" for the package itself. */
function relatedSources({ parts }: OfficePackage): string[] {
	return [...parts.keys()].flatMap((path) => {
		const [, folder, name] = /^(.*\/)?_rels\/([^/]*)\.rels$/.exec(path) ?? [];
		return name === undefined ? [] : [`${folder ?? ""}${name}`];
	});
}

/** The package without a relationship of the part at `source`, and without the part it leads to where no other does. */
export function withoutRelated(pack: OfficePackage, source: string, id: string): OfficePackage {
	const path = relationshipsPath(source);
	const root = findPart(pack, path);
	const target = relationshipsOf(pack, source).find((each) => each.id === id)?.target;
	if (root === undefined || target === undefined) return pack;
	const others = childElements(root).filter((each) => each.attributes.Id !== id);
	const rest = withPart(pack, path, withChildren(root, others));
	const left = relatedSources(rest).flatMap((each) => relationshipsOf(rest, each));
	if (left.some((each) => each.target === target)) return rest;
	const parts = new Map(rest.parts);
	parts.delete(target);
	parts.delete(relationshipsPath(target));
	const types = readPart(pack, CONTENT_TYPES);
	const kept = childElements(types).filter((each) => each.attributes.PartName !== `/${target}`);
	return withPart({ parts }, CONTENT_TYPES, withChildren(types, kept));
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

/** A package that parts are brought to from another one, and where those brought so far are in it, by their paths in that one. */
interface BroughtParts {
	pack: OfficePackage;
	readonly paths: Map<string, string>;
}

/** Brings a part and those it leads to. One that the package has already serves again. */
function bringInto(brought: BroughtParts, origin: OfficePackage, path: string): string | undefined {
	const part = origin.parts.get(path);
	const known = brought.paths.get(path);
	if (part === undefined || known !== undefined) return known;
	const held = [...brought.pack.parts].find(([, each]) => each === part);
	if (held !== undefined) {
		brought.paths.set(path, held[0]);
		return held[0];
	}
	const [, prefix = path, extension = ""] = /^(.*?)\d*(\.[^./]*)$/.exec(path) ?? [];
	const to = freePath(brought.pack, prefix, extension);
	brought.paths.set(path, to);
	const added = { parts: new Map(brought.pack.parts).set(to, part) };
	brought.pack = withContentType(added, to, contentTypeOf(origin, path));
	bringRelationships(brought, origin, path);
	return to;
}

/** Brings the relationships of a part that was brought, and the parts that they lead to. */
function bringRelationships(brought: BroughtParts, origin: OfficePackage, path: string): void {
	const own = childrenNamed(findPart(origin, relationshipsPath(path)), "Relationship");
	if (own.length === 0) return;
	const relationships = own.flatMap((each) => {
		if (each.attributes.TargetMode === "External") return [each];
		const target = bringInto(brought, origin, readRelationship(path, each).target);
		if (target === undefined) return [];
		return [{ ...each, attributes: { ...each.attributes, Target: `/${target}` } }];
	});
	const root = element("Relationships", { xmlns: RELATIONSHIPS_NAMESPACE }, relationships);
	const to = brought.paths.get(path) ?? path;
	brought.pack = withPart(brought.pack, relationshipsPath(to), root);
}

/**
 * The package where the part at `path` leads to what a relationship of a part of another package
 * does, and the id of its relationship, which is undefined where there is nothing to lead to.
 */
export function relateBrought(
	pack: OfficePackage,
	path: string,
	origin: OfficePackage,
	{ kind, target }: Relationship,
): { pack: OfficePackage; id: string | undefined } {
	if (kind === "hyperlink") return relateLink(pack, path, target);
	const brought = { pack, paths: new Map<string, string>() };
	const to = bringInto(brought, origin, target);
	if (to === undefined) return { pack, id: undefined };
	const known = relationshipsOf(brought.pack, path).find(
		(each) => each.kind === kind && each.target === to,
	);
	if (known !== undefined) return { pack: brought.pack, id: known.id };
	return relateParts(brought.pack, path, kind, to);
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
