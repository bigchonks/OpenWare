import {
	type OfficePackage,
	readPart,
	relateBrought,
	relationshipsOf,
	withPart,
} from "./package.ts";
import { rebuilt } from "./rebuilt.ts";
import { withIgnorable } from "./with-ignorable.ts";
import type { XmlElement } from "./xml.ts";

/** A part of a package that elements are taken from or put into. */
export interface PartPlace {
	readonly pack: OfficePackage;
	readonly path: string;
}

/** Elements, and the package of the document that they are to be put into with what they need there. */
export interface Brought {
	readonly pack: OfficePackage;
	readonly elements: readonly XmlElement[];
}

/** The package with the prefixes that another part declares declared by the part at `path` too. */
function withPrefixes({ pack, path }: PartPlace, origin: PartPlace): OfficePackage {
	const root = readPart(pack, path);
	const other = readPart(origin.pack, origin.path).attributes;
	const missing = Object.entries(other).filter(
		([name]) => name.startsWith("xmlns:") && root.attributes[name] === undefined,
	);
	if (missing.length === 0) return pack;
	const ignored = new Set((other["mc:Ignorable"] ?? "").split(" "));
	const attributes = { ...root.attributes, ...Object.fromEntries(missing) };
	const declared = missing.reduce(
		(holder, [name, namespace]) => {
			const prefix = name.slice("xmlns:".length);
			return ignored.has(prefix) ? withIgnorable(holder, prefix, namespace) : holder;
		},
		{ ...root, attributes },
	);
	return withPart(pack, path, declared);
}

/** The names of an element's attributes that hold the id of a relationship, such as r:embed. */
function relationNames({ attributes }: XmlElement): string[] {
	return Object.keys(attributes).filter((name) => name.startsWith("r:") && attributes[name] !== "");
}

/** Elements of another part made anew for the part at `path`, which gets relationships to the pictures, links and other parts that they use. */
export function bringRelations(
	target: PartPlace,
	origin: PartPlace,
	elements: readonly XmlElement[],
): Brought {
	const { path } = target;
	let pack = withPrefixes(target, origin);
	const relationships = new Map(
		relationshipsOf(origin.pack, origin.path).map((each) => [each.id, each]),
	);
	const ids = new Map<string, string | undefined>();
	const idOf = (id: string) => {
		const relationship = relationships.get(id);
		if (ids.has(id) || relationship === undefined) return ids.get(id);
		const related = relateBrought(pack, path, origin.pack, relationship);
		({ pack } = related);
		ids.set(id, related.id);
		return related.id;
	};
	const related = rebuilt(elements, (each) => {
		const names = relationNames(each);
		if (names.length === 0) return each;
		const attributes: Record<string, string> = { ...each.attributes };
		for (const name of names) {
			const id = idOf(attributes[name] ?? "");
			if (id === undefined) delete attributes[name];
			else attributes[name] = id;
		}
		return { ...each, attributes };
	});
	return { pack, elements: related };
}
