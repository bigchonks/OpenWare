import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { FontSetting } from "../../../shared/ui/font-setting.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import {
	acceptDropCap,
	closeDropCap,
	DISTANCE_RANGE,
	isDropping,
	LINES_RANGE,
	openedDropCap,
	POSITIONS,
	type ShownDropCap,
} from "../state.ts";
import "./drop-cap-dialog.css";

/** The names of the positions, which are those of the menu's items. */
const POSITION_NAMES = {
	None: () => t("drop-cap.none"),
	Dropped: () => t("drop-cap.dropped"),
	"In margin": () => t("drop-cap.in-margin"),
} as const;

/** Asks where the first letters of the cursor's paragraph stand, their font, how many lines high they are and how far from the text. */
export function DropCapDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<ShownDropCap>(openedDropCap());
	const change = (changed: Partial<ShownDropCap>) => setSettings({ ...settings(), ...changed });
	const isOff = () => settings().position === "None";
	return (
		<DefineDialog
			open={isDropping()}
			title={t("drop-cap.title")}
			onOpen={() => setSettings(openedDropCap())}
			onAccept={() => void acceptDropCap(props.session, settings())}
			onClose={closeDropCap}
		>
			<RadioChoices
				label={t("drop-cap.position")}
				choices={POSITIONS.map((position) => [position, POSITION_NAMES[position]()])}
				chosen={settings().position}
				hasHeading={true}
				onChoose={(position) => change({ position })}
			/>
			<div class="drop-cap-dialog__settings">
				<FontSetting
					font={settings().font}
					disabled={isOff()}
					onChoose={(font) => change({ font })}
				/>
				<LengthField
					label={t("drop-cap.lines")}
					unit=""
					value={settings().lines}
					range={LINES_RANGE}
					step={1}
					disabled={isOff()}
					onType={(lines) => change({ lines })}
				/>
				<LengthField
					label={t("drop-cap.distance")}
					unit={t("paragraph.centimetres")}
					value={settings().distance}
					range={DISTANCE_RANGE}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={isOff()}
					onType={(distance) => change({ distance })}
				/>
			</div>
		</DefineDialog>
	);
}
