import type { HeadlessSession, PressMargins } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { changeSections } from "../../model/edit-sections.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pageOn, sheetOf } from "../../model/multiple-pages.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { withMargins, withPaper } from "../../model/page-setup.ts";
import { PAGE_PAPERS, PAPERS, type PagePaper, paperFor, paperNamed } from "../../model/papers.ts";
import type { Section } from "../../model/sections.ts";
import { selectedSections } from "../../model/selected-sections.ts";
import { switchSetting } from "../../model/settings.ts";
import { turnedMargins } from "../../model/turned-margins.ts";
import { POINTS_PER_CENTIMETRE } from "../../model/units.ts";
import { t } from "../../text.ts";

const MARGINS = "layout.margins";
const ORIENTATION = "layout.orientation";
const SIZE = "layout.size";

const PRESETS = ["Normal", "Narrow", "Moderate", "Wide", "Mirrored"] as const;
const ORIENTATIONS = ["portrait", "landscape"] as const;

type Preset = (typeof PRESETS)[number];
type Orientation = (typeof ORIENTATIONS)[number];

/** The margins of each preset in points; the left one of Mirrored is the inside one. */
const PRESET_MARGINS: Readonly<Record<Preset, PressMargins>> = {
	Normal: { top: 72, bottom: 72, left: 72, right: 72 },
	Narrow: { top: 36, bottom: 36, left: 36, right: 36 },
	Moderate: { top: 72, bottom: 72, left: 54, right: 54 },
	Wide: { top: 72, bottom: 72, left: 144, right: 144 },
	Mirrored: { top: 72, bottom: 72, left: 90, right: 72 },
};

/** How far a length may be from a preset's and still count as that one, since other editors round lengths their own way. */
const NEAR = 0.5;

/** What a command makes of the document's package, given the sections that the selection touches. */
type SetupChange = (document: OpenDocument, sections: readonly Section[]) => OfficePackage;

function setMargins(preset: Preset): SetupChange {
	return (document, sections) => {
		const pack = changeSections(document, sections, (setup, section) =>
			withMargins(setup, section, PRESET_MARGINS[preset]),
		);
		const mirror = { name: "w:mirrorMargins", on: preset === "Mirrored" };
		return switchSetting(pack, document.main, mirror);
	};
}

/** Turns the sections that stand the other way. */
function turnPages(orientation: Orientation): SetupChange {
	return (document, sections) => {
		const others = sections.filter((section) => section.orientation !== orientation);
		return changeSections(document, others, (setup, section) => {
			const { width, height, margins } = section;
			const turned = withPaper(setup, { width: height, height: width, orientation });
			return withMargins(turned, section, turnedMargins(margins, orientation));
		});
	};
}

function setSize(size: PagePaper): SetupChange {
	return (document, sections) =>
		changeSections(document, sections, (setup, { orientation }) => {
			const isLandscape = orientation === "landscape";
			const plan = { isLandscape, multiplePages: document.multiplePages };
			return withPaper(setup, { ...pageOn(paperFor(size, isLandscape), plan), orientation });
		});
}

/** Whether no page can be set up: while Viewing, and in a text box or a note. */
function hasNoSection(): boolean {
	return isReadOnly() || selectedSections().length === 0;
}

/** Makes a command that changes the page setup of the selected sections, `read` telling from its arguments how. */
function setupCommand(name: () => string, read: (args: Arguments) => SetupChange): Command {
	const apply = (change: SetupChange) => {
		if (hasNoSection()) return;
		const document = currentDocument();
		const pack = change(document, selectedSections());
		if (pack === document.pack) return;
		applyEdit({ name: name(), pack, selection: selection(), repeat: () => apply(change) });
	};
	return { run: (args) => apply(read(args)), disabled: hasNoSection };
}

export const commands: Commands = {
	[MARGINS]: setupCommand(
		() => t("margins.menu"),
		(args) => setMargins(requiredChoice(args, "preset", PRESETS)),
	),
	[ORIENTATION]: setupCommand(
		() => t("orientation.menu"),
		(args) => turnPages(requiredChoice(args, "orientation", ORIENTATIONS)),
	),
	[SIZE]: setupCommand(
		() => t("size.menu"),
		(args) => setSize(requiredChoice(args, "size", PAGE_PAPERS)),
	),
};

