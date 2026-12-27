import { type JSX, Show } from "solid-js";
import type { GradientSettings } from "../../../model/gradient-settings.ts";
import { selectedShapes } from "../../../model/object-selection.ts";
import type { Session } from "../../../model/session.ts";
import { ColourChoice } from "../../../shared/ui/colour-choice.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { t } from "../../../text.ts";
import {
	addStop,
	changeStop,
	removeStop,
	STOP_COUNT,
	selectedStop,
	selectedStopHex,
	setChosenStop,
} from "../state.ts";
import { GradientStops } from "./gradient-stops.tsx";
import { TransparencySetting } from "./transparency-setting.tsx";
import "./stop-fields.css";

const PERCENT = { name: "percent", points: 1, step: 1 } as const;

/** The stops of a gradient, and the settings of the chosen one. `colourMenu` is the button that opens the colours. */
export function StopFields(props: {
	session: Session;
	settings: GradientSettings;
	colourMenu: JSX.Element;
}) {
	const stops = () => props.settings.stops;
	const stop = () => stops()[selectedStop()];
	const set = (name: "position" | "brightness") => (value: number | undefined) => {
		if (value !== undefined) changeStop(props.session, { [name]: value });
	};
	return (
		<>
			<Show when={selectedShapes()[0]?.fill.gradient}>
				{(gradient) => (
					<GradientStops
						gradient={gradient()}
						stops={stops()}
						chosen={selectedStop()}
						onChoose={setChosenStop}
						onMove={(position) => changeStop(props.session, { position })}
					/>
				)}
			</Show>
			<div class="stop-fields__buttons">
				<button
					type="button"
					disabled={stops().length >= STOP_COUNT.most}
					onClick={() => addStop(props.session)}
				>
					{t("fill-effects.add-stop")}
				</button>
				<button
					type="button"
					disabled={stops().length <= STOP_COUNT.least}
					onClick={() => removeStop(props.session)}
				>
					{t("fill-effects.remove-stop")}
				</button>
			</div>
			<ColourChoice menu={props.colourMenu} hex={selectedStopHex()} />
			<NumberField
				label={t("fill-effects.position")}
				value={stop()?.position ?? null}
				most={100}
				unit={PERCENT}
				onCommit={set("position")}
			/>
			<TransparencySetting
				value={stop()?.transparency ?? 0}
				onCommit={(transparency) => changeStop(props.session, { transparency })}
			/>
			<NumberField
				label={t("fill-effects.brightness")}
				value={stop()?.brightness ?? null}
				least={-100}
				most={100}
				unit={PERCENT}
				onCommit={set("brightness")}
			/>
		</>
	);
}
