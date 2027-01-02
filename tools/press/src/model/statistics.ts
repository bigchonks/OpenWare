import type { PressStatistics } from "@openware/tool-sdk/headless";
import { coreProperty, withCoreProperties } from "./core-properties.ts";
import { countParts } from "./count-parts.ts";
import { currentDocument, documentFormat, fileSize, savedPackage } from "./document.ts";
import { editingMinutes } from "./editing-time.ts";
import { withExtendedProperties } from "./extended-properties.ts";
import { userName } from "./options.ts";
import type { OfficePackage } from "./package.ts";
import { currentLayout } from "./state.ts";
import { paragraphsWithin } from "./stories.ts";
import { wholePart } from "./text-parts.ts";
import { timeNow } from "./tracking.ts";

/** What the body holds, and for how long the document has been edited. */
function countsNow() {
	const layout = currentLayout();
	const parts = paragraphsWithin(layout.document.body).map(wholePart);
	return {
		pages: layout.pages.length,
		...countParts(layout, parts),
		editingMinutes: editingMinutes(),
	};
}

/** A date that a file tells, as an ISO date, or null where it tells none. */
function dateIn(pack: OfficePackage, name: string): string | null {
	const time = Date.parse(coreProperty(pack, name));
	return Number.isNaN(time) ? null : `${new Date(time).toISOString().slice(0, -5)}Z`;
}

/** What the file that was last opened or saved tells of itself: nothing for a document never saved and for a text file. */
function toldByFile(): Pick<PressStatistics, "created" | "modified" | "lastModifiedBy"> {
	const format = documentFormat();
	if (format !== "docx" && format !== "dotx") {
		return { created: null, modified: null, lastModifiedBy: null };
	}
	// Undo brings back what the document told before it was saved, so the saved one is asked first.
	const pack = savedPackage() ?? currentDocument().pack;
	return {
		created: dateIn(pack, "dcterms:created"),
		modified: dateIn(pack, "dcterms:modified"),
		lastModifiedBy: coreProperty(pack, "cp:lastModifiedBy") || null,
	};
}

/** The counts and dates of the document as it is now. */
export function documentStatistics(): PressStatistics {
	return { ...countsNow(), ...toldByFile(), size: fileSize() };
}

/** The open document's package, telling what the document holds, and that the user saves it now. */
export function withStatistics(pack: OfficePackage): OfficePackage {
	const counts = countsNow();
	const stamped = withCoreProperties(pack, {
		"cp:lastModifiedBy": userName(),
		"dcterms:modified": timeNow(),
	});
	return withExtendedProperties(stamped, {
		TotalTime: String(counts.editingMinutes),
		Pages: String(counts.pages),
		Words: String(counts.words),
		Characters: String(counts.characters),
		CharactersWithSpaces: String(counts.charactersWithSpaces),
		Paragraphs: String(counts.paragraphs),
		Lines: String(counts.lines),
	});
}
