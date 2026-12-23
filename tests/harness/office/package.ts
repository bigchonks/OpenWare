import { dirname, posix } from "node:path";
import { unzip, zip } from "./binary.ts";
import { findAll, parseXml, type XmlElement } from "./xml.ts";

// Office Open XML packages, which every Office file the tests make or read is: writing one part by
// part with its content types and relationships, and reading one's parts back.

export const NS = {
	a: "http://schemas.openxmlformats.org/drawingml/2006/main",
	r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
	c: "http://schemas.openxmlformats.org/drawingml/2006/chart",
} as const;

export const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const EMU_PER_POINT = 12_700;

export function escapeXml(text: string): string {
	return text.replace(
		/[&<>"]/g,
		(character) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[character]};`,
	);
}

/** An element: `<name attributes>content</name>`, or `<name attributes/>` with no content; undefined attributes are left out. */
export function tag(
	name: string,
	attributes: Readonly<Record<string, string | number | undefined>> = {},
	...content: string[]
): string {
	const written = Object.entries(attributes)
		.filter(([, value]) => value !== undefined)
		.map(([key, value]) => ` ${key}="${escapeXml(String(value))}"`)
		.join("");
	return content.length === 0
		? `<${name}${written}/>`
		: `<${name}${written}>${content.join("")}</${name}>`;
}

export function emu(points: number): number {
	return Math.round(points * EMU_PER_POINT);
}

// Writing

/** The full URI of a relationship type: one of the officeDocument types by its last word, or a whole URI. */
export function relationshipType(type: string): string {
	return type.includes("/") ? type : `${OFFICE}/${type}`;
}

/** An Office Open XML package being made: its parts, their content types and their relationships. */
export class Package {
	private readonly parts: [string, string, string | Uint8Array][] = [];
	private readonly relationships = new Map<string, string[]>();
	private readonly defaults = new Map([
		["rels", "application/vnd.openxmlformats-package.relationships+xml"],
		["xml", "application/xml"],
	]);

	private readonly family: string;

	/** `family` is what add's short content types belong to, such as presentationml or wordprocessingml. */
	constructor(family = "") {
		this.family = family;
	}

	/** Adds a part at `path` with its content type: the family's by its last part, such as slide+xml, or a whole one; a part of the type `xml` only, as customXml's items are, takes the default. */
	add(path: string, type: string | undefined, content: string | Uint8Array): void {
		this.parts.push([path, type === undefined ? "" : this.contentType(type), content]);
	}

	private contentType(type: string): string {
		return type.includes("/")
			? type
			: `application/vnd.openxmlformats-officedocument.${this.family}.${type}`;
	}

	/** Gives every part with the extension the content type. */
	byDefault(extension: string, type: string): void {
		this.defaults.set(extension, type);
	}

	/** Relates `source` (empty for the package) to `target`, a part path, and returns the relationship's id. */
	relate(source: string, type: string, target: string): string {
		const relative = posix.relative(source === "" ? "" : dirname(source), target);
		return this.addRelationship(source, { Type: relationshipType(type), Target: relative });
	}

	/** Relates `source` to an address outside the package, such as a web page, and returns the relationship's id. */
	link(source: string, type: string, address: string): string {
		return this.addRelationship(source, {
			Type: relationshipType(type),
			Target: address,
			TargetMode: "External",
		});
	}

	private addRelationship(source: string, attributes: Record<string, string>): string {
		const list = this.relationships.get(source) ?? [];
		this.relationships.set(source, list);
		const id = `rId${list.length + 1}`;
		list.push(tag("Relationship", { Id: id, ...attributes }));
		return id;
	}

	/** The content of the parts added as text so far. */
	texts(): string[] {
		return this.parts.flatMap(([, , content]) => (typeof content === "string" ? [content] : []));
	}

	bytes(): Uint8Array {
		const types = tag(
			"Types",
			{ xmlns: "http://schemas.openxmlformats.org/package/2006/content-types" },
			...[...this.defaults].map(([Extension, ContentType]) =>
				tag("Default", { Extension, ContentType }),
			),
			...this.parts
				.filter(([, type]) => type !== "")
				.map(([path, ContentType]) => tag("Override", { PartName: `/${path}`, ContentType })),
		);
		const rels = [...this.relationships].map(([source, list]): [string, string] => {
			const path =
				source === "" ? "_rels/.rels" : `${dirname(source)}/_rels/${posix.basename(source)}.rels`;
			return [
				path,
				HEAD +
					tag(
						"Relationships",
						{ xmlns: "http://schemas.openxmlformats.org/package/2006/relationships" },
						...list,
					),
			];
		});
		return zip([
			["[Content_Types].xml", HEAD + types],
			...rels,
			...this.parts.map(([path, , content]): [string, string | Uint8Array] => [path, content]),
		]);
	}
}

// Reading

export interface Relationship {
	readonly id: string;
	/** The whole type URI, such as http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide. */
	readonly type: string;
	/** The target's part path, such as ppt/slides/slide1.xml, or for an external target its URL. */
	readonly target: string;
	readonly external: boolean;
}

/** An Office Open XML package: a .pptx, .potx, .ppsx, .thmx or .xlsx file. */
export interface OoxmlPackage {
	/** Every part's path, such as ppt/slides/slide1.xml, as the archive orders them. */
	readonly paths: readonly string[];
	has(path: string): boolean;
	/** A part's bytes; throws when there is no such part. */
	bytes(path: string): Uint8Array;
	text(path: string): string;
	xml(path: string): XmlElement;
	/** The content type [Content_Types].xml gives the part: its Override, else its extension's Default. */
	contentType(path: string): string | undefined;
	/** The relationships of the part at `path`, or of the package itself for "". */
	relationships(path: string): readonly Relationship[];
	/** The part `path` relates to with relationship `id`, or the first of a type when `id` ends with the type's last word, such as slideLayout. */
	related(path: string, id: string): string | undefined;
}

/** A package's parts and relationships. Throws when it is not a ZIP archive or names parts it lacks. */
export function openPackage(bytes: Uint8Array): OoxmlPackage {
	const files = unzip(bytes);
	const parsed = new Map<string, XmlElement>();
	const part = (path: string): Uint8Array => {
		const found = files.get(path);
		if (found === undefined) throw new Error(`The package has no part ${path}`);
		return found;
	};
	const xml = (path: string): XmlElement => {
		const cached = parsed.get(path) ?? parseXml(new TextDecoder().decode(part(path)));
		parsed.set(path, cached);
		return cached;
	};
	const types = xml("[Content_Types].xml");
	const relationships = (path: string): Relationship[] => {
		const rels =
			path === "" ? "_rels/.rels" : `${dirname(path)}/_rels/${posix.basename(path)}.rels`;
		if (!files.has(rels)) return [];
		return findAll(xml(rels), "Relationship").map(({ attributes }) => {
			const external = attributes.TargetMode === "External";
			const target = attributes.Target ?? "";
			const resolved = external
				? target
				: target.startsWith("/")
					? target.slice(1)
					: posix.normalize(posix.join(path === "" ? "" : dirname(path), target));
			return { id: attributes.Id ?? "", type: attributes.Type ?? "", target: resolved, external };
		});
	};
	return {
		paths: [...files.keys()],
		has: (path) => files.has(path),
		bytes: part,
		text: (path) => new TextDecoder().decode(part(path)),
		xml,
		contentType: (path) => {
			const override = findAll(types, "Override").find(
				(each) => each.attributes.PartName?.toLowerCase() === `/${path}`.toLowerCase(),
			);
			const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
			return (
				override?.attributes.ContentType ??
				findAll(types, "Default").find(
					(each) => each.attributes.Extension?.toLowerCase() === extension,
				)?.attributes.ContentType
			);
		},
		relationships,
		related: (path, id) =>
			relationships(path).find((each) => each.id === id || each.type.endsWith(`/${id}`))?.target,
	};
}

/**
 * What is wrong with a package as Office Open XML: a part with no content type, a relationship to
 * a part it lacks, or a part that is not well-formed XML. Empty when nothing is.
 */
export function packageProblems(pack: OoxmlPackage): string[] {
	const parts = pack.paths.filter(
		(path) => !path.endsWith(".rels") && path !== "[Content_Types].xml",
	);
	const untyped = parts
		.filter((path) => pack.contentType(path) === undefined)
		.map((path) => `${path} has no content type`);
	const malformed = pack.paths
		.filter((path) => /\.(xml|rels)$/.test(path))
		.flatMap((path) => {
			try {
				pack.xml(path);
				return [];
			} catch (error) {
				return [`${path}: ${(error as Error).message}`];
			}
		});
	const missing = ["", ...parts].flatMap((source) =>
		pack
			.relationships(source)
			.filter(({ target, external }) => !external && !pack.has(target))
			.map(
				({ id, target }) => `${source || "the package"} relates ${id} to ${target}, which it lacks`,
			),
	);
	const named = findAll(pack.xml("[Content_Types].xml"), "Override")
		.map((override) => (override.attributes.PartName ?? "").slice(1))
		.filter((path) => !pack.has(path))
		.map((path) => `[Content_Types].xml names ${path}, which the package lacks`);
	return [...untyped, ...malformed, ...missing, ...named];
}
