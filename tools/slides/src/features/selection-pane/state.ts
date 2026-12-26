import type { SlidesPaneItem } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { givenText, numberFrom, optionalFlag } from "../../model/arguments.ts";
import { changeDrawingOrder } from "../../model/change-drawing-order.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { idOf } from "../../model/copy-objects.ts";
import {
	changeSlide,
	currentSlide,
	documentPackage,
	objectSelection,
	presentationNumber,
} from "../../model/document.ts";
import { namesOf } from "../../model/object-names.ts";
import {
	everyObject,
	findObject,
	groupsAround,
	objectNamed,
	selectedObjects,
	selectObjects,
} from "../../model/object-selection.ts";
import { chosenShape, type DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { identityOf } from "../../model/placeholder.ts";
import { onSlide } from "../../model/slide-command.ts";
import { closeTaskPane, openTaskPane, taskPane } from "../../model/task-pane.ts";
import { element, findChild, replaceElement, type XmlElement } from "../../model/xml.ts";
import { oneLine } from "../../shared/one-line.ts";
import { t } from "../../text.ts";

/** An object as the Selection pane lists it. */
export interface PaneItem extends SlidesPaneItem {
	readonly object: DrawnObject;
	/** Whether it is drawn: neither it nor a group around it is hidden. */
	readonly isShown: boolean;
}

/** Where a list of objects is among the groups. */
interface Level {
	readonly depth: number;
	/** Whether the groups around it are all drawn. */
	readonly isShown: boolean;
}

const ON_SLIDE: Level = { depth: 0, isShown: true };

/** The groups whose objects the pane leaves out, by `groupKey`. */
const [collapsedGroups, setCollapsedGroups] = createSignal<ReadonlySet<string>>(new Set());

/** What tells a group of the current slide from any other that was ever open. */
function groupKey(group: DrawnObject): string {
	return `${presentationNumber()} ${currentSlide()?.path} ${idOf(group)}`;
}

export function isCollapsed(group: DrawnObject): boolean {
	return collapsedGroups().has(groupKey(group));
}

export function toggleGroup(group: DrawnObject): void {
	const key = groupKey(group);
	const others = [...collapsedGroups()].filter((each) => each !== key);
	setCollapsedGroups(new Set(isCollapsed(group) ? others : [...others, key]));
}

/** Leaves out what the groups of the current slide hold. */
export function collapseGroups(): void {
	const groups = objectsNow().filter(({ kind }) => kind === "group");
	setCollapsedGroups(new Set(groups.map(groupKey)));
}

export function expandGroups(): void {
	setCollapsedGroups(new Set<string>());
}

/** The objects of the current slide and those in its groups. */
function objectsNow(): DrawnObject[] {
	return everyObject(currentSlide()?.objects ?? []);
}

/** `objects`, which are back to front, as items from the front to the back, each group before what it holds if `opens` tells so. */
function itemsOf(
	objects: readonly DrawnObject[],
	{ depth, isShown }: Level,
	opens: (group: DrawnObject) => boolean,
): PaneItem[] {
	return objects.toReversed().flatMap((object) => {
		const item = { object, name: object.name, depth, isShown: isShown && !object.hidden };
		const inside = { depth: depth + 1, isShown: item.isShown };
		return [item, ...(opens(object) ? itemsOf(object.children, inside, opens) : [])];
	});
}

/** The items that the pane shows, without those of collapsed groups. */
export function shownItems(): PaneItem[] {
	return itemsOf(currentSlide()?.objects ?? [], ON_SLIDE, (group) => !isCollapsed(group));
}

/** What the pane lists as the session's state tells it; nothing while the pane is closed. */
export function selectionPaneState(): SlidesPaneItem[] {
	if (taskPane() !== "selection-pane") return [];
	const items = itemsOf(currentSlide()?.objects ?? [], ON_SLIDE, () => true);
	return items.map(({ name, depth }) => ({ name, depth }));
}

/** The object named and those beside it, on the slide or in its group, from the front to the back. */
export function objectsBeside(name: string): DrawnObject[] {
	const beside = groupsAround(name)[0]?.children ?? currentSlide()?.objects ?? [];
	return beside.toReversed();
}

function isShown(object: DrawnObject): boolean {
	return [object, ...groupsAround(object.name)].every(({ hidden }) => !hidden);
}

/** An object's element with an attribute of its p:cNvPr set to `value`, or without it. */
function withIdentity(
	source: XmlElement,
	attribute: "name" | "hidden",
	value: string | undefined,
): XmlElement {
	const identity = findChild(identityOf(source), "p:cNvPr");
	if (identity === undefined) return source;
	const attributes = { ...identity.attributes, [attribute]: value };
	return replaceElement(source, identity, element(identity.name, attributes, identity.children));
}

function showPane(args: Arguments): void {
	const isOpen = taskPane() === "selection-pane";
	const opens = optionalFlag(args, "on") ?? !isOpen;
	if (opens) openTaskPane("selection-pane");
	else if (isOpen) closeTaskPane();
}

/** A name as an object of the current slide can take it. Throws when nothing is left of it, or when another object has it. */
function freeName(typed: string): string {
	const name = oneLine(typed);
	if (name === "") throw new Error(t("problem.object-name"));
	if (findObject(name) !== undefined) throw new Error(t("problem.object-name-taken", { name }));
	return name;
}

function renameObject(args: Arguments): void {
	const { name, source } = objectNamed(givenText(args, "object"));
	const typed = givenText(args, "name");
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined || oneLine(typed) === name) return;
	const renamed = withIdentity(source, "name", freeName(typed));
	const root = replaceElement(readPart(pack, slide.path), source, renamed);
	const next = withPart(pack, slide.path, root);
	const selected = selectedObjects().map((each) =>
		each.source === source ? renamed : each.source,
	);
	changeSlide(next, { ...objectSelection(), names: namesOf(next, slide.path, selected) });
}

