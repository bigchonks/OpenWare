import { createUniqueId } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { POSITIONS, type ShownFont, SPACINGS } from "../../../model/font-settings.ts";
import { LEAST_SIZE, MOST_SIZE } from "../../../model/font-sizes.ts";
import { MOST_DISTANCE } from "../../../model/text-settings.ts";
import {
	LIGATURE_NAMES,
	MOST_SETS,
	NO_SET,
	NUMBER_FORM_NAMES,
	NUMBER_SPACING_NAMES,
} from "../../../model/typography.ts";
import { typedNumber } from "../../../shared/typed-number.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { SettingBox } from "../../../shared/ui/setting-box.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";

const SCALES = [
	{
		label: "",
		choices: [200, 150, 100, 90, 80, 66, 50, 33].map((scale) => ({
			value: String(scale),
			label: `${scale}%`,
		})),
	},
];

const SETS = [NO_SET, ...Array.from({ length: MOST_SETS }, (_, at) => at + 1)] as const;

interface TabProps {
	readonly settings: ShownFont;
	readonly onChange: (changed: Arguments) => void;
}

/** Which way the characters are spaced or moved, and how far. */
function ShiftFields<Way extends (typeof SPACINGS | typeof POSITIONS)[number]>(
	props: TabProps & { readonly name: "spacing" | "position"; readonly ways: readonly Way[] },
) {
	const by = () => `${props.name}By` as const;
	const way = () => props.settings[props.name];
	return (
		<div class="font-dialog__pair">
			<ListSetting
				label={t(`font-dialog.${props.name}`)}
				choices={props.ways}
				chosen={props.ways.find((each) => each === way()) ?? null}
				nameOf={(each) => t(`advanced-find.way-${each}`)}
				onChoose={(chosen) => props.onChange({ [props.name]: chosen })}
			/>
			<LengthField
				label={t("font-dialog.by")}
				unit={t("paragraph.points")}
				step={0.1}
				value={props.settings[by()]}
				range={[0, MOST_DISTANCE]}
				disabled={way() === "Normal"}
				onType={(distance) => props.onChange({ [by()]: distance })}
			/>
		</div>
	);
}

/** The scale of the characters, the space between them, and how far they are off the line. */
function SpacingFields(props: TabProps) {
	const id = createUniqueId();
	const scale = () => {
		const shown = props.settings.scale;
		return shown === null ? "" : `${shown}%`;
	};
	return (
		<fieldset class="font-dialog__group font-dialog__group--narrow" aria-labelledby={id}>
			<legend id={id}>{t("font-dialog.character-spacing")}</legend>
			<SettingBox
				label={t("font-dialog.scale")}
				value={String(props.settings.scale ?? "")}
				shown={scale()}
				groups={SCALES}
				onChoose={(typed) => props.onChange({ scale: typedNumber(typed) })}
			/>
			<ShiftFields {...props} name="spacing" ways={SPACINGS} />
			<ShiftFields {...props} name="position" ways={POSITIONS} />
			<div class="font-dialog__wide">
				<TickBox
					label={t("font-dialog.kerning")}
					checked={props.settings.kerning}
					onChange={(kerning) => props.onChange({ kerning })}
				/>
			</div>
			<LengthField
				label={t("font-dialog.kerning-from")}
				unit={t("paragraph.points")}
				step={0.1}
				value={props.settings.kerningFrom}
				range={[LEAST_SIZE, MOST_SIZE]}
				disabled={props.settings.kerning === false}
				onType={(kerningFrom) => props.onChange({ kerningFrom })}
			/>
		</fieldset>
	);
}

/** The features of the font that draw its letters and numbers in other ways. */
function FeatureFields(props: TabProps) {
	const id = createUniqueId();
	return (
		<fieldset class="font-dialog__group font-dialog__group--narrow" aria-labelledby={id}>
			<legend id={id}>{t("font-dialog.features")}</legend>
			<div class="font-dialog__wide">
				<ListSetting
					label={t("font-dialog.ligatures")}
					choices={LIGATURE_NAMES}
					chosen={props.settings.ligatures}
					nameOf={(kind) => t(`font-dialog.ligatures-${kind}`)}
					onChoose={(ligatures) => props.onChange({ ligatures })}
				/>
			</div>
			<ListSetting
				label={t("font-dialog.number-spacing")}
				choices={NUMBER_SPACING_NAMES}
				chosen={props.settings.numberSpacing}
				nameOf={(kind) => t(`font-dialog.number-spacing-${kind}`)}
				onChoose={(numberSpacing) => props.onChange({ numberSpacing })}
			/>
			<ListSetting
				label={t("font-dialog.number-forms")}
				choices={NUMBER_FORM_NAMES}
				chosen={props.settings.numberForms}
				nameOf={(kind) => t(`font-dialog.number-forms-${kind}`)}
				onChoose={(numberForms) => props.onChange({ numberForms })}
			/>
			<ListSetting
				label={t("font-dialog.stylistic-set")}
				choices={SETS}
				chosen={props.settings.stylisticSet}
				nameOf={(set) => (set === NO_SET ? t("font-dialog.no-set") : String(set))}
				onChoose={(stylisticSet) => props.onChange({ stylisticSet })}
			/>
			<div class="font-dialog__wide">
				<TickBox
					label={t("font-dialog.alternates")}
					checked={props.settings.contextualAlternates}
					onChange={(contextualAlternates) => props.onChange({ contextualAlternates })}
				/>
			</div>
		</fieldset>
	);
}

/** How the characters are spaced and placed, and the features of their font. */
export function AdvancedTab(props: TabProps) {
	return (
		<div class="font-dialog__tab">
			<SpacingFields {...props} />
			<FeatureFields {...props} />
		</div>
	);
}
