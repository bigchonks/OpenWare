import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	openings,
	selection,
} from "../../model/document.ts";
import { chosenObjects, floatingObjects, isFloating } from "../../model/floating-selection.ts";
import { groupObjects, ungroupObjects } from "../../model/group-objects.ts";
import type { PlacedObject } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { sameWhere } from "../../model/places.ts";
import { type SelectedObject, selectedObjects } from "../../model/selected-objects.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { orderedObjects } from "../../model/state.ts";
import { t } from "../../text.ts";

const GROUP = "arrange.group";
const UNGROUP = "arrange.ungroup";
const REGROUP = "arrange.regroup";

/** The fewest objects that make a group. */
const LEAST_MEMBERS = 2;

/** A group that was broken up, with the names of the objects it held. */
interface FormerGroup {
	readonly name: string;
	readonly members: readonly string[];
	/** Which of the documents opened so far it was in. */
	readonly opening: number;
}

/** The groups that were broken up, the last one last. */
const [formerGroups, setFormerGroups] = createSignal<readonly FormerGroup[]>([]);

/** Has a new session know no groups that were broken up. */
export function startGroups(): void {
	setFormerGroups([]);
}

// What is selected

/** Objects from back to front, where they make a group: two at least that float in the same text. */
function membersOf(objects: readonly PlacedObject[]): PlacedObject[] {
	const chosen = new Set(objects);
	// A drawing canvas goes into no group.
	const members = orderedObjects(drawingLayout()).filter(
		(each) => chosen.has(each) && isFloating(each) && each.drawing.kind !== "canvas",
	);
	const [first, ...others] = members.map(({ anchored }) => anchored.paragraph.story.where);
	const isOneText = others.every((where) => sameWhere(where, first ?? null));
	return members.length >= LEAST_MEMBERS && isOneText ? members : [];
}

function selectedMembers(): PlacedObject[] {
	return membersOf(floatingObjects(drawingLayout()).map(({ placed }) => placed));
}

/** The selected groups, without those inside another selected one. */
function selectedGroups(): SelectedObject[] {
	const groups = selectedObjects(drawingLayout()).filter(({ drawing }) => drawing.kind === "group");
	const chosen = new Set(groups.map(({ drawing }) => drawing));
	return groups.filter(({ around }) => !around.some(({ drawing }) => chosen.has(drawing)));
}

/** The group that a selected object last belonged to, with those of its objects that can be grouped again. */
function regrouping(): { readonly name: string; readonly members: PlacedObject[] } | undefined {
	const layout = drawingLayout();
	const opening = openings();
	const known = formerGroups().filter((group) => group.opening === opening);
	for (const { drawing } of chosenObjects(layout)) {
		const group = known.findLast(({ members }) => members.includes(drawing.name));
		const former = layout.objects.filter((each) => group?.members.includes(each.drawing.name));
		const members = membersOf(former);
		if (group !== undefined && members.length > 0) return { name: group.name, members };
	}
	return undefined;
}

function takesNoGroup(): boolean {
	return isReadOnly() || selection().kind !== "objects" || selectedMembers().length === 0;
}

function takesNoUngroup(): boolean {
	return isReadOnly() || selection().kind !== "objects" || selectedGroups().length === 0;
}

function takesNoRegroup(): boolean {
	return isReadOnly() || selection().kind !== "objects" || regrouping() === undefined;
}

// The commands

/** Groups objects and selects their group, as one step of Undo. */
function makeGroup(
	name: string,
	members: readonly PlacedObject[],
	{ wanted, repeat }: { readonly wanted?: string; repeat(): void },
): void {
	const made = groupObjects(drawingLayout(), currentDocument(), members, wanted);
	if (made === undefined) return;
	applyEdit({
		name,
		pack: made.pack,
		selection: { kind: "objects", names: [made.name] },
		repeat,
	});
}

function group(): void {
	makeGroup(t("group.group"), selectedMembers(), {
		repeat: () => {
			if (!takesNoGroup()) group();
		},
	});
}

/** Notes the groups that are broken up, so that their objects can be grouped again. */
function remember(groups: readonly SelectedObject[]): void {
	const opening = openings();
	const broken = groups.map(({ drawing }) => ({
		name: drawing.name,
		members: drawing.children.map((child) => child.name),
		opening,
	}));
	const names = new Set(broken.map(({ name }) => name));
	const others = formerGroups().filter((each) => each.opening === opening && !names.has(each.name));
	setFormerGroups([...others, ...broken]);
}

function ungroup(): void {
	const groups = selectedGroups();
	const pack = ungroupObjects(drawingLayout(), currentDocument(), groups);
	const names = groups.flatMap(({ drawing }) => drawing.children.map((child) => child.name));
	remember(groups);
	applyEdit({
		name: t("group.ungroup"),
		pack,
		selection: { kind: "objects", names },
		repeat: () => {
			if (!takesNoUngroup()) ungroup();
		},
	});
}

function regroup(): void {
	const former = regrouping();
	if (former === undefined) return;
	makeGroup(t("group.regroup"), former.members, {
		wanted: former.name,
		repeat: () => {
			if (!takesNoRegroup()) regroup();
		},
	});
}

export const commands: Commands = {
	[GROUP]: { run: group, disabled: takesNoGroup },
	[UNGROUP]: { run: ungroup, disabled: takesNoUngroup },
	[REGROUP]: { run: regroup, disabled: takesNoRegroup },
};

// The menus

/** The Group submenu of the Arrange menu, and the Grouping submenu that a right-click on an object offers. */
export function groupActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const submenu = [
		plain(GROUP, t("group.group")),
		plain(UNGROUP, t("group.ungroup")),
		plain(REGROUP, t("group.regroup")),
	];
	const disabled = submenu.every((item) => item.disabled === true);
	const menu: MenuAction = { label: t("group.group"), disabled, submenu };
	const context: MenuAction = { label: t("group.grouping"), disabled, submenu };
	return { menu, context: () => (selection().kind === "objects" ? [context] : []) };
}
