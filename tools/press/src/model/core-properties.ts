import type { OfficePackage } from "./package.ts";
import {
	type Properties,
	type PropertyPart,
	propertyIn,
	withPropertiesIn,
} from "./property-part.ts";
import { element } from "./xml.ts";

/** The part with the title, the author and the dates of a document. */
const CORE: PropertyPart = {
	kind: "core-properties",
	path: "docProps/core.xml",
	type: "application/vnd.openxmlformats-package.core-properties+xml",
	root: element("cp:coreProperties", {
		"xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
		"xmlns:dc": "http://purl.org/dc/elements/1.1/",
		"xmlns:dcterms": "http://purl.org/dc/terms/",
		"xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
	}),
};

/** A property of the document as a whole, such as dc:title, or "" where it has none. */
export function coreProperty(pack: OfficePackage, name: string): string {
	return propertyIn(pack, CORE, name);
}

/** The package with properties such as dc:title set. Those that are "" are taken out. */
export function withCoreProperties(pack: OfficePackage, properties: Properties): OfficePackage {
	return withPropertiesIn(pack, CORE, properties);
}
