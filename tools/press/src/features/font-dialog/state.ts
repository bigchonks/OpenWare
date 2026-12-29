import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { choice, optionalText } from "../../model/arguments.ts";
import { moreColours, pickerColours } from "../../model/colour-picker.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { defaultCommand, type Scope } from "../../model/default-command.ts";
import { currentDocument } from "../../model/document.ts";
import { closeFontDialog, openFontTab } from "../../model/font-dialog.ts";
import {
	completedFont,
	fontSettingsOf,
	knownFont,
	type ShownFont,
	withFontTyped,
} from "../../model/font-settings.ts";
import { acceptFormat, formatTarget } from "../../model/format-target.ts";
import { formatSelection, hasNoTextToFormat, shownLooks } from "../../model/format-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { keepFontDefault } from "../../model/new-document-defaults.ts";
import { withNormalFont } from "../../model/normal-style.ts";
import { propertiesOf } from "../../model/properties.ts";
import { readTextLook, type TextLook } from "../../model/text-look.ts";
import { withUnderline } from "../../model/text-properties.ts";
import {
	hasSwitch,
	type TextSwitch,
	textSettings,
	UNDERLINE_NAMES,
	type UnderlineStyle,
	underlineName,
	withTextSettings,
} from "../../model/text-settings.ts";
import { toggleCommand } from "../../model/toggle-command.ts";
import { element } from "../../model/xml.ts";
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const FORMAT = "format.font";
const SET_DEFAULT = "format.font-default";
const UNDERLINE = "text.underline-style";

function currentTheme() {
	return currentDocument().looks.theme;
}

// The dialog

/** The settings that the selected text has, blank where they differ. */
function selectedSettings(): ShownFont {
	const [first, ...others] = shownLooks().map(fontSettingsOf);
	const usual = () => fontSettingsOf(readTextLook(new Map(), currentTheme()));
	return sharedValues(first ?? usual(), others);
}

/** The settings of the selected text once `typed` is typed over them. */
function selectedFont(typed: Arguments): ShownFont {
	return withFontTyped(selectedSettings(), typed, currentTheme());
}

/** What the dialog shows once `typed` is typed into it: the settings of the style that it is for, or of the selected text. */
export function shownFont(typed: Arguments): ShownFont {
	const target = formatTarget();
	if (target === null) return selectedFont(typed);
	return withFontTyped(target.shown().font, typed, currentTheme());
}

/** How text looks that has all that the dialog shows, on paper of a colour. */
export function previewedLook(typed: Arguments, paper: string | null): TextLook {
	const theme = currentTheme();
	const plain = readTextLook(new Map(), theme);
	const settings = textSettings(knownFont(shownFont(typed)), theme);
	const formatting = { own: element("w:rPr"), look: plain, styled: plain };
	return readTextLook(propertiesOf(withTextSettings(settings, formatting)), theme, paper);
}

// The commands

const format: Command = {
	run(args) {
		const settings = textSettings(completedFont(args, selectedFont(args)), currentTheme());
		if (settings.length === 0) return;
		formatSelection(t("font.font"), (formatting) => withTextSettings(settings, formatting));
	},
	disabled: hasNoTextToFormat,
	dialog: (typed) => ({ ...selectedFont(typed) }),
};

/** The question that Set As Default asks. */
export function defaultQuestion(): string {
	return t("font-dialog.default-question");
}

const setDefault = defaultCommand({
	name: () => t("font-dialog.set-default"),
	question: defaultQuestion,
	settingsOf: (typed) => knownFont(selectedFont(typed)),
	give: withNormalFont,
	keep: keepFontDefault,
	disabled: hasNoTextToFormat,
});

const underlineStyle: Command = {
	run(args) {
		const underline = choice(args, "style", { choices: UNDERLINE_NAMES, usual: undefined });
		const underlineColour = optionalText(args, "colour");
		const settings = textSettings({ underline, underlineColour }, currentTheme());
		formatSelection(t("font-dialog.underline-style"), (formatting) => {
			if (settings.length > 0) return withTextSettings(settings, formatting);
			const isLined = formatting.look.underline !== "none";
			return isLined ? formatting.own : withUnderline(formatting, true);
		});
	},
	disabled: hasNoTextToFormat,
};

/** The settings that text.typography takes. */
const TYPOGRAPHY = ["ligatures", "numberSpacing", "numberForms", "stylisticSet"] as const;

const typography: Command = {
	run(args) {
		const given = Object.fromEntries(TYPOGRAPHY.map((name) => [name, args[name]]));
		const settings = textSettings(given, currentTheme());
		if (settings.length === 0) return;
		const change = withTextSettings.bind(undefined, settings);
		formatSelection(t("font-dialog.typography"), change);
	},
	disabled: hasNoTextToFormat,
};

