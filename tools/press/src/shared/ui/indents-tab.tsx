import type { Arguments } from "../../model/command.ts";
import { MOST_INDENT } from "../../model/indents.ts";
import { lengthUnit } from "../../model/length-unit.ts";
import { HEIGHT_RANGE, LINES_RANGE, MOST_SPACE } from "../../model/paragraph-arguments.ts";
import {
	ALIGNMENTS,
	LINE_SPACINGS,
	OUTLINE_LEVELS,
	type OutlineLevel,
	type ShownSettings,
	SPECIAL_INDENTS,
} from "../../model/paragraph-settings.ts";
import { t } from "../../text.ts";
import { LengthField } from "./length-field.tsx";
import { ListSetting } from "./list-setting.tsx";
import { TickBox } from "./tick-box.tsx";

interface TabProps {
	readonly settings: ShownSettings;
	/** Whether the outline level cannot be set. */
	readonly isLevelLocked?: boolean;
	/** Gets what is changed, with undefined for what it brings back to its usual value. */
	readonly onChange: (changed: Arguments) => void;
}

const [BODY_TEXT] = OUTLINE_LEVELS;

function levelName(level: OutlineLevel): string {
	if (level === BODY_TEXT) return t("paragraph.body-text");
	return t("paragraph.level", { level: OUTLINE_LEVELS.indexOf(level) });
}

function GeneralSettings(props: TabProps) {
	const isBodyText = () => (props.settings.outlineLevel ?? BODY_TEXT) === BODY_TEXT;
	return (
		<fieldset>
			<legend>{t("paragraph.general")}</legend>
			<div class="paragraph-tabs__general">
				<ListSetting
					label={t("paragraph.alignment")}
					choices={ALIGNMENTS}
					chosen={props.settings.alignment}
					nameOf={(alignment) => t(`paragraph.alignment-${alignment}`)}
					onChoose={(alignment) => props.onChange({ alignment })}
				/>
				<ListSetting
					label={t("paragraph.outline-level")}
					choices={OUTLINE_LEVELS}
					chosen={props.settings.outlineLevel}
					nameOf={levelName}
					disabled={props.isLevelLocked ?? false}
					onChoose={(outlineLevel) => props.onChange({ outlineLevel })}
				/>
				<TickBox
					label={t("paragraph.collapsed")}
					checked={props.settings.collapsed}
					disabled={isBodyText()}
					onChange={(collapsed) => props.onChange({ collapsed })}
				/>
			</div>
		</fieldset>
	);
}

function IndentSettings(props: TabProps) {
	const isMirrored = () => props.settings.mirrorIndents === true;
	const side = (name: "left" | "right", label: string) => (
		<LengthField
			label={label}
			unit={lengthUnit().sign}
			value={props.settings[name]}
			range={[-MOST_INDENT, MOST_INDENT]}
			scale={lengthUnit().points}
			step={lengthUnit().step}
			onType={(length) => props.onChange({ [name]: length })}
		/>
	);
	return (
		<fieldset>
			<legend>{t("paragraph.indentation")}</legend>
			<div class="paragraph-tabs__fields">
				{side("left", isMirrored() ? t("paragraph.inside") : t("paragraph.left"))}
				{side("right", isMirrored() ? t("paragraph.outside") : t("paragraph.right"))}
				<ListSetting
					label={t("paragraph.special")}
					choices={SPECIAL_INDENTS}
					chosen={props.settings.special}
					nameOf={(special) => t(`paragraph.special-${special}`)}
					onChoose={(special) => props.onChange({ special, by: undefined })}
				/>
				<LengthField
					label={t("paragraph.by")}
					unit={lengthUnit().sign}
					value={props.settings.by}
					range={[0, MOST_INDENT]}
					scale={lengthUnit().points}
					step={lengthUnit().step}
					disabled={props.settings.special === "(none)"}
					onType={(by) => props.onChange({ by })}
				/>
			</div>
			<TickBox
				label={t("paragraph.mirrorIndents")}
				checked={props.settings.mirrorIndents}
				onChange={(mirrorIndents) => props.onChange({ mirrorIndents })}
			/>
		</fieldset>
	);
}

function SpacingSettings(props: TabProps) {
	const isInPoints = () => {
		const { lineSpacing } = props.settings;
		return lineSpacing === "At least" || lineSpacing === "Exactly";
	};
	const space = (name: "before" | "after") => (
		<LengthField
			label={t(`paragraph.${name}`)}
			unit={t("paragraph.points")}
			value={props.settings[name]}
			range={[0, MOST_SPACE]}
			step={1}
			onType={(points) => props.onChange({ [name]: points })}
		/>
	);
	return (
		<fieldset>
			<legend>{t("paragraph.spacing")}</legend>
			<div class="paragraph-tabs__fields">
				{space("before")}
				{space("after")}
				<ListSetting
					label={t("paragraph.line-spacing")}
					choices={LINE_SPACINGS}
					chosen={props.settings.lineSpacing}
					nameOf={(lines) => t(`paragraph.lines-${lines}`)}
					onChoose={(lineSpacing) => props.onChange({ lineSpacing, at: undefined })}
				/>
				<LengthField
					label={t("paragraph.at")}
					unit={isInPoints() ? t("paragraph.points") : t("paragraph.lines")}
					value={props.settings.at}
					range={isInPoints() ? HEIGHT_RANGE : LINES_RANGE}
					step={isInPoints() ? 1 : 0.1}
					onType={(at) => props.onChange({ at })}
				/>
			</div>
			<TickBox
				label={t("paragraph.noSpaceSameStyle")}
				checked={props.settings.noSpaceSameStyle}
				onChange={(noSpaceSameStyle) => props.onChange({ noSpaceSameStyle })}
			/>
		</fieldset>
	);
}

/** The Indents and Spacing tab of the Paragraph dialog. */
export function IndentsTab(props: TabProps) {
	return (
		<>
			<GeneralSettings {...props} />
			<IndentSettings {...props} />
			<SpacingSettings {...props} />
		</>
	);
}
