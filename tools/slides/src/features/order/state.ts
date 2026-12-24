import type { Command, Commands } from "../../model/command.ts";
import {
	changeSlide,
	currentSlide,
	documentPackage,
	objectSelection,
} from "../../model/document.ts";
import { everyObject, selectedObjects } from "../../model/object-selection.ts";
import { chosenShape, type DrawnObject } from "../../model/objects.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { identityOf, membersOf } from "../../model/placeholder.ts";
import { readPresentation } from "../../model/presentation.ts";
import { findChild, replaceElement, withChildren, type XmlElement } from "../../model/xml.ts";
import { movedInOrder, type OrderMove } from "./logic/moved-in-order.ts";

/** The slide's shape tree and the elements of its groups, each before the groups inside it. */
function containersOf(root: XmlElement, objects: readonly DrawnObject[]): XmlElement[] {
	const tree = findChild(root, "p:cSld/p:spTree");
	const groups = everyObject(objects).filter(({ kind }) => kind === "group");
	return [...(tree === undefined ? [] : [tree]), ...groups.map(({ source }) => source)];
}

/** A shape tree or group with those of its members that are among `moved` moved in its drawing order. */
function withMoved(
	container: XmlElement,
	moved: ReadonlySet<XmlElement>,
	move: OrderMove,
): XmlElement {
	const members = membersOf(container);
	const ordered = movedInOrder(members, (member) => moved.has(chosenShape(member)), move);
	if (ordered.every((member, index) => member === members[index])) return container;
	const placed = new Map(members.map((member, index) => [member, ordered[index]]));
	const children = container.children.map((child) =>
		typeof child === "string" ? child : (placed.get(child) ?? child),
	);
	return withChildren(container, children);
}

/** The names that `objects` have on the slide at `path` of `pack`. Objects that share a name in the file are told apart by their order, so a move can change them. */
function namesIn(pack: OfficePackage, path: string, objects: readonly DrawnObject[]): Set<string> {
	const identities = new Set(objects.map(({ source }) => identityOf(source)));
	const slide = readPresentation(pack).slides.find((each) => each.path === path);
	const found = everyObject(slide?.objects ?? []).filter(({ source }) =>
		identities.has(identityOf(source)),
	);
	return new Set(found.map(({ name }) => name));
}

/** Moves the selected objects in the drawing order of the slide, or of the group that holds them. */
function moveSelected(move: OrderMove): void {
	const [pack, slide, selected] = [documentPackage(), currentSlide(), selectedObjects()];
	if (pack === null || slide === undefined) return;
	const moved = new Set(selected.map(({ source }) => source));
	const root = readPart(pack, slide.path);
	const changed = containersOf(root, slide.objects).reduce(
		(current, container) => replaceElement(current, container, withMoved(container, moved, move)),
		root,
	);
	if (changed === root) return;
	const next = withPart(pack, slide.path, changed);
	const names = namesIn(next, slide.path, selected);
	changeSlide(next, { names, text: objectSelection().text });
}

function moving(move: OrderMove): Command {
	return { run: () => moveSelected(move), disabled: () => selectedObjects().length === 0 };
}

export const commands: Commands = {
	"arrange.bring-to-front": moving("front"),
	"arrange.bring-forward": moving("forward"),
	"arrange.send-to-back": moving("back"),
	"arrange.send-backward": moving("backward"),
};
