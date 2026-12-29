import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { optionalFlag, requiredText, wholeNumber } from "../../model/arguments.ts";
import { changeNames } from "../../model/change-names.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { objectNamed } from "../../model/delete-objects.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { dragInRows } from "../../model/drag-in-rows.ts";
import type { Drawing } from "../../model/drawing.ts";
import { type DrawnObject, drawnObjects, isOutOfSight } from "../../model/drawn-objects.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { isFloating } from "../../model/floating-selection.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { AnchoredDrawing } from "../../model/open-document.ts";
import { orderAmong, orderInGroup } from "../../model/order-objects.ts";
import type { OfficePackage } from "../../model/package.ts";
import { isCell, type Where } from "../../model/places.ts";
import type { Selection } from "../../model/selection.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { orderedObjects, selectedPage } from "../../model/state.ts";
import { hidesFloating, isReading } from "../../model/view.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { movedTo } from "./logic/moved-to.ts";
import { placeAtGap } from "./logic/place-at-gap.ts";

const PANE = "arrange.selection-pane";
const RENAME = "object.rename";
const SHOW = "object.visible";
const SHOW_ALL = "object.show-all";
const HIDE_ALL = "object.hide-all";
const REORDER = "object.reorder";

// The pane

/** Whether the side panel shows the Selection pane. */
export function isSelectionPaneOpen(): boolean {
	return sidePane() === "selection" && !isReading();
}

function showPane(on: boolean): void {
	if (on) setSidePane("selection");
	else if (sidePane() === "selection") setSidePane(null);
}

/** Whether the view shows no objects to list, or, as Read Mode, no side panel. */
function hasNoList(): boolean {
	return hidesFloating() || isReading();
}

const pane: Command = {
	run: (args) => showPane(optionalFlag(args, "on") ?? !isSelectionPaneOpen()),
	disabled: hasNoList,
};

/** Starts a session without the pane. */
export function startSelectionPane(): void {
	setSidePane(null);
}

// What it lists

/** An object in the pane's list. */
export interface PaneItem {
	readonly name: string;
	/** How many groups it is inside of. */
	readonly depth: number;
	/** The name of the group that it is right inside of, or null for none. */
	readonly group: string | null;
	readonly isHidden: boolean;
	readonly isInLine: boolean;
}

/** The objects of the cursor's or the selected object's page that are in no group: the floating ones from front to back, then those in line in the order of the text. */
function listedDrawings(): Drawing[] {
	const layout = drawingLayout();
	const page = layout.pages[selectedPage(layout, selection()) - 1];
	const objects = orderedObjects({ objects: page?.objects ?? [] });
	const floating = objects.filter(isFloating).toReversed();
	const inLine = objects.filter((each) => !isFloating(each));
	return [...floating, ...inLine].map(({ drawing }) => drawing);
}

/** An object, then those inside it from front to back. */
function itemsOf(drawing: Drawing, around: readonly PaneItem[] = []): PaneItem[] {
	const [group] = around;
	const item: PaneItem = {
		name: drawing.name,
		depth: around.length,
		group: group?.name ?? null,
		isHidden: drawing.hidden || group?.isHidden === true,
		isInLine: !isFloating({ drawing }),
	};
	const inner = drawing.children.toReversed();
	return [item, ...inner.flatMap((child) => itemsOf(child, [item, ...around]))];
}

/** What the pane lists, from the top. */
export function paneItems(): PaneItem[] {
	return listedDrawings().flatMap((drawing) => itemsOf(drawing));
}

/** The pane's list as the session's state gives it, empty while the pane is not shown. */
export function selectionPaneState(): Pick<PaneItem, "name" | "depth">[] {
	if (!isSelectionPaneOpen()) return [];
	return paneItems().map(({ name, depth }) => ({ name, depth }));
}

// The object of a command

/** An object as the document has it. */
interface FoundObject {
	/** The object anchored in the text that it is or is in. */
	readonly anchored: AnchoredDrawing;
	readonly drawing: Drawing;
	/** The groups around it, the innermost first. */
	readonly around: readonly Drawing[];
	readonly isHidden: boolean;
}

function inDocument(anchored: AnchoredDrawing, object: DrawnObject): FoundObject {
	return {
		anchored,
		drawing: object.drawing,
		around: object.around.map(({ drawing }) => drawing),
		isHidden: isOutOfSight(object),
	};
}

