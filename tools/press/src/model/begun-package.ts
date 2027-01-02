import { withCoreProperties } from "./core-properties.ts";
import { withExtendedProperties } from "./extended-properties.ts";
import { userName } from "./options.ts";
import type { OfficePackage } from "./package.ts";
import { timeNow } from "./tracking.ts";

/** A package as that of a document which the user starts now, without what it tells of the file it was made from. */
export function begunPackage(pack: OfficePackage): OfficePackage {
	const begun = withCoreProperties(pack, {
		"dc:creator": userName(),
		"cp:lastModifiedBy": "",
		"dcterms:created": timeNow(),
		"dcterms:modified": "",
	});
	return withExtendedProperties(begun, { TotalTime: "" });
}
