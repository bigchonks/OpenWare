import { For, type JSX } from "solid-js";
import { AUTOMATIC, type LineStyle } from "../../model/box-elements.ts";
import { BOX_SETTINGS, type BoxSetting, type CustomSide } from "../../model/box-settings.ts";
import { t } from "../../text.ts";
import { BorderColumns } from "./border-columns.tsx";
import { ColourField } from "./colour-field.tsx";
import { LineStyles } from "./line-styles.tsx";
import { RadioChoices } from "./radio-choices.tsx";
import { TickBox } from "./tick-box.tsx";

/** What the settings that all borders have are, null for each that differs in what they are for. */
interface BorderLook {
	readonly setting: BoxSetting | null;
	readonly style: LineStyle | null;
	readonly colour: string | null;
}

/** Which borders are drawn and with which line, for text as for pages. */
export function BorderForm<Side extends CustomSide>(props: {
	settings: BorderLook;
	/** The sides that can be drawn, and those that are. */
	sides: readonly Side[];
	drawn: readonly string[];
	/** Whether no side is drawn alone. */
	hasOneBorder?: boolean;
	/** The settings after the line and its colour. */
	fields: JSX.Element;
	preview: JSX.Element;
	hasOptions: boolean;
	onChange: (changed: { setting?: BoxSetting; style?: LineStyle; colour?: string }) => void;
	onToggle: (side: Side) => void;
	onOptions: () => void;
}) {
	return (
		<BorderColumns
			first={
				<RadioChoices
					label={t("borders.setting")}
					hasHeading={true}
					choices={BOX_SETTINGS.map((each) => [each, t(`borders.setting-${each}`)] as const)}
					chosen={props.settings.setting ?? ""}
					onChoose={(setting) => props.onChange({ setting })}
				/>
			}
			columns={[
				<>
					<LineStyles
						chosen={props.settings.style}
						onChoose={(style) => props.onChange({ style })}
					/>
					<ColourField
						label={t("borders.colour")}
						colour={props.settings.colour}
						first={AUTOMATIC}
						onChoose={(colour) => props.onChange({ colour })}
					/>
					{props.fields}
				</>,
				<>
					{props.preview}
					<div class="border-columns__sides">
						<For each={props.sides}>
							{(side) => (
								<TickBox
									label={t(`borders.${side}`)}
									checked={props.drawn.includes(side)}
									disabled={props.hasOneBorder ?? false}
									onChange={() => props.onToggle(side)}
								/>
							)}
						</For>
					</div>
					<button type="button" disabled={!props.hasOptions} onClick={() => props.onOptions()}>
						{t("borders.options")}
					</button>
				</>,
			]}
		/>
	);
}
