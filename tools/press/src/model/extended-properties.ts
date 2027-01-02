import type { OfficePackage } from "./package.ts";
import {
	type Properties,
	type PropertyPart,
	propertyIn,
	withPropertiesIn,
} from "./property-part.ts";
import { element } from "./xml.ts";

/** The part with the company, the manager and the counts of a document. */
const EXTENDED: PropertyPart = {
	kind: "extended-properties",
	path: "docProps/app.xml",
	type: "application/vnd.openxmlformats-officedocument.extended-properties+xml",
	root: element("Properties", {
		xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties",
	}),
};

/** A property that Office added to those of every package, such as Company, or "" where the document has none. */
export function extendedProperty(pack: OfficePackage, name: string): string {
	return propertyIn(pack, EXTENDED, name);
}

/** The package with properties such as Company set. Those that are "" are taken out. */
export function withExtendedProperties(pack: OfficePackage, properties: Properties): OfficePackage {
	return withPropertiesIn(pack, EXTENDED, properties);
}
