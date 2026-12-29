import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { applyDesign } from "../../model/apply-design.ts";
import { optionalText, requiredChoice, requiredText } from "../../model/arguments.ts";
import { type NamedStyleSet, withStyleSet } from "../../model/change-style-set.ts";
import { setSpacing, styleSetName } from "../../model/chosen-style-set.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { freeName, givenName } from "../../model/custom-names.ts";
import { customStyleSets, dropStyleSet, keepStyleSet } from "../../model/custom-style-sets.ts";
import {
	chosenSpacing,
	SPACING_PRESETS,
	type SpacingPreset,
	withDefaultSpacing,
} from "../../model/default-spacing.ts";
import { currentDocument, isReadOnly, selection } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { isKindSelected } from "../../model/selected-kind.ts";
import { styleLabel } from "../../model/style-list.ts";
import { documentStyleSet, stylesRoot } from "../../model/style-set-format.ts";
import { styleSetSample } from "../../model/style-set-sample.ts";
import {
	builtInStyleSet,
	isStyleSetName,
	STYLE_SET_NAMES,
	type StyleSetName,
	USUAL_SET,
} from "../../model/style-sets.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const APPLY = "design.style-set";
const SAVE = "design.save-style-set";
const DELETE = "design.delete-style-set";
const RESET = "design.reset-style-set";
const SPACING = "design.paragraph-spacing";

/** The kinds of object that take no style of the document while they are selected. */
const STYLELESS: ReadonlySet<string> = new Set(["shape", "text-box", "connector", "smartart"]);

function takesNoStyles(): boolean {
	return isReadOnly() || (selection().kind === "objects" && isKindSelected(STYLELESS));
}

// The commands

/** The style set with a name, a built-in one in the document's theme. Throws a problem for none. */
function setNamed(name: string): NamedStyleSet {
	const root = isStyleSetName(name)
		? builtInStyleSet(name, currentDocument().looks.theme)
		: customStyleSets().get(name);
	if (root === undefined) throw new Error(t("problem.no-style-set", { name }));
	return { name, root };
}

/** Changes the styles of the document as one step of Undo, unless it has them already. */
function changeLook(name: string, change: (document: OpenDocument) => OfficePackage): void {
	applyDesign({
		name,
		change,
		lookOf: (document) => [stylesRoot(document), styleSetName(document), setSpacing(document)],
	});
}

function applySet(args: Arguments): void {
	const set = setNamed(requiredText(args, "set"));
	changeLook(t("style-sets.menu"), (document) => withStyleSet(document, set));
}

function resetSet(): void {
	const set = setNamed(USUAL_SET);
	changeLook(t("style-sets.reset"), (document) => withStyleSet(document, set));
}

function setParagraphSpacing(args: Arguments): void {
	const preset = requiredChoice(args, "preset", SPACING_PRESETS);
	changeLook(t("style-sets.spacing"), (document) => withDefaultSpacing(document, preset));
}

/** The name that the dialog for a new style set opens with. */
export function newSetName(): string {
	return freeName(customStyleSets());
}

/** What the dialog for a new style set shows once some settings are typed into it. */
function saveSettings(typed: Arguments): { readonly name: string } {
	return { name: optionalText(typed, "name") ?? newSetName() };
}

async function saveSet(args: Arguments): Promise<void> {
	const name = givenName(saveSettings(args).name);
	if (isStyleSetName(name)) throw new Error(t("problem.style-set-built-in", { name }));
	await keepStyleSet(name, documentStyleSet(currentDocument()));
}

function changing(run: Command["run"]): Command {
	return { run, disabled: takesNoStyles };
}

export const commands: Commands = {
	[APPLY]: changing(applySet),
	[SAVE]: { run: saveSet, dialog: saveSettings, disabled: isReading },
	[DELETE]: { run: (args) => dropStyleSet(requiredText(args, "name")), disabled: isReading },
	[RESET]: changing(resetSet),
	[SPACING]: changing(setParagraphSpacing),
};

// The dialog

const [isSavingSet, setSavingSet] = createSignal(false);

export { isSavingSet };

export function closeSaving(): void {
	setSavingSet(false);
}

/** Saves the style set under a name, and closes the dialog unless that meets a problem. */
export function acceptSet(session: HeadlessSession, name: string): Promise<void> {
	return acceptDialog(session, SAVE, { name }, closeSaving);
}

// The menus

/** The item that puts the document in a style set, drawn as a sample of it. */
function setItem(session: HeadlessSession, name: string, label: string): MenuAction {
	const { looks } = currentDocument();
	const texts = {
		Title: styleLabel("Title"),
		"Heading 1": styleLabel("Heading 1"),
		"Heading 2": styleLabel("Heading 2"),
	};
	return {
		label,
		picture: styleSetSample(setNamed(name).root, looks.theme, texts),
		checked: styleSetName(currentDocument()) === name,
		isChoice: true,
		run: () => void runCommand(session, APPLY, { set: name }),
	};
}

/** The group of the user's own style sets, each with what a right-click on it offers, if there are any. */
function customGroup(session: HeadlessSession): MenuAction[] {
	const items = [...customStyleSets().keys()].map((name) => {
		const run = () => void runCommand(session, DELETE, { name });
		return {
			...setItem(session, name, name),
			others: [{ label: t("theme-schemes.delete"), run }],
		};
	});
	return items.length === 0 ? [] : [{ label: t("theme-schemes.custom"), group: items }];
}

function setItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	const builtIn = STYLE_SET_NAMES.map((name: StyleSetName) =>
		setItem(session, name, t(`style-sets.set-${name}`)),
	);
	return [
		{ label: t("themes.built-in"), group: builtIn },
		...customGroup(session),
		plain(RESET, t("style-sets.reset")),
		{ ...plain(SAVE, t("style-sets.save-as")), run: () => setSavingSet(true) },
	];
}

function spacingItems(session: HeadlessSession): MenuAction[] {
	const chosen = chosenSpacing(currentDocument());
	const items = SPACING_PRESETS.map((preset: SpacingPreset) => ({
		label: t(`style-sets.spacing-${preset}`),
		checked: preset === chosen,
		isChoice: true,
		run: () => void runCommand(session, SPACING, { preset }),
	}));
	// Manage Styles, whose tab sets the defaults one by one, is still to come.
	return [...items, { label: t("style-sets.spacing-custom"), disabled: true }];
}

/** The Style Sets and Paragraph Spacing items of the Design menu, as the session's state has them now. */
export function styleSetActions(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	// The items are drawn only once their menu is open.
	return [
		{
			...plain(APPLY, t("style-sets.menu")),
			get submenu() {
				return setItems(session, state);
			},
		},
		{
			...plain(SPACING, t("style-sets.spacing")),
			get submenu() {
				return spacingItems(session);
			},
		},
	];
}
