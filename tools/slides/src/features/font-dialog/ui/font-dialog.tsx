import { createMemo, createSignal, For, type JSX, Show } from "solid-js";
import { currentSlide } from "../../../model/document.ts";
import { FONTS } from "../../../model/fonts.ts";
import { formatsNow } from "../../../model/format-text.ts";
import { shownColour } from "../../../model/palette.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { namedChoices } from "../../../shared/named-choices.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { ColourChoice } from "../../../shared/ui/colour-choice.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { TabList } from "../../../shared/ui/tab-list.tsx";
import { t } from "../../../text.ts";
import {
	AUTOMATIC,
	BY_RANGE,
	FONT_STYLES,
	type FontTab,
	firstTab,
	fontDialog,
	OFFSET_RANGE,
	type ShownSettings,
	SIZE_RANGE,
	SPACING_KINDS,
	shownSettings,
	type TypedSettings,
	UNDERLINE_NAMES,
} from "../state.ts";
import "./font-dialog.css";

const POINT = { name: "pt", points: 1, step: 1 } as const;
const FINE_POINT = { ...POINT, step: 0.1 } as const;
const PERCENT = { name: "percent", points: 1, step: 1 } as const;
const PANEL = "font-panel";

/** The names that the dialog's choices show. */
const LABELS = {
	Regular: "font-dialog.regular",
	Italic: "font.italic",
	Bold: "font.bold",
	"Bold Italic": "font-dialog.bold-italic",
	Normal: "font-dialog.normal",
	Expanded: "font-dialog.expanded",
	Condensed: "font-dialog.condensed",
	"(none)": "font-dialog.underline-none",
	"Single line": "font-dialog.underline-single",
	"Double line": "font-dialog.underline-double",
	"Heavy line": "font-dialog.underline-heavy",
	"Dotted line": "font-dialog.underline-dotted",
	"Dotted heavy line": "font-dialog.underline-dotted-heavy",
	"Dash line": "font-dialog.underline-dash",
	"Dash heavy line": "font-dialog.underline-dash-heavy",
	"Dash long line": "font-dialog.underline-dash-long",
	"Dash long heavy line": "font-dialog.underline-dash-long-heavy",
	"Dot dash line": "font-dialog.underline-dot-dash",
	"Dot dash heavy line": "font-dialog.underline-dot-dash-heavy",
	"Dot dot dash line": "font-dialog.underline-dot-dot-dash",
	"Dot dot dash heavy line": "font-dialog.underline-dot-dot-dash-heavy",
	"Wavy line": "font-dialog.underline-wavy",
	"Wavy heavy line": "font-dialog.underline-wavy-heavy",
	"Wavy double line": "font-dialog.underline-wavy-double",
} as const;

/** The name that a choice shows. */
function nameOf(choice: keyof typeof LABELS): string {
	return t(LABELS[choice]);
}

/** Makes the button that opens the colours, given what takes the name of the one chosen. */
type ColourMenu = (button: {
	label: string;
	/** The colour in use now, as #RRGGBB, or empty. */
	current: string;
	disabled: boolean;
	choose: (colour: string) => void;
}) => JSX.Element;

/** What the parts of the dialog show and change. */
interface PartProps {
	settings: ShownSettings;
	onType: (typed: TypedSettings) => void;
}

/** The fonts to choose from: the theme's, then all others, with the text's own if Openware has it not. */
function fontChoices(own: string) {
	const { heading, body } = currentSlide()?.master.theme.fonts ?? { heading: "", body: "" };
	const themeFonts = [
		{ value: "+Heading", label: t("font.headings", { font: heading }) },
		{ value: "+Body", label: t("font.body", { font: body }) },
	];
	const known = [...themeFonts, ...FONTS.map((font) => ({ value: font, label: font }))];
	const isKnown = own === "" || known.some(({ value }) => value === own);
	return isKnown ? known : [...known, { value: own, label: own }];
}

/** The colour that a name shows on the slide, as #RRGGBB, or undefined for none and for the text's own. */
function hexOfName(name: string): string | undefined {
	const slide = currentSlide();
	const isNamed = name !== "" && name !== AUTOMATIC && slide !== undefined;
	return isNamed ? shownColour(name, slide.colours) : undefined;
}

/** A colour's button with the colour beside it. */
function ColourButton(props: {
	label: string;
	hex: string | undefined;
	disabled?: boolean;
	menu: ColourMenu;
	onChoose: (colour: string) => void;
}) {
	return (
		<ColourChoice
			menu={props.menu({
				label: props.label,
				current: props.hex ?? "",
				disabled: props.disabled ?? false,
				choose: props.onChoose,
			})}
			hex={props.hex}
		/>
	);
}

/** The font, its style and size, and the text's colour and underline. */
function LetterFields(props: PartProps & { colourMenu: ColourMenu }) {
	const colour = () => hexOfName(props.settings.colour);
	const underlineColour = () => {
		const own = colour() ?? formatsNow()[0]?.colour.hex;
		return props.settings.underlineColour === AUTOMATIC
			? own
			: hexOfName(props.settings.underlineColour);
	};
	return (
		<div class="font-dialog__fields">
			<ChoiceField
				label={t("font-dialog.font")}
				value={props.settings.font}
				choices={fontChoices(props.settings.font)}
				onChange={(font) => props.onType({ font })}
			/>
			<ChoiceField
				label={t("font-dialog.style")}
				value={props.settings.style}
				choices={namedChoices(FONT_STYLES, nameOf)}
				onChange={(style) => props.onType({ style })}
			/>
			<NumberField
				label={t("font-dialog.size")}
				value={props.settings.size}
				{...SIZE_RANGE}
				unit={POINT}
				onChange={(size) => props.onType({ size })}
			/>
			<ColourButton
				label={t("font-dialog.colour")}
				hex={colour()}
				menu={props.colourMenu}
				onChoose={(name) => props.onType({ colour: name })}
			/>
			<ChoiceField
				label={t("font-dialog.underline-style")}
				value={props.settings.underline}
				choices={namedChoices(UNDERLINE_NAMES, nameOf)}
				onChange={(underline) => props.onType({ underline })}
			/>
			<ColourButton
				label={t("font-dialog.underline-colour")}
				hex={underlineColour()}
				disabled={props.settings.underline === "(none)"}
				menu={props.colourMenu}
				onChoose={(name) => props.onType({ underlineColour: name })}
			/>
		</div>
	);
}