function isNear(one: number, other: number): boolean {
	return Math.abs(one - other) <= NEAR;
}

function hasPreset({ margins }: Section, preset: Preset): boolean {
	const wanted = PRESET_MARGINS[preset];
	const isMirrored = preset === "Mirrored";
	return (
		currentDocument().mirrorMargins === isMirrored &&
		isNear(margins.top, wanted.top) &&
		isNear(margins.bottom, wanted.bottom) &&
		isNear(margins.left, wanted.left) &&
		isNear(margins.right, wanted.right)
	);
}

function hasSize(section: Section, size: PagePaper): boolean {
	const isLandscape = section.orientation === "landscape";
	const { multiplePages } = currentDocument();
	return paperNamed(sheetOf(section, { isLandscape, multiplePages }), isLandscape) === size;
}

/** A length in centimetres as a menu shows it, such as 2.54 or 21. */
function centimetres(length: number): number {
	return Number((length / POINTS_PER_CENTIMETRE).toFixed(2));
}

function marginsDetail(preset: Preset): string {
	const { top, bottom, left, right } = PRESET_MARGINS[preset];
	const values = {
		top: centimetres(top),
		bottom: centimetres(bottom),
		left: centimetres(left),
		right: centimetres(right),
	};
	return preset === "Mirrored" ? t("margins.mirrored-values", values) : t("margins.values", values);
}

function sizeDetail(size: PagePaper): string {
	const [width, height] = PAPERS[size];
	return t("size.values", { width: centimetres(width), height: centimetres(height) });
}

/** What a submenu of choices offers, of which one runs its command with `argument` set to it. */
interface Choices<Value extends string> {
	readonly label: string;
	readonly command: string;
	readonly argument: string;
	readonly values: readonly Value[];
	readonly nameOf: (value: Value) => string;
	readonly detailOf?: (value: Value) => string;
	/** Whether a section is set up as a choice has it. */
	readonly matches: (section: Section, value: Value) => boolean;
	/** The item after them, which opens a dialog with more. */
	readonly more?: MenuAction | undefined;
}

/** The Margins, Orientation and Size submenus of the Layout menu, each checking what all the selected sections have. `more` holds the items that open Page Setup from two of them. */
export function pageSetupActions(
	session: HeadlessSession,
	state: CommandState,
	more: { readonly margins?: MenuAction; readonly size?: MenuAction } = {},
): MenuAction[] {
	const sections = selectedSections();
	const submenu = <Value extends string>(choices: Choices<Value>): MenuAction => {
		const { label, command, argument, values, nameOf, detailOf, matches } = choices;
		const others = choices.more === undefined ? [] : [choices.more];
		const items = values.map((value) => ({
			label: nameOf(value),
			...(detailOf === undefined ? {} : { detail: detailOf(value) }),
			isChoice: true,
			checked: sections.length > 0 && sections.every((section) => matches(section, value)),
			run: () => void runCommand(session, command, { [argument]: value }),
		}));
		return { label, disabled: state.disabled.includes(command), submenu: [...items, ...others] };
	};
	return [
		submenu({
			label: t("margins.menu"),
			command: MARGINS,
			argument: "preset",
			values: PRESETS,
			nameOf: (preset) => t(`margins.${preset}`),
			detailOf: marginsDetail,
			matches: hasPreset,
			more: more.margins,
		}),
		submenu({
			label: t("orientation.menu"),
			command: ORIENTATION,
			argument: "orientation",
			values: ORIENTATIONS,
			nameOf: (orientation) => t(`orientation.${orientation}`),
			matches: (section, orientation) => section.orientation === orientation,
		}),
		submenu({
			label: t("size.menu"),
			command: SIZE,
			argument: "size",
			values: PAGE_PAPERS,
			nameOf: (size) => t(`size.${size}`),
			detailOf: sizeDetail,
			matches: hasSize,
			more: more.size,
		}),
	];
}
