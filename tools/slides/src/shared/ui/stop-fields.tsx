import { type JSX, Show } from "solid-js";
import type { FillEditor } from "../../model/fill-editor.ts";
import { STOP_COUNT } from "../../model/given-gradient.ts";
import type { GradientSettings } from "../../model/gradient-settings.ts";
import type { Session } from "../../model/session.ts";
import { t } from "../../text.ts";
import { ColourChoice } from "./colour-choice.tsx";
import { GradientStops } from "./gradient-stops.tsx";
import { NumberField } from "./number-field.tsx";
import { TransparencySetting } from "./transparency-setting.tsx";
import "./stop-fields.css";

const PERCENT = { name: "percent", points: 1, step: 1 } as const;

/** The stops of a gradient, and the settings of the chosen one. `colourMenu` is the button that opens the colours. */
export function StopFields(props: {
	session: Session;
	editor: FillEditor;
	settings: GradientSettings;
	colourMenu: JSX.Element;
}) {
	const stops = () => props.settings.stops;
	const stop = () => stops()[props.editor.selectedStop()];
	const set = (name: "position" | "brightness") => (value: number | undefined) => {
		if (value !== undefined) props.editor.changeStop(props.session, { [name]: value });
	};
	return (
		<>
			<Show when={props.editor.fill()?.gradient}>
				{(gradient) => (
					<GradientStops
						gradient={gradient()}
						stops={stops()}
						chosen={props.editor.selectedStop()}
						onChoose={props.editor.setChosenStop}
						onMove={(position) => props.editor.changeStop(props.session, { position })}
					/>
				)}
			</Show>
			<div class="stop-fields__buttons">
				<button
					type="button"
					disabled={stops().length >= STOP_COUNT.most}
					onClick={() => props.editor.addStop(props.session)}
				>
					{t("fill-effects.add-stop")}
				</button>
				<button
					type="button"
					disabled={stops().length <= STOP_COUNT.least}
					onClick={() => props.editor.removeStop(props.session)}
				>
					{t("fill-effects.remove-stop")}
				</button>
			</div>
			<ColourChoice menu={props.colourMenu} hex={props.editor.selectedStopHex()} />
			<NumberField
				label={t("fill-effects.position")}
				value={stop()?.position ?? null}
				most={100}
				unit={PERCENT}
				onCommit={set("position")}
			/>
			<TransparencySetting
				value={stop()?.transparency ?? 0}
				onCommit={(transparency) => props.editor.changeStop(props.session, { transparency })}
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
