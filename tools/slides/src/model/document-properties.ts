import { findPart, type OfficePackage, relatedPart } from "./package.ts";
import { findChild, textInside } from "./xml.ts";

/** What the file says of the presentation. Each is empty where it says nothing. */
interface DocumentProperties {
	readonly title: string;
	readonly author: string;
	readonly subject: string;
	readonly tags: string;
}

/** Reads the title, author, subject and tags that a presentation's file keeps. */
export function documentProperties(pack: OfficePackage): DocumentProperties {
	const root = findPart(pack, relatedPart(pack, "", "core-properties") ?? "");
	const read = (name: string) => textInside(findChild(root, name)).trim();
	return {
		title: read("dc:title"),
		author: read("dc:creator"),
		subject: read("dc:subject"),
		tags: read("cp:keywords"),
	};
}
