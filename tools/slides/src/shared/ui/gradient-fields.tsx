import { type JSX, Show } from "solid-js";
import type { FillEditor } from "../../model/fill-editor.ts";
import {
	GRADIENT_FOCUSES,
	GRADIENT_TYPES,
	type GradientSettings,
	type GradientType,
} from "../../model/gradient-settings.ts";
import { GRADIENT_VARIATIONS, VARIATION_NAMES } from "../../model/gradient-variations.ts";
import type { Session } from "../../model/session.ts";
import { t } from "../../text.ts";
import { CheckField } from "./check-field.tsx";
import { ChoiceField } from "./choice-field.tsx";
import { NumberField } from "./number-field.tsx";
import { StopFields } from "./stop-fields.tsx";

const DEGREES = { name: "degrees", points: 1, step: 1 } as const;

/** The directions of a gradient of a type, each with the settings that give it. */
function directionsOf(type: GradientType) {
	if (type !== "linear") {
		return GRADIENT_FOCUSES.map((direction) => ({
			value: direction as string,
			label: t(`gradient-focus.${direction}`),
			settings: { direction },
		}));
	}
	return VARIATION_NAMES.flatMap((name) => {
		const angle = GRADIENT_VARIATIONS[name];
		if (angle === null) return [];
		return [{ value: String(angle), label: t(`gradient-variation.${name}`), settings: { angle } }];
	});
}

/** The settings of a gradient fill. `presets` and `colourMenu` are the buttons that open the preset gradients and the colours of a stop. */
export function GradientFields(props: {
	session: Session;
	editor: FillEditor;
	settings: GradientSettings;
	presets: JSX.Element;
	colourMenu: JSX.Element;
}) {
	const set = (settings: Readonly<Record<string, unknown>>) =>
		props.editor.setGradient(props.session, settings);
	const directions = () => directionsOf(props.settings.type);
	const direction = () => {
		const { type, angle, direction: focus } = props.settings;
		const shown = type === "linear" ? String(angle) : focus;
		return directions().some(({ value }) => value === shown) ? (shown ?? "") : "";
	};
	const turnTo = (value: string) => {
		const chosen = directions().find((each) => each.value === value);
		if (chosen !== undefined) set(chosen.settings);
	};
	return (
		<>
			{props.presets}
			<ChoiceField
				label={t("fill-effects.type")}
				value={props.settings.type}
				choices={GRADIENT_TYPES.map((value) => ({ value, label: t(`gradient-type.${value}`) }))}
				onChange={(type) => set({ type })}
			/>
			<ChoiceField
				label={t("fill-effects.direction")}
				value={direction()}
				choices={directions()}
				disabled={props.settings.type === "path"}
				onChange={turnTo}
			/>
			<NumberField
				label={t("fill-effects.angle")}
				value={props.settings.angle}
				most={359.9}
				unit={DEGREES}
				disabled={props.settings.angle === null}
				onCommit={(angle) => angle !== undefined && set({ angle })}
			/>
			<StopFields
				session={props.session}
				editor={props.editor}
				settings={props.settings}
				colourMenu={props.colourMenu}
			/>
			<Show when={props.editor.canTurn}>
				<CheckField
					label={t("fill-effects.rotate-with-shape")}
					checked={props.settings.rotateWithShape}
					onChange={(rotateWithShape) => set({ rotateWithShape })}
				/>
			</Show>
		</>
	);
}