/** The object that the argument `object` names. Throws when there is none. */
function objectArgument(args: Arguments): FoundObject {
	const name = requiredText(args, "object");
	const anchored = objectNamed(currentDocument(), name)?.anchored;
	const objects = anchored && drawnObjects({ drawing: anchored.drawing, left: 0, top: 0 });
	const object = objects?.find(({ drawing }) => drawing.name === name);
	if (anchored === undefined || object === undefined) {
		throw new Error(t("problem.no-object", { name }));
	}
	return inDocument(anchored, object);
}

/** Changes the document as one step of Undo, unless that changes nothing. */
function edit(
	name: string,
	pack: OfficePackage,
	{ selected = selection(), repeat }: { readonly selected?: Selection; repeat(): void },
): void {
	if (pack === currentDocument().pack) return;
	applyEdit({ name, pack, selection: selected, repeat });
}

// Names

/** A text's place once the object with a name has another one. */
function whereRenamed<Place extends Where>(where: Place, from: string, to: string): Place {
	if (where === null) return where;
	if (isCell(where)) {
		return where.in === undefined ? where : { ...where, in: whereRenamed(where.in, from, to) };
	}
	return "object" in where && where.object === from ? { ...where, object: to } : where;
}

/** What is selected once the object with a name has another one. */
function selectionRenamed(selected: Selection, from: string, to: string): Selection {
	switch (selected.kind) {
		case "objects":
			return { ...selected, names: selected.names.map((name) => (name === from ? to : name)) };
		case "cells":
			return {
				...selected,
				cells: selected.cells.map((cell) => whereRenamed(cell, from, to)),
				anchor: whereRenamed(selected.anchor, from, to),
				head: whereRenamed(selected.head, from, to),
			};
		case "text":
			return { ...selected, in: whereRenamed(selected.in, from, to) };
	}
}

function rename(args: Arguments): void {
	const { anchored, drawing } = objectArgument(args);
	const { name: from } = drawing;
	const name = cleanText(requiredText(args, "name")).replace(/\s+/g, " ").trim();
	if (name === "") throw new Error(t("problem.object-unnamed"));
	if (name === from) return;
	if (objectNamed(currentDocument(), name) !== undefined) {
		throw new Error(t("problem.object-taken", { name }));
	}
	const { paragraph } = anchored;
	const pack = changeNames(currentDocument(), [{ drawing, paragraph }], (names) => ({
		...names,
		attributes: { ...names.attributes, name },
	}));
	edit(t("selection-pane.rename"), pack, {
		selected: selectionRenamed(selection(), from, name),
		// No other object can take the same name.
		repeat: () => undefined,
	});
}

// What shows

/** The element that names an object, once that is hidden or shows. */
function withHidden(names: XmlElement, isHidden: boolean): XmlElement {
	const { hidden: _, ...others } = names.attributes;
	return { ...names, attributes: isHidden ? { ...others, hidden: "1" } : others };
}

/** An object and all that it holds. */
function withInner(drawing: Drawing): Drawing[] {
	return [drawing, ...drawing.children.flatMap(withInner)];
}

/** The document's package with some objects hidden or shown, and all that they hold. What is shown inside a group brings that back too. */
function withShown(
	objects: readonly Omit<FoundObject, "isHidden">[],
	isShown: boolean,
): OfficePackage {
	const changed = objects.flatMap(({ anchored: { paragraph }, drawing, around }) => {
		const drawings = [...withInner(drawing), ...(isShown ? around : [])];
		return drawings
			.filter(({ hidden }) => hidden === isShown)
			.map((each) => ({ drawing: each, paragraph }));
	});
	if (changed.length === 0) return currentDocument().pack;
	return changeNames(currentDocument(), changed, (names) => withHidden(names, !isShown));
}

function showObject(args: Arguments): void {
	const object = objectArgument(args);
	const { name } = object.drawing;
	const on = optionalFlag(args, "on") ?? object.isHidden;
	if (!on && !isFloating(object)) throw new Error(t("problem.hide-in-line", { name }));
	const label = on ? t("selection-pane.show-object") : t("selection-pane.hide-object");
	edit(label, withShown([object], on), {
		repeat: () => showObject({ object: name, on }),
	});
}

/** Shows every object of the pane's list, or hides those that float. */
function showAll(on: boolean): void {
	const listed = new Set(listedDrawings().map(({ element }) => element));
	const objects = currentDocument()
		.drawings.filter((each) => listed.has(each.element) && (on || isFloating(each)))
		.map((anchored) => ({ anchored, drawing: anchored.drawing, around: [] }));
	const label = on ? t("selection-pane.show-all") : t("selection-pane.hide-all");
	edit(label, withShown(objects, on), { repeat: () => showAll(on) });
}

// The order

