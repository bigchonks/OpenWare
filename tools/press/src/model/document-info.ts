import { coreProperty } from "./core-properties.ts";
import type { OfficePackage } from "./package.ts";
import { plainFieldName } from "./page-fields.ts";

/** What a field that tells of the document as a whole reads in a file named `file`, or undefined for another field and for what the document does not tell. */
export function documentInfo(pack: OfficePackage, code: string, file: string): string | undefined {
	switch (plainFieldName(code)) {
		case "FILENAME":
			return file;
		case "AUTHOR":
			return coreProperty(pack, "dc:creator") || undefined;
		case "TITLE":
			return coreProperty(pack, "dc:title") || undefined;
		default:
			return undefined;
	}
}
