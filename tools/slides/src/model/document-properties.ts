import type { OfficePackage } from "./package.ts";
import {
	type Property,
	type PropertyPart,
	readProperty,
	withPropertyValues,
} from "./property-part.ts";
import { element } from "./xml.ts";

const CORE = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
const DUBLIN_CORE = "http://purl.org/dc/elements/1.1/";

/** The part that holds them. */
const CORE_PART: PropertyPart = {
	path: "docProps/core.xml",
	contentType: "application/vnd.openxmlformats-package.core-properties+xml",
	relationship:
		"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
	root: element("cp:coreProperties", { "xmlns:cp": CORE, "xmlns:dc": DUBLIN_CORE }),
};

const PROPERTIES = {
	title: { name: "dc:title", namespace: DUBLIN_CORE },
	subject: { name: "dc:subject", namespace: DUBLIN_CORE },
	author: { name: "dc:creator", namespace: DUBLIN_CORE },
	tags: { name: "cp:keywords", namespace: CORE },
	categories: { name: "cp:category", namespace: CORE },
	comments: { name: "dc:description", namespace: DUBLIN_CORE },
} as const satisfies Readonly<Record<string, Property>>;

type PropertyName = keyof typeof PROPERTIES;

/** What the file says of the presentation. Each is empty where it says nothing. */
export type DocumentProperties = Readonly<Record<PropertyName, string>>;

/** Reads what a presentation's file says of it, such as its title and author. */
export function documentProperties(pack: OfficePackage): DocumentProperties {
	const read = (name: PropertyName) => readProperty(pack, CORE_PART, PROPERTIES[name]);
	return {
		title: read("title"),
		subject: read("subject"),
		author: read("author"),
		tags: read("tags"),
		categories: read("categories"),
		comments: read("comments"),
	};
}

/** The package with some of its document properties set. The same package when it has them already. */
export function withDocumentProperties(
	pack: OfficePackage,
	given: Partial<DocumentProperties>,
): OfficePackage {
	const names = Object.keys(PROPERTIES) as PropertyName[];
	const values = names.flatMap((name) => {
		const value = given[name];
		return value === undefined ? [] : [[PROPERTIES[name], value] as const];
	});
	return withPropertyValues(pack, CORE_PART, new Map(values));
}