/** Ends the editing of text that is no longer drawn. Its object stays selected. */
function leaveHiddenText(): void {
	const [edited] = selectedObjects();
	if (objectSelection().text === null || edited === undefined || isShown(edited)) return;
	selectObjects([edited.name]);
}

/** Hides or shows those of `objects` that are not so yet. */
function setHidden(objects: readonly DrawnObject[], hidden: boolean): void {
	const changed = objects.filter((object) => object.hidden !== hidden);
	changeObjects(
		changed.map((object) => ({ object })),
		(source) => withIdentity(source, "hidden", hidden ? "1" : undefined),
	);
	leaveHiddenText();
}

/** Shows or hides one object. An object in hidden groups shows only with them. */
function setVisible(args: Arguments): void {
	const object = objectNamed(givenText(args, "object"));
	const shows = optionalFlag(args, "on") ?? !isShown(object);
	setHidden(shows ? [object, ...groupsAround(object.name)] : [object], !shows);
}

/** Moves an object to a place among those beside it, counted from 1 at the front. */
function reorder(args: Arguments): void {
	const { name, source } = objectNamed(givenText(args, "object"));
	const count = objectsBeside(name).length;
	const place = count - numberFrom(args, "to", { least: 1, most: count });
	changeDrawingOrder((members) => {
		const from = members.findIndex((member) => chosenShape(member) === source);
		const moved = members[from];
		return moved === undefined ? members : members.toSpliced(from, 1).toSpliced(place, 0, moved);
	});
}

/** A command on an object that its arguments name, and so not one to repeat on what is selected. */
function onNamed(run: Command["run"]): Command {
	return { ...onSlide(run), repeats: () => null };
}

export const commands: Commands = {
	"arrange.selection-pane": { run: showPane },
	"object.rename": onNamed(renameObject),
	"object.visible": onNamed(setVisible),
	"object.show-all": {
		run: () => setHidden(objectsNow(), false),
		disabled: () => objectsNow().every(({ hidden }) => !hidden),
	},
	"object.hide-all": {
		// What a group holds is hidden with it, and shows again with it.
		run: () => setHidden(currentSlide()?.objects ?? [], true),
		disabled: () => (currentSlide()?.objects ?? []).every(({ hidden }) => hidden),
	},
	"object.reorder": onNamed(reorder),
};
