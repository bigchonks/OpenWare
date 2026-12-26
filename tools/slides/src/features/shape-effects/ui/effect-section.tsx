import { For, type JSX, Show } from "solid-js";
import type { EffectName } from "../../../model/effect-galleries.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { ColourChoice } from "../../../shared/ui/colour-choice.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { EFFECT_KINDS, effectShown } from "../state.ts";

/** What a press of a field's arrows adds, by what its number counts. */
const UNITS = {
	percent: { name: "percent", points: 1, step: 1 },
	pt: { name: "pt", points: 1, step: 0.5 },
	degrees: { name: "degrees", points: 1, step: 1 },
} as const;

/**
 * A section of the Format Shape pane's Effects page: the presets of an effect, its colour and its
 * settings, which are blank where the selected objects differ or have none. `presets` and
 * `colourMenu` are the buttons that open the gallery and the colours.
 */
export function EffectSection(props: {
	session: Session;
	name: EffectName;
	disabled: boolean;
	presets: JSX.Element;
	colourMenu: JSX.Element;
}) {
	const kind = () => EFFECT_KINDS[props.name];
	const shown = () => effectShown(props.name);
	const set = (field: string) => (value: number | undefined) => {
		if (value !== undefined) runCommand(props.session, kind().command, { [field]: value });
	};
	return (
		<PaneSection name={props.name} title={t(`format-shape.${props.name}`)}>
			{props.presets}
			<Show when={kind().colour !== undefined}>
				<ColourChoice menu={props.colourMenu} hex={shown().colour?.hex} />
			</Show>
			<For each={kind().fields}>
				{(field, index) => (
					<NumberField
						label={t(field.label)}
						value={shown().settingIn(field)}
						least={field.least}
						most={field.most}
						unit={UNITS[field.unit]}
						disabled={props.disabled}
						isAskedFor={index() === 0 && askedSection() === props.name}
						onCommit={set(field.name)}
					/>
				)}
			</For>
		</PaneSection>
	);
}
