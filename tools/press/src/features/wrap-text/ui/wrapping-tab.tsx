import type { Arguments } from "../../../model/command.ts";
import { MOST_POINTS } from "../../../model/size-objects.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import type { DistanceSide } from "../../../model/wrap-settings.ts";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import { DISTANCE_SIDES, SIDE_NAMES, styleNames, usedBy, wrapSettings } from "../state.ts";
import "./wrapping-tab.css";

/** The Text Wrapping tab of the Layout dialog. `typed` holds the settings changed in it, by the names the command takes. */
export function WrappingTab(props: { typed: Arguments; onType: (typed: Arguments) => void }) {
	const settings = typedSettings(wrapSettings, () => props.typed);
	const used = () => usedBy(settings().style);
	const change = (changed: Arguments) => props.onType({ ...props.typed, ...changed });
	const distance = (side: DistanceSide) => {
		const isUsed = () => (side === "top" || side === "bottom" ? used().down : used().across);
		return (
			<div class="wrapping-tab__distance">
				<span aria-hidden="true">{t(`wrap-text.${side}`)}</span>
				<NumberBox
					label={t(`wrap-text.${side}`)}
					unit={t("wrap-text.centimetres")}
					value={settings()[side] / POINTS_PER_CENTIMETRE}
					least={0}
					most={MOST_POINTS / POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={!isUsed()}
					onType={(length) => change({ [side]: length * POINTS_PER_CENTIMETRE })}
				/>
			</div>
		);
	};
	return (
		<div class="wrapping-tab">
			<RadioChoices
				label={t("wrap-text.style")}
				hasHeading={true}
				choices={styleNames("dialog")}
				chosen={settings().style}
				onChoose={(style) => change({ style })}
			/>
			<RadioChoices
				label={t("wrap-text.sides")}
				hasHeading={true}
				disabled={!used().sides}
				choices={SIDE_NAMES.map((side) => [side, t(`wrap-text.sides-${side}`)] as const)}
				chosen={settings().sides}
				onChoose={(sides) => change({ sides })}
			/>
			<fieldset class="wrapping-tab__distances">
				<legend>{t("wrap-text.distance")}</legend>
				{DISTANCE_SIDES.map(distance)}
			</fieldset>
		</div>
	);
}
