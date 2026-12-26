import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { applyStyle, selectedStyle, styleNamed } from "../../model/apply-style.ts";
import { requiredText, wholeNumber } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { currentStyles, listedLabel, styleLabel } from "../../model/style-list.ts";
import type { StyleEntry } from "../../model/styles.ts";
import { t } from "../../text.ts";

const APPLY = "style.apply";
/** How many levels of headings have a shortcut. */
const MOST_LEVEL = 3;

/** Puts the selection in the style with a name. Throws a problem when there is none. */
function applyNamed(name: string): void {
	applyStyle(t("styles.style"), styleNamed(name));
}

function headingLevel(args: Arguments): number {
	const level = wholeNumber(args, "level");
	if (level >= 1 && level <= MOST_LEVEL) return level;
	throw new Error(t("problem.level-between", { least: 1, most: MOST_LEVEL }));
}

/** The command that applies the style that its arguments name. */
function styleCommand(nameOf: (args: Arguments) => string): Command {
	return { run: (args) => applyNamed(nameOf(args)), disabled: hasNoParagraph };
}

export const commands: Commands = {
	[APPLY]: styleCommand((args) => requiredText(args, "style")),
	"style.heading": styleCommand((args) => `Heading ${headingLevel(args)}`),
	"style.normal": styleCommand(() => "Normal"),
	"style.list-bullet": styleCommand(() => "List Bullet"),
};

/** What the Style box reads: the style that all of the selection is in, or "" when it holds several. */
export function styleBox(): string {
	return selectedStyle();
}

/** What the interface shows of the session's state for styles. */
export interface StyleState extends CommandState {
	readonly styleBox: string;
}

/** What the Style box shows for the style of the selection. */
export function shownStyle({ styleBox: name }: StyleState): string {
	return name === "" ? "" : styleLabel(name);
}

/** Applies the style with a name typed into the Style box or chosen from it. */
export function chooseStyle(session: HeadlessSession, style: string): void {
	if (style.trim() !== "") void runCommand(session, APPLY, { style });
}

/** The keys that apply styles. */
function styleKeys(session: HeadlessSession, state: StyleState) {
	const { plain } = commandActions(session, state);
	const heading = (level: number): MenuAction => ({
		...plain("style.heading", styleLabel(`Heading ${level}`), `Ctrl+Alt+${level}`),
		run: () => void runCommand(session, "style.heading", { level }),
	});
	return {
		"Heading 1": heading(1),
		"Heading 2": heading(2),
		"Heading 3": heading(3),
		Normal: plain("style.normal", styleLabel("Normal"), "Ctrl+Shift+N"),
		"List Bullet": plain("style.list-bullet", styleLabel("List Bullet"), "Ctrl+Shift+L"),
	} satisfies Readonly<Record<string, MenuAction>>;
}

/** What the Styles menu takes from other features. */
interface BesideGallery {
	/** What a right-click on a style of the gallery offers. */
	styleMenu(style: StyleEntry): readonly MenuAction[];
	/** The items after the gallery. */
	readonly more: readonly MenuAction[];
}

/** The gallery of styles in the Styles menu, with the style of the selection checked. */
function galleryItems(
	session: HeadlessSession,
	state: StyleState,
	{ styleMenu }: BesideGallery,
): MenuAction[] {
	const keys = new Map<string, MenuAction>(Object.entries(styleKeys(session, state)));
	return currentStyles()
		.filter(({ isQuick, isCustom }) => isQuick || isCustom)
		.map((style) => ({
			label: listedLabel(style),
			others: styleMenu(style),
			shortcuts: keys.get(style.name)?.shortcuts ?? [],
			disabled: state.disabled.includes(APPLY),
			checked: state.styleBox === style.name,
			isChoice: true,
			run: () => chooseStyle(session, style.name),
		}));
}

/** The Styles submenu of the Format menu and the keys, as the session's state has them now. */
export function styleActions(session: HeadlessSession, state: StyleState, beside: BesideGallery) {
	return {
		menu: {
			label: t("styles.styles"),
			get submenu() {
				return [...galleryItems(session, state, beside), ...beside.more];
			},
		},
		keys: styleKeys(session, state),
	};
}
