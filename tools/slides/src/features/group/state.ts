import { freeNumber, highestId, withInFront } from "../../model/add-object.ts";
import type { Commands } from "../../model/command.ts";
import { idOf } from "../../model/copy-objects.ts";
import { changeSlide, currentSlide, documentPackage } from "../../model/document.ts";
import { fittedGroup } from "../../model/group-frame.ts";
import { movingObjects } from "../../model/move-objects.ts";
import { namesOf } from "../../model/object-names.ts";
import { groupsAround, selectedObjects } from "../../model/object-selection.ts";
import { chosenShape, type DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { membersOf } from "../../model/placeholder.ts";
import { releasedShape } from "../../model/released-shape.ts";
import { groupHead } from "../../model/sheet-xml.ts";
import { setUngrouped, type Ungrouped, ungrouped } from "../../model/ungrouped.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withAttribute,
	withChildren,
	withoutElements,
	type XmlElement,
} from "../../model/xml.ts";

/** The fewest objects that make a group. */
const FEWEST = 2;

/** A slide's root element as a command changes it, and the elements of the objects to select on it. */
interface Changed {
	readonly root: XmlElement;
	readonly selected: readonly XmlElement[];
}

/** An ungrouped group with those of its objects that still lie together, back to front. */
interface Regrouping {
	readonly group: Ungrouped;
	readonly members: readonly DrawnObject[];
}

/** Changes the current slide in one change to the presentation. */
function changeRoot(change: (root: XmlElement) => Changed): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const { root, selected } = change(readPart(pack, slide.path));
	const next = withPart(pack, slide.path, root);
	changeSlide(next, { names: namesOf(next, slide.path, selected), text: null });
}

/** The shape tree or group inside `parent` that holds an object. */
function holderOf(parent: XmlElement, object: XmlElement): XmlElement | undefined {
	const children = childElements(parent);
	if (children.some((each) => chosenShape(each) === object)) return parent;
	for (const child of children) {
		const holder = holderOf(child, object);
		if (holder !== undefined) return holder;
	}
	return undefined;
}

/** `root` with what `make` gives for objects that lie together in place of the frontmost of them, and the others taken out. */
function withReplaced(
	root: XmlElement,
	objects: readonly DrawnObject[],
	make: (members: readonly XmlElement[]) => readonly XmlElement[],
): XmlElement {
	const sources = new Set(objects.map(({ source }) => source));
	const [first] = sources;
	const holder = first === undefined ? undefined : holderOf(root, first);
	if (holder === undefined) return root;
	const members = childElements(holder).filter((each) => sources.has(chosenShape(each)));
	const front = members.at(-1);
	const children = childElements(holder).flatMap((each) => {
		if (each === front) return make(members);
		return members.includes(each) ? [] : [each];
	});
	return replaceElement(root, holder, withChildren(holder, children));
}

/** Puts objects that lie together into a group, whose element without them is `shell`. */
function withGroup(root: XmlElement, objects: readonly DrawnObject[], shell: XmlElement): Changed {
	const selected: XmlElement[] = [];
	const grouped = withReplaced(root, objects, (members) => {
		selected.push(fittedGroup(withInFront(shell, members)));
		return selected;
	});
	return { root: grouped, selected };
}

/** The selected objects that can make a group: two or more that lie together, and no placeholder. */
function groupable(): DrawnObject[] {
	const selected = selectedObjects();
	const holders = new Set(selected.map(({ name }) => groupsAround(name)[0]?.name));
	const isGroupable =
		selected.length >= FEWEST &&
		holders.size === 1 &&
		selected.every(({ placeholder }) => placeholder === null);
	return isGroupable ? selected : [];
}

/** Forgets the ungrouped groups of the current slide that held one of `objects`, which now belong to another. */
function forgetGroupsOf(objects: readonly DrawnObject[]): void {
	const path = currentSlide()?.path;
	const ids = objects.map(idOf);
	setUngrouped((groups) =>
		groups.filter((group) => group.path !== path || !ids.some((id) => group.ids.has(id))),
	);
}

