import { freeId } from "./add-object.ts";
import { emptyPlaceholder } from "./empty-placeholder.ts";
import {
	freePartPath,
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { withNotesMaster } from "./page-masters.ts";
import { placeholderOf, shapesOf } from "./placeholder.ts";
import { masterColours, placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { type FooterType, shownFooters } from "./shown-footers.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { element, findChild, replaceElement, withChildren, type XmlElement } from "./xml.ts";

const NOTES_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml";

function imageShape(id: number): XmlElement {
	return placeholderShape({
		id,
		name: "Slide Image Placeholder",
		mark: element("p:ph", { type: "sldImg" }),
	});
}

function bodyShape(id: number): XmlElement {
	return placeholderShape({
		id,
		name: "Notes Placeholder",
		mark: element("p:ph", { type: "body", idx: 1 }),
		text: [element("a:bodyPr"), element("a:lstStyle"), element("a:p")],
	});
}

/** What a notes page shows besides the slide and its notes until the Header and Footer dialog changes that. */
const USUAL_FOOTERS: readonly FooterType[] = ["sldNum"];

/** A notes page without notes: the slide's image, the notes, and the header, date, footer and page number that notes pages show, all but the notes where `master` has them. */
function notesXml(master: XmlElement): XmlElement {
	const places = shapesOf(master);
	const isOfType = (shape: XmlElement, type: string) => placeholderOf(shape)?.type === type;
	const footers = (shownFooters(master) ?? USUAL_FOOTERS).flatMap((type) =>
		places
			.filter((shape) => isOfType(shape, type))
			.map((place) => (id: number) => emptyPlaceholder(place, { id, number: id - 1 })),
	);
	const shapes = [
		...(places.some((shape) => isOfType(shape, "sldImg")) ? [imageShape] : []),
		bodyShape,
		...footers,
	];
	return element("p:notes", SHEET_NAMESPACES, [
		element("p:cSld", {}, [shapeTree(shapes.map((shape, index) => shape(index + 2)))]),
		masterColours(),
	]);
}

/** Gives the slide at `slidePath` a notes page as the notes master lays it out, unless it has one. Gives the page's path too. */
export function withNotesPage(
	start: OfficePackage,
	slidePath: string,
): { pack: OfficePackage; path: string } {
	const known = relatedPart(start, slidePath, "notesSlide");
	if (known !== undefined) return { pack: start, path: known };
	const master = withNotesMaster(start);
	const path = freePartPath(master.pack, "ppt/notesSlides/notesSlide");
	let pack = withPart(master.pack, path, notesXml(readPart(master.pack, master.path)));
	pack = withContentType(pack, path, NOTES_TYPE);
	pack = relateParts(pack, path, "notesMaster", master.path).pack;
	pack = relateParts(pack, path, "slide", slidePath).pack;
	return { pack: relateParts(pack, slidePath, "notesSlide", path).pack, path };
}

function bodyIn(root: XmlElement): XmlElement | undefined {
	return shapesOf(root).find((shape) => placeholderOf(shape)?.type === "body");
}

/** A notes page with the placeholder for the notes, which a page made elsewhere may lack. */
function withBody(root: XmlElement): XmlElement {
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined || bodyIn(root) !== undefined) return root;
	const body = bodyShape(freeId(tree));
	return replaceElement(root, tree, withChildren(tree, [...tree.children, body]));
}

/** Changes the p:txBody that holds the notes of the slide at `slidePath`, which gets a notes page if it has none. */
export function changeNotesBody(
	start: OfficePackage,
	slidePath: string,
	change: (body: XmlElement) => XmlElement,
): OfficePackage {
	const { pack, path } = withNotesPage(start, slidePath);
	const root = withBody(readPart(pack, path));
	const shape = bodyIn(root);
	if (shape === undefined) return pack;
	const changed = withTextBody(shape, change(textBody(shape)));
	return withPart(pack, path, replaceElement(root, shape, changed));
}
