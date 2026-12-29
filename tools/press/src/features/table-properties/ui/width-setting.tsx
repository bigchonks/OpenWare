import { Show } from "solid-js";
import { lengthUnit } from "../../../model/length-unit.ts";
import { option } from "../../../model/options.ts";
import { PERCENT_RANGE, type PreferredWidth, percentOf } from "../../../model/preferred-width.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "../../../model/table-limits.ts";
import { DialogPart } from "../../../shared/ui/dialog-part.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { shownWidths } from "../state.ts";

type WidthUnit = "per-cent" | "length";

const UNITS: readonly WidthUnit[] = ["per-cent", "length"];

/** Asks for a width as a share or as a length, as it is given. */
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
					unit={lengthUnit().sign}
					value={props.points}
					range={[LEAST_WIDTH, MOST_WIDTH]}
					scale={lengthUnit().points}
					step={lengthUnit().step}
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

/** Asks for the width that a table, a column or a cell is to have: whether it has one, and that as a length or as a share. */
export function WidthSetting(props: {
	name: keyof ReturnType<typeof shownWidths>;
	width: PreferredWidth;
	onType: (width: PreferredWidth) => void;
}) {
	const share = () => percentOf(props.width);
	const isNone = () => props.width === "none";
	const unit = (): WidthUnit => (share() === undefined ? "length" : "per-cent");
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
				nameOf={(each) =>
					each === "length" ? t(`options.${option("unit")}`) : t("table-properties.per-cent")
				}
				disabled={isNone()}
				onChoose={measureIn}
			/>
		</DialogPart>
	);
}