function group(): void {
	const objects = groupable();
	const name = `Group ${freeNumber(currentSlide()?.objects ?? [])}`;
	changeRoot((root) => {
		const shell = element("p:grpSp", {}, groupHead({ id: highestId(root) + 1, name }));
		return withGroup(root, objects, shell);
	});
	forgetGroupsOf(objects);
}

/** The selected groups that are not inside another selected one, back to front. */
function selectedGroups(): DrawnObject[] {
	return movingObjects().filter(({ kind }) => kind === "group");
}

/** The elements of a group's objects as they are outside of it. */
function releasedMembers(source: XmlElement): XmlElement[] {
	return membersOf(source).map((member) => {
		const shape = chosenShape(member);
		return replaceElement(member, shape, releasedShape(shape, source));
	});
}

/** What Regroup needs to know of a group of the slide at `path`. */
function remembered({ source, children }: DrawnObject, path: string): Ungrouped {
	const members = new Set(membersOf(source));
	const empty = childElements(source).filter((each) => !members.has(each));
	const shell = withoutElements(withChildren(source, empty), ({ name }) => name === "a:xfrm");
	return { path, shell, ids: new Set(children.map(idOf)) };
}

function ungroup(): void {
	const [groups, path] = [selectedGroups(), currentSlide()?.path];
	if (path === undefined) return;
	const others = selectedObjects().filter((object) => !groups.includes(object));
	const released = groups.flatMap(({ children }) => children);
	changeRoot((root) => ({
		root: groups.reduce(
			(current, each) => withReplaced(current, [each], () => releasedMembers(each.source)),
			root,
		),
		selected: [...released, ...others].map(({ source }) => source),
	}));
	setUngrouped((known) => [...known, ...groups.map((each) => remembered(each, path))]);
}

/** The group that an object last belonged to, with the objects of it that still lie beside this one. */
function regroupingOf(object: DrawnObject): Regrouping | undefined {
	const slide = currentSlide();
	const group = ungrouped().findLast(
		({ path, ids }) => path === slide?.path && ids.has(idOf(object)),
	);
	if (group === undefined) return undefined;
	const beside = groupsAround(object.name)[0]?.children ?? slide?.objects ?? [];
	const members = beside.filter((each) => group.ids.has(idOf(each)));
	return members.length < FEWEST ? undefined : { group, members };
}

/** The groups that the selected objects last belonged to, each once. */
function regroupings(): Regrouping[] {
	const found = selectedObjects().flatMap((object) => regroupingOf(object) ?? []);
	return [...new Map(found.map((each) => [each.group, each])).values()];
}

function holdsId(parent: XmlElement, id: string | undefined): boolean {
	const isHolder = parent.name === "p:cNvPr" && parent.attributes.id === id;
	return isHolder || childElements(parent).some((each) => holdsId(each, id));
}

/** A group's element with an id that nothing else on the slide has: its old one, or a new one where another object took that. */
function withFreeId(shell: XmlElement, root: XmlElement): XmlElement {
	const identity = findChild(shell, "p:nvGrpSpPr/p:cNvPr");
	if (identity === undefined || !holdsId(root, identity.attributes.id)) return shell;
	const renumbered = withAttribute(identity, "id", String(highestId(root) + 1));
	return replaceElement(shell, identity, renumbered);
}

function regroup(): void {
	const found = regroupings();
	changeRoot((root) =>
		found.reduce<Changed>(
			(current, { group: { shell }, members }) => {
				const next = withGroup(current.root, members, withFreeId(shell, current.root));
				return { root: next.root, selected: [...current.selected, ...next.selected] };
			},
			{ root, selected: [] },
		),
	);
	forgetGroupsOf(found.flatMap(({ members }) => members));
}

export const commands: Commands = {
	"arrange.group": { run: group, disabled: () => groupable().length === 0 },
	"arrange.ungroup": { run: ungroup, disabled: () => selectedGroups().length === 0 },
	"arrange.regroup": { run: regroup, disabled: () => regroupings().length === 0 },
};
