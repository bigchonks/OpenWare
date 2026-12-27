import { withOwnHeader } from "./blank-headers.ts";
import { bringMarks } from "./bring-marks.ts";
import { changeWithin } from "./change-paragraphs.ts";
import { type ElementChange, kindIn, renaming } from "./copy-objects.ts";
import { changeSections } from "./edit-sections.ts";
import { type HeaderPlace, headerIn, writtenKind } from "./header-place.ts";
import { newObject, withInside } from "./new-object.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withoutRelated, withRelationshipsOf } from "./package.ts";
import { storyAt } from "./places.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** The changes that give the copies of a part's objects names and ids of their own, by the elements that name them. */
function renamedObjects(
	document: OpenDocument,
	part: string,
): ReadonlyMap<XmlElement, ElementChange> {
	const objects = document.drawings
		.filter(({ paragraph }) => paragraph.story.part === part)
		.flatMap(({ drawing }) => withInside(drawing));
	const changes = objects.flatMap(({ names, name }, at) =>
		renaming({ names, ...newObject(document, kindIn(name), at + 1) }),
	);
	return new Map(changes);
}

/** The document's package with a copy of a header or footer that is linked to the section before, which its section then has of its own. */
export function unlinkHeader(document: OpenDocument, place: HeaderPlace): OfficePackage {
	const { part } = storyAt(document, headerIn(place));
	const root = changeWithin(readPart(document.pack, part), renamedObjects(document, part));
	const copy = withChildren(root, bringMarks(document, childElements(root)));
	const { pack, path } = withOwnHeader(document, place, copy);
	return withRelationshipsOf(pack, path, part);
}

/** Whether an element of a section's setup is its reference to a header or footer. */
function isReferenceTo({ side, kind }: HeaderPlace, { name, attributes }: XmlElement): boolean {
	const type = attributes["w:type"] ?? "default";
	return name === `w:${side}Reference` && type === writtenKind(kind);
}

/** The ids of the relationships to headers and footers that a document's sections have. */
function usedIds({ sections }: OpenDocument): Set<string> {
	const used = sections.flatMap(({ headers, footers }) => [
		...Object.values(headers),
		...Object.values(footers),
	]);
	return new Set(used);
}

/** The document's package without a section's own header or footer, which is then linked to the section before. */
export function linkHeader(document: OpenDocument, place: HeaderPlace): OfficePackage {
	const { main, sections } = document;
	const own = sections.slice(place.section - 1, place.section);
	const linked = changeSections(document, own, (setup) => {
		const kept = childElements(setup).filter((each) => !isReferenceTo(place, each));
		return withChildren(setup, kept);
	});
	const left = usedIds(openDocument(linked));
	const lost = [...usedIds(document)].filter((id) => !left.has(id));
	return lost.reduce((pack, id) => withoutRelated(pack, main, id), linked);
}
