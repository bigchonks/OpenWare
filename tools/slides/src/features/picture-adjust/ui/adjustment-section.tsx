import { For, type JSX } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { ADJUSTMENT_SECTIONS, type AdjustmentSectionName, adjustmentsShown } from "../state.ts";
import { AdjustmentField } from "./adjustment-field.tsx";

/** A section of the Format Picture pane that adjusts the image: its settings, as the picture selected first has them. `presets` is the button that opens its gallery, and `children` what follows the settings. */
export function AdjustmentSection(props: {
	session: Session;
	name: AdjustmentSectionName;
	presets: JSX.Element;
	children?: JSX.Element;
}) {
	const section = () => ADJUSTMENT_SECTIONS[props.name];
	const set = (name: string) => (value: number) =>
		runCommand(props.session, section().command, { [name]: value });
	return (
		<PaneSection name={props.name} title={t(section().title)}>
			{props.presets}
			<For each={section().fields}>
				{(field, index) => (
					<AdjustmentField
						label={t(field.label)}
						value={adjustmentsShown()?.[field.name] ?? null}
						least={field.least}
						most={field.most}
						unit={field.unit}
						step={field.step}
						isAskedFor={index() === 0 && askedSection() === props.name}
						onCommit={set(field.name)}
					/>
				)}
			</For>
			{props.children}
		</PaneSection>
	);
}
