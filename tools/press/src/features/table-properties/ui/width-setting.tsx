import { Show } from "solid-js";
import { PERCENT_RANGE, type PreferredWidth, percentOf } from "../../../model/preferred-width.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "../../../model/table-limits.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { shownWidths } from "../state.ts";
import { DialogPart } from "./dialog-part.tsx";

type WidthUnit = "per-cent" | "centimetres";

const UNITS: readonly WidthUnit[] = ["per-cent", "centimetres"];

/** Asks for a width as a share or in centimetres, as it is given. */
function WidthField(props: {
	share: number | undefined;
	points: number;
	disabled: boolean;
	onType: (width: PreferredWidth) => void;
}) {
	return (
		<Show
			when={props.share !== undefined}
			fallback={
				<LengthField
					label={t("table-properties.width")}
					unit={t("paragraph.centimetres")}
					value={props.points}
					range={[LEAST_WIDTH, MOST_WIDTH]}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={props.disabled}
					onType={props.onType}
				/>
			}
		>
			<LengthField
				label={t("table-properties.width")}
				unit={t("table-properties.per-cent-sign")}
				value={props.share ?? null}
				range={[PERCENT_RANGE.least, PERCENT_RANGE.most]}
				step={1}
				onType={(percent) => props.onType(`${percent}%`)}
			/>
		</Show>
	);
}

/** Asks for the width that a table, a column or a cell is to have: whether it has one, and that in centimetres or as a share. */
export function WidthSetting(props: {
	name: keyof ReturnType<typeof shownWidths>;
	width: PreferredWidth;
	onType: (width: PreferredWidth) => void;
}) {
	const share = () => percentOf(props.width);
	const isNone = () => props.width === "none";
	const unit = (): WidthUnit => (share() === undefined ? "centimetres" : "per-cent");
	const points = () => {
		const { width } = props;
		return typeof width === "number" ? width : shownWidths()[props.name].drawn;
	};
	/** Has the same width in another unit. */
	const measureIn = (asked: WidthUnit) => {
		if (asked === unit()) return;
		const { around } = shownWidths()[props.name];
		if (asked === "per-cent") props.onType(`${Math.round((100 * points()) / around)}%`);
		else props.onType((around * (share() ?? 0)) / 100);
	};
	return (
		<DialogPart heading={t("table-properties.size")}>
			<TickBox
				label={t("table-properties.preferred-width")}
				checked={!isNone()}
				onChange={(isSet) => props.onType(isSet ? points() : "none")}
			/>
			<WidthField share={share()} points={points()} disabled={isNone()} onType={props.onType} />
			<ListSetting
				label={t("table-properties.width-unit")}
				choices={UNITS}
				chosen={unit()}
				nameOf={(each) => t(`table-properties.${each}`)}
				disabled={isNone()}
				onChoose={measureIn}
			/>
		</DialogPart>
	);
}