/** The checkboxes of the effects, with what each clears: the one it excludes, and the number that Offset had for it. */
const EFFECTS = [
	{
		name: "strikethrough",
		label: "font.strikethrough",
		clears: { doubleStrikethrough: false },
	},
	{
		name: "doubleStrikethrough",
		label: "font-dialog.double-strikethrough",
		clears: { strikethrough: false },
	},
	{
		name: "superscript",
		label: "font.superscript",
		clears: { subscript: false, offset: undefined },
	},
	{
		name: "subscript",
		label: "font.subscript",
		clears: { superscript: false, offset: undefined },
	},
	{ name: "smallCaps", label: "font-dialog.small-caps", clears: { allCaps: false } },
	{ name: "allCaps", label: "font-dialog.all-caps", clears: { smallCaps: false } },
	{ name: "equaliseHeight", label: "font-dialog.equalise-height", clears: {} },
] as const;

/** The effects on the letters. Checking one clears the one that it excludes, and gives Offset its usual number. */
function EffectFields(props: PartProps) {
	const isOnLine = () => props.settings.superscript === false && props.settings.subscript === false;
	return (
		<fieldset class="font-dialog__effects">
			<legend>{t("font-dialog.effects")}</legend>
			<For each={EFFECTS}>
				{({ name, label, clears }) => (
					<CheckField
						label={t(label)}
						checked={props.settings[name]}
						onChange={(isChecked) => props.onType({ ...clears, [name]: isChecked })}
					/>
				)}
			</For>
			<NumberField
				label={t("font-dialog.offset")}
				value={props.settings.offset}
				{...OFFSET_RANGE}
				unit={PERCENT}
				disabled={isOnLine()}
				onChange={(offset) => props.onType({ offset })}
			/>
		</fieldset>
	);
}

/** The space between characters, and the sizes that are kerned. */
function SpacingFields(props: PartProps) {
	const space = (by: number | undefined) =>
		props.onType(props.settings.spacing === "Normal" ? { spacing: "Expanded", by } : { by });
	return (
		<div class="font-dialog__spacing">
			<ChoiceField
				label={t("font-dialog.spacing")}
				value={props.settings.spacing}
				choices={namedChoices(SPACING_KINDS, nameOf)}
				onChange={(spacing) => props.onType({ spacing })}
			/>
			<NumberField
				label={t("font-dialog.by")}
				value={props.settings.by}
				{...BY_RANGE}
				unit={FINE_POINT}
				onChange={space}
			/>
			<CheckField
				label={t("font-dialog.kerning")}
				checked={props.settings.kerning}
				onChange={(kerning) => props.onType({ kerning })}
			/>
			<NumberField
				label={t("font-dialog.kerning-from")}
				value={props.settings.kerningFrom}
				{...SIZE_RANGE}
				unit={POINT}
				disabled={props.settings.kerning === false}
				onChange={(kerningFrom) => props.onType({ kerningFrom })}
			/>
		</div>
	);
}

/** The dialog's settings, which start as the text has them. Only those a person changes are applied. */
function Settings(props: { session: Session; colourMenu: ColourMenu }) {
	const [typed, setTyped] = createSignal<TypedSettings>({});
	const [tab, setTab] = createSignal<FontTab>(firstTab());
	const settings = createMemo(() => shownSettings(typed()));
	const type = (changed: TypedSettings) => setTyped((before) => ({ ...before, ...changed }));
	const accept = () => void fontDialog.run(props.session, "format.font", { ...typed() });
	return (
		<div class="font-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<TabList
				label={t("format.font")}
				tabs={[
					{ id: "font", label: t("format.font") },
					{ id: "spacing", label: t("character-spacing.title") },
				]}
				selected={tab()}
				panel={PANEL}
				onSelect={setTab}
			/>
			<div
				id={PANEL}
				class="font-dialog__panel"
				role="tabpanel"
				aria-labelledby={`${PANEL}-${tab()}`}
			>
				<Show
					when={tab() === "font"}
					fallback={<SpacingFields settings={settings()} onType={type} />}
				>
					<LetterFields settings={settings()} onType={type} colourMenu={props.colourMenu} />
					<EffectFields settings={settings()} onType={type} />
				</Show>
			</div>
			<DialogProblem text={fontDialog.problem()} />
			<OkCancel onOk={accept} onCancel={fontDialog.close} />
		</div>
	);
}

/** Asks for the look of the text's letters. `colourMenu` opens the colours, and `onClosed` puts the focus back where it was. */
export function FontDialog(props: {
	session: Session;
	colourMenu: ColourMenu;
	onClosed: () => void;
}) {
	return (
		<SettingsDialog
			title={t("format.font")}
			class="font-dialog"
			dialog={fontDialog}
			onClosed={props.onClosed}
		>
			<Settings session={props.session} colourMenu={props.colourMenu} />
		</SettingsDialog>
	);
}