/** The command that switches one of the dialog's effects. */
function effectCommand(effect: TextSwitch, name: () => string): Command {
	return toggleCommand({
		name,
		isOn: (look) => hasSwitch(look, effect),
		change: (formatting, on) =>
			withTextSettings(textSettings({ [effect]: on }, currentTheme()), formatting),
	});
}

/** The command that switches one kind of underline, whose colour stays. */
function underlineCommand(style: UnderlineStyle, name: () => string): Command {
	return toggleCommand({
		name,
		isOn: (look) => underlineName(look.underline) === style,
		change(formatting, on) {
			const underline = on ? style : "(none)";
			return withTextSettings(textSettings({ underline }, currentTheme()), formatting);
		},
	});
}

export const commands: Commands = {
	[FORMAT]: format,
	[SET_DEFAULT]: setDefault,
	[UNDERLINE]: underlineStyle,
	"text.double-underline": underlineCommand("Double", () => t("font-dialog.item-Double")),
	"text.word-underline": underlineCommand("Words only", () => t("font-dialog.word-underline")),
	"text.double-strikethrough": effectCommand("doubleStrikethrough", () =>
		t("font-dialog.double-strikethrough"),
	),
	"text.small-caps": effectCommand("smallCaps", () => t("font-dialog.small-caps")),
	"text.all-caps": effectCommand("allCaps", () => t("font-dialog.all-caps")),
	"text.hidden": effectCommand("hidden", () => t("font-dialog.hidden")),
	"text.typography": typography,
};

// The menus

/** The underlines that the Underline Style menu lists. */
const LISTED = [
	...(["(none)", "Double", "Thick", "Dotted"] as const),
	...(["Dash", "Dot dash", "Dot dot dash", "Wave"] as const),
];

/** The Underline Style menu, which the arrow beside Underline opens too. */
function underlineMenu(session: HeadlessSession, state: CommandState): MenuAction {
	const disabled = state.disabled.includes(UNDERLINE);
	const looks = shownLooks();
	const isOn = (style: UnderlineStyle) =>
		looks.length > 0 && looks.every((look) => underlineName(look.underline) === style);
	const colour = (name: string) => void runCommand(session, UNDERLINE, { colour: name });
	return {
		label: t("font-dialog.underline-style"),
		disabled,
		get submenu() {
			return [
				...LISTED.map((style) => ({
					label: t(`font-dialog.item-${style}`),
					...{ disabled, isChoice: true, checked: isOn(style) },
					shortcuts: style === "Double" ? ["Ctrl+Shift+D"] : [],
					run: () => void runCommand(session, UNDERLINE, { style }),
				})),
				{ label: t("font-dialog.more-underlines"), disabled, run: () => openFontTab("font") },
				{
					label: t("font-dialog.underline-colour"),
					disabled,
					submenu: [
						{ label: t("colour.automatic"), run: () => colour("Automatic") },
						...pickerColours(currentTheme(), colour),
						moreColours(() => looks[0]?.underlineColour?.hex ?? "#000000", colour),
					],
				},
			];
		},
	};
}

/** The items of the Format menu and of a right-click on text, and the keys, as the session's state has them now. */
export function fontDialogActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const open: MenuAction = {
		label: t("font.font"),
		shortcuts: ["Ctrl+D", "Ctrl+Shift+F"],
		disabled: state.disabled.includes(FORMAT),
		run: () => openFontTab("font"),
	};
	const effects = {
		smallCaps: toggle("text.small-caps", t("font-dialog.small-caps"), "Ctrl+Shift+K"),
		allCaps: toggle("text.all-caps", t("font-dialog.all-caps"), "Ctrl+Shift+A"),
		hidden: toggle("text.hidden", t("font-dialog.hidden"), "Ctrl+Shift+H"),
	};
	const double = toggle("text.double-underline", t("font-dialog.item-Double"), "Ctrl+Shift+D");
	const words = toggle("text.word-underline", t("font-dialog.word-underline"), "Ctrl+Shift+W");
	return {
		open,
		underlines: underlineMenu(session, state),
		doubleStrikethrough: toggle("text.double-strikethrough", t("font-dialog.double-strikethrough")),
		effects: Object.values(effects),
		keys: { open, ...effects, double, words },
	};
}

/** Sets what is typed in both tabs on the style that the dialog is for, or on the text. */
export function acceptFont(session: HeadlessSession, typed: Arguments): Promise<void> {
	return acceptFormat(session, { command: FORMAT, part: "font", typed, close: closeFontDialog });
}

/** Makes what the dialog shows the default of some documents. */
export function acceptFontDefault(
	session: HeadlessSession,
	settings: Arguments,
	scope: Scope,
): Promise<void> {
	return acceptDialog(session, SET_DEFAULT, { settings, scope }, closeFontDialog);
}