/** The document's package with an object of a group at another place of that one's list, counted from 0 at the front. */
function movedInGroup(
	{ anchored, drawing }: FoundObject,
	group: Drawing,
	place: number,
): OfficePackage {
	const inOrder = movedTo(group.children.toReversed(), drawing, place);
	return orderInGroup(currentDocument(), anchored, group, inOrder.toReversed());
}

/** The document's package with an object that is in no group at another place of the page's list, as far as its side of the text goes. */
function movedOnPage({ anchored: { element, drawing } }: FoundObject, place: number) {
	const listed = listedDrawings();
	const own = listed.find((each) => each.element === element);
	if (own === undefined) throw new Error(t("problem.object-unlisted", { name: drawing.name }));
	const isBehind = own.wrapping === "behind";
	const side = movedTo(listed, own, place).filter(
		(each) => isFloating({ drawing: each }) && (each.wrapping === "behind") === isBehind,
	);
	return orderAmong(currentDocument(), side.map((each) => each.element).toReversed());
}

function reorder(args: Arguments): void {
	const object = objectArgument(args);
	const { name } = object.drawing;
	const to = wholeNumber(args, "to");
	if (!isFloating(object)) throw new Error(t("problem.order-in-line", { name }));
	const [group] = object.around;
	const most = (group?.children ?? listedDrawings()).length;
	if (to < 1 || to > most) throw new Error(t("problem.number-between", { least: 1, most }));
	const pack =
		group === undefined ? movedOnPage(object, to - 1) : movedInGroup(object, group, to - 1);
	edit(t("selection-pane.reorder"), pack, { repeat: () => reorder(args) });
}

/** Whether the objects of the list cannot change, or there is no list. */
function takesNoChange(): boolean {
	return isReadOnly() || hasNoList();
}

export const commands: Commands = {
	[PANE]: pane,
	[RENAME]: { run: rename, disabled: isReadOnly },
	[SHOW]: { run: showObject, disabled: isReadOnly },
	[SHOW_ALL]: { run: () => showAll(true), disabled: takesNoChange },
	[HIDE_ALL]: { run: () => showAll(false), disabled: takesNoChange },
	[REORDER]: { run: reorder, disabled: takesNoChange },
};

// The controls

/** The item of the Arrange menu that shows the pane. */
export function selectionPaneAction(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	return { ...plain(PANE, t("selection-pane.menu")), checked: isSelectionPaneOpen() };
}

/** Closes the pane. */
export function closeSelectionPane(session: HeadlessSession): void {
	void runCommand(session, PANE, { on: false });
}

/** The buttons above the list. */
export function paneButtons(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	return [
		plain(SHOW_ALL, t("selection-pane.show-all")),
		plain(HIDE_ALL, t("selection-pane.hide-all")),
		plain("arrange.bring-forward", t("selection-pane.bring-forwards")),
		plain("arrange.send-backward", t("selection-pane.send-backwards")),
	];
}

/** The button that shows or hides an object of the list. */
export function eyeAction(session: HeadlessSession, item: PaneItem): MenuAction {
	const { name, isHidden } = item;
	return {
		label: isHidden
			? t("selection-pane.show-named", { name })
			: t("selection-pane.hide-named", { name }),
		disabled: isReadOnly(),
		run: () => void runCommand(session, SHOW, { object: name, on: isHidden }),
	};
}

/** Whether an object of the list is selected. */
export function isItemSelected({ name }: PaneItem): boolean {
	const selected = selection();
	return selected.kind === "objects" && selected.names.includes(name);
}

/** Selects an object of the list alone, or adds it to those selected or takes it out. */
export function selectItem(session: HeadlessSession, { name }: PaneItem, isAdded: boolean): void {
	const mode = isAdded ? "toggle" : "single";
	void runCommand(session, "object.select", { objects: [name], mode });
}

/** Whether the objects of the list can be renamed. */
export function canRename(): boolean {
	return !isReadOnly();
}

/** Gives an object the name typed for it, then ends the typing with `close`. On a problem that goes on. */
export function renameItem(
	session: HeadlessSession,
	item: PaneItem,
	name: string,
	close: () => void,
): void {
	void acceptDialog(session, RENAME, { object: item.name, name }, close);
}

/** Follows the pointer from a press on an object of the list: that is a click, or once it moves drags the object to a gap between them. */
export function followItem(
	session: HeadlessSession,
	{ elements, onClick }: { elements: () => readonly Element[]; onClick: (item: PaneItem) => void },
) {
	return dragInRows<PaneItem>({
		elements,
		itemAt: (index) => paneItems()[index],
		onClick,
		onDrop: (item, gap) => {
			const to = placeAtGap(paneItems(), item, gap);
			void runCommand(session, REORDER, { object: item.name, to });
		},
	});
}
