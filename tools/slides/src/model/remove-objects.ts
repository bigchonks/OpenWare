import { GLUED_ENDS } from "./copy-objects.ts";
import { relationshipIds } from "./copy-related.ts";
import { changeSlide, currentPosition, currentSlide, documentPackage } from "./document.ts";
import { fittedGroup } from "./group-frame.ts";
import { namesOf } from "./object-names.ts";
import { outermostSelected } from "./object-selection.ts";
import { chosenShape, type DrawnObject } from "./objects.ts";
import { findPart, type OfficePackage, readPart, relationshipsPath, withPart } from "./package.ts";
import { membersOf } from "./placeholder.ts";
import { withoutUnusedParts } from "./remove-slides.ts";
import { plainText } from "./text.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { replaceText } from "./text-edit.ts";
import { withoutTargets } from "./without-targets.ts";
import {
	childElements,
	findChild,
	replaceElement,
	withChildren,
	withoutElements,
	type XmlElement,
} from "./xml.ts";

/** A shape tree or group without some of the objects in it, however deep. Groups left empty go too, and others fit what they still hold. */
function withoutMembers(container: XmlElement, removed: ReadonlySet<XmlElement>): XmlElement {
	const children = childElements(container).flatMap((child) => {
		if (removed.has(chosenShape(child))) return [];
		if (child.name !== "p:grpSp") return [child];
		const left = withoutMembers(child, removed);
		if (left === child) return [child];
		return membersOf(left).length === 0 ? [] : [fittedGroup(left)];
	});
	const own = childElements(container);
	const isSame = children.length === own.length && children.every((each, at) => each === own[at]);
	return isSame ? container : withChildren(container, children);
}

/** The ids of the objects anywhere inside an element. */
function objectIds(parent: XmlElement): string[] {
	const own = parent.name === "p:cNvPr" ? [parent.attributes.id ?? ""] : [];
	return [...own, ...childElements(parent).flatMap(objectIds)];
}

/** A slide's root element without some of its objects, and without what aims at them: the ends of connectors glued to them, and their animations. */
export function withoutObjects(root: XmlElement, removed: ReadonlySet<XmlElement>): XmlElement {
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined || removed.size === 0) return root;
	const left = withoutMembers(tree, removed);
	const kept = new Set(objectIds(left));
	const lost = new Set(objectIds(tree).filter((id) => !kept.has(id)));
	const loose = withoutElements(
		left,
		({ name, attributes }) => GLUED_ENDS.has(name) && lost.has(attributes.id ?? ""),
	);
	return withoutTargets(replaceElement(root, tree, loose), lost);
}

/** The package with `root` as the slide at `path`, without the relationships that only what it lost used, and the parts that only those led to. */
export function withSlideRoot(start: OfficePackage, path: string, root: XmlElement): OfficePackage {
	const pack = withPart(start, path, root);
	const relationships = findPart(pack, relationshipsPath(path));
	const used = relationshipIds(root);
	const unused = new Set([...relationshipIds(readPart(start, path))].filter((id) => !used.has(id)));
	if (relationships === undefined || unused.size === 0) return pack;
	const left = withoutElements(relationships, ({ attributes }) => unused.has(attributes.Id ?? ""));
	return withoutUnusedParts(withPart(pack, relationshipsPath(path), left), start);
}

function holdsPlaceholderText({ placeholder, text }: DrawnObject): boolean {
	return placeholder !== null && plainText(text) !== "";
}

/** An object's element with its text taken out. */
function emptied({ source, text }: DrawnObject): XmlElement {
	const { body } = replaceText(textBody(source), {
		start: 0,
		end: plainText(text).length,
		typed: "",
		slideNumber: currentPosition() ?? 0,
	});
	return withTextBody(source, body);
}

/** Removes the selected objects in one change. A placeholder that holds text loses that first, and stays selected. */
export function removeSelectedObjects(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const objects = outermostSelected();
	const cleared = objects.filter(holdsPlaceholderText).map((object) => ({
		source: object.source,
		empty: emptied(object),
	}));
	const removed = objects.filter((object) => !holdsPlaceholderText(object));
	const root = cleared.reduce(
		(current, { source, empty }) => replaceElement(current, source, empty),
		readPart(pack, slide.path),
	);
	const left = withoutObjects(root, new Set(removed.map(({ source }) => source)));
	const next = withSlideRoot(pack, slide.path, left);
	const empties = cleared.map(({ empty }) => empty);
	changeSlide(next, { names: namesOf(next, slide.path, empties), text: null });
}
