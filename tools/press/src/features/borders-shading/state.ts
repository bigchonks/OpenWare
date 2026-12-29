import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import {
	BORDER_CHOICES,
	type BorderChoice,
	isDrawn,
	sidesThere,
} from "../../model/border-choices.ts";
import { openBordersTab } from "../../model/borders-dialog.ts";
import { AUTOMATIC, NO_COLOUR, shadingElement, sideLine } from "../../model/box-elements.ts";
import {
	boxChange,
	boxSettings,
	type GivenBox,
	givenBox,
	type SharedBox,
} from "../../model/box-settings.ts";
import { BOX_SIDES, type BoxSide } from "../../model/box-sides.ts";
import { fillColours } from "../../model/colour-picker.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import {
	type BoxScope,
	boxLooks,
	boxScopes,
	formatBox,
	hasNoBox,
	usualScope,
} from "../../model/format-box.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import { type FormatTarget, formatTarget } from "../../model/format-target.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { colourHex } from "../../model/text-colour.ts";
import { USUAL_FROM_TEXT } from "../../model/text-spaces.ts";
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const SHADING = "format.shading";
const BORDERS = "format.borders";
const DIALOG = "format.borders-shading";

/** The items that go round selected characters. The others are for their paragraph. */
const ROUND_TEXT: ReadonlySet<BorderChoice> = new Set(["outside", "all", "no-border"]);
const ONLY_IN_TABLES: ReadonlySet<BorderChoice> = new Set([
	"inside-vertical",
	"diagonal-down",
	"diagonal-up",
]);

const [lastShading, setLastShading] = createSignal(NO_COLOUR);
const [lastBorder, setLastBorder] = createSignal<BorderChoice>("bottom");

export { lastBorder };

/** Starts a session with the colour and the border chosen before it forgotten. */
export function startBoxChoices(): void {
	setLastShading(NO_COLOUR);
	setLastBorder("bottom");
}

// Shading

const shade: Command = {
	run(args) {
		const colour = optionalText(args, "colour") ?? lastShading();
		const settings = { fill: colour, pattern: "Clear", patternColour: AUTOMATIC } as const;
		const shading = shadingElement(settings, currentDocument().looks.theme);
		formatBox(t("shading.shading"), usualScope(), { shading });
		setLastShading(colour);
	},
	disabled: hasNoParagraph,
};

// Borders

function isInTable(): boolean {
	return boxScopes().includes("Table");
}

/** What an item of Borders acts on. */
function scopeFor(border: BorderChoice): BoxScope {
	const scope = usualScope();
	if (scope !== "Text" || ROUND_TEXT.has(border)) return scope;
	return isInTable() ? "Cell" : "Paragraph";
}

const drawBorders: Command = {
	run(args) {
		const border = choice(args, "border", { choices: BORDER_CHOICES, usual: lastBorder() });
		const scope = scopeFor(border);
		if (ONLY_IN_TABLES.has(border) && !isInTable()) throw new Error(t("problem.not-in-table"));
		const looks = boxLooks(scope);
		const isGoing = border === "no-border" || isDrawn(border, looks);
		const sides = border === "no-border" ? BOX_SIDES : sidesThere(border, looks);
		const line = sideLine(
			{ style: "Single solid line", width: 0.5, colour: AUTOMATIC },
			currentDocument().looks.theme,
		);
		const spaces: Readonly<Partial<Record<BoxSide, number>>> = USUAL_FROM_TEXT;
		const spaced = (side: BoxSide) => ({ ...line, "w:space": spaces[side] ?? 1 });
		if (sides.length > 0) {
			formatBox(t("borders.borders"), scope, {
				sides: new Map(sides.map((side) => [side, isGoing ? null : spaced(side)])),
			});
		}
		setLastBorder(border);
	},
	disabled: hasNoBox,
};

// The dialog

/** What the dialog shows: the settings, null where they differ in what is selected, and what they are for. */
export type ShownBox = SharedBox & { readonly applyTo: BoxScope };

