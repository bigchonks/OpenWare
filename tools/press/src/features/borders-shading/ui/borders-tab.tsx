import { Show } from "solid-js";
import { AUTOMATIC } from "../../../model/box-elements.ts";
import {
	BOX_SETTINGS,
	CUSTOM_SIDES,
	type CustomSide,
	drawnSides,
	type GivenBox,
	LINE_WIDTHS,
} from "../../../model/box-settings.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { hasInside, type ShownBox } from "../state.ts";
import { BoxPreview } from "./box-preview.tsx";
import { LineStyles } from "./line-styles.tsx";

/** How each width is written. */
const WIDTH_SIGNS: Readonly<Record<number, string>> = {
	0.25: "¼",
	0.5: "½",
	0.75: "¾",
	1.5: "1½",
	2.25: "2¼",
	4.5: "4½",
};

function widthLabel(width: number): string {
	return t("borders.points", { size: WIDTH_SIGNS[width] ?? width });
}

/** The Borders tab: which borders are drawn, with which line, and how that looks. */
export function BordersTab(props: {
	settings: ShownBox;
	onChange: (changed: GivenBox) => void;
	/** Opens the dialog for the space between text and border. */
	onOptions: () => void;
}) {
	/** Text has one border all round it, so none of its sides is drawn alone. */
	const isText = () => props.settings.applyTo === "Text";
	const isInside = () => hasInside(props.settings.applyTo);
	const drawn = () =>
		drawnSides(props.settings.setting ?? "None", props.settings.sides ?? []) as readonly string[];
	const width = () => LINE_WIDTHS.find((each) => each === props.settings.width) ?? null;
	const toggle = (side: CustomSide) => {
		const sides = CUSTOM_SIDES.filter((each) => drawn().includes(each) !== (each === side));
		props.onChange({ setting: "Custom", sides });
	};
	const SideBox = (box: { side: CustomSide }) => (
		<TickBox
			label={t(`borders.${box.side}`)}
			checked={drawn().includes(box.side)}
			disabled={isText()}
			onChange={() => toggle(box.side)}
		/>
	);
	return (
		<div class="borders-dialog__columns">
			<RadioChoices
				label={t("borders.setting")}
				hasHeading={true}
				choices={BOX_SETTINGS.map((each) => [each, t(`borders.setting-${each}`)] as const)}
				chosen={props.settings.setting ?? ""}
				onChoose={(setting) => props.onChange({ setting })}
			/>
			<div class="borders-dialog__fields">
				<LineStyles chosen={props.settings.style} onChoose={(style) => props.onChange({ style })} />
				<ColourField
					label={t("borders.colour")}
					colour={props.settings.colour}
					first={AUTOMATIC}
					onChoose={(colour) => props.onChange({ colour })}
				/>
				<ListSetting
					label={t("borders.width")}
					choices={LINE_WIDTHS}
					chosen={width()}
					nameOf={widthLabel}
					onChoose={(chosen) => props.onChange({ width: chosen })}
				/>
			</div>
			<div class="borders-dialog__fields">
				<BoxPreview
					settings={props.settings}
					hasInside={isInside()}
					onPress={isText() ? undefined : toggle}
				/>
				<div class="borders-dialog__sides">
					<SideBox side="top" />
					<SideBox side="bottom" />
					<SideBox side="left" />
					<SideBox side="right" />
					<Show when={isInside()}>
						<SideBox side="inside-horizontal" />
					</Show>
				</div>
				<button
					type="button"
					disabled={props.settings.applyTo !== "Paragraph"}
					onClick={() => props.onOptions()}
				>
					{t("borders.options")}
				</button>
			</div>
		</div>
	);
}