/** What the dialog shows once the settings given are typed into it. */
function shownWith(given: GivenBox): ShownBox {
	const applyTo = given.applyTo ?? usualScope();
	const [first, ...others] = boxLooks(applyTo).map(boxSettings);
	const plain = boxSettings({ sides: new Map(), shading: null });
	return { ...sharedValues(first ?? plain, others), applyTo, ...given };
}

/** What the borders of a style go on. */
function targetScope(target: FormatTarget): BoxScope {
	return target.isOfText() ? "Text" : "Paragraph";
}

/** What the dialog's Apply to lists. */
export function shownScopes(): readonly BoxScope[] {
	const target = formatTarget();
	return target === null ? boxScopes() : [targetScope(target)];
}

/** Whether a scope holds several paragraphs or rows, which a line can part. */
export function hasInside(scope: BoxScope): boolean {
	if (formatTarget() !== null) return scope === "Paragraph";
	return boxLooks(scope).some(({ sides }) => sides.has("inside-horizontal"));
}

function selectedBox(typed: Arguments): ShownBox {
	return shownWith(givenBox(typed, currentDocument().looks.theme));
}

/** What the dialog shows once `typed` is typed into it: the settings of the style that it is for, or of what is selected. */
export function shownBox(typed: Arguments): ShownBox {
	const target = formatTarget();
	if (target === null) return selectedBox(typed);
	const given = givenBox(typed, currentDocument().looks.theme);
	return { ...target.shown().borders, applyTo: targetScope(target), ...given };
}

const applyDialog: Command = {
	run(args) {
		const { theme } = currentDocument().looks;
		const given = givenBox(args, theme);
		const shown = shownWith(given);
		const change = boxChange(given, shown, theme);
		if (Object.keys(change).length === 0) return;
		formatBox(t("borders.title"), shown.applyTo, change);
	},
	disabled: hasNoBox,
	dialog: (typed) => ({ ...selectedBox(typed) }),
};

export const commands: Commands = {
	[SHADING]: shade,
	[BORDERS]: drawBorders,
	[DIALOG]: applyDialog,
};

// The menus and the buttons

/** The colours of Shading, each running its command. */
function shadingItems(session: HeadlessSession): MenuAction[] {
	return fillColours({
		theme: currentDocument().looks.theme,
		current: () => boxLooks(usualScope())[0]?.shading?.hex,
		choose: (colour) => void runCommand(session, SHADING, { colour }),
	});
}

/** The items of Borders, each checked while all that is selected has its borders. */
function borderItems(session: HeadlessSession): MenuAction[] {
	const isTable = isInTable();
	const isOff = hasNoBox();
	return BORDER_CHOICES.map((border) => ({
		label: t(`borders.${border}`),
		disabled: isOff || (ONLY_IN_TABLES.has(border) && !isTable),
		checked: !isOff && isDrawn(border, boxLooks(scopeFor(border))),
		run: () => void runCommand(session, BORDERS, { border }),
	}));
}

/** The buttons of the Paragraph toolbar and the submenu of the Format menu, as the session's state has them now. */
export function boxActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const shading = plain(SHADING, t("shading.shading"));
	const borders = plain(BORDERS, t("borders.borders"));
	const isPlain = lastShading() === NO_COLOUR;
	const colour = isPlain ? {} : { colour: colourHex(lastShading(), currentDocument().looks.theme) };
	const shadingMenu = {
		label: t("shading.shading"),
		disabled: shading.disabled,
		get submenu() {
			return shadingItems(session);
		},
	} satisfies MenuAction;
	const bordersMenu = {
		label: t("borders.borders"),
		disabled: borders.disabled,
		get submenu() {
			return borderItems(session);
		},
	} satisfies MenuAction;
	const options: MenuAction = {
		label: t("borders.options-item"),
		disabled: state.disabled.includes(DIALOG),
		run: () => openBordersTab("borders"),
	};
	return {
		shading: { button: { ...shading, ...colour }, menu: shadingMenu },
		borders: { button: borders, menu: bordersMenu },
		menu: {
			label: t("borders.title"),
			submenu: [bordersMenu, shadingMenu, options],
		} satisfies MenuAction,
	};
}
