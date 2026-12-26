import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { FULL_SCALE, LONGEST_SIDE, MOST_SCALE, sizeShown } from "../state.ts";

const PERCENT = { name: "percent", points: 1, step: 1 } as const;
const DEGREES = { name: "degrees", points: 1, step: 1 } as const;
/** The turns that the arrows of Rotation go to. Any other that is typed is taken too. */
const TURNS = { least: -360, most: 720 } as const;

/** The Format Shape pane's Size section: how large the selected objects are, and how far they are turned. */
export function SizeSection(props: { session: Session; disabled: boolean }) {
	const set = (name: string) => (value: number | undefined) => {
		if (value !== undefined) runCommand(props.session, "object.size", { [name]: value });
	};
	const side = (name: "height" | "width") => (
		<NumberField
			label={t(`format-shape.${name}`)}
			value={sizeShown()[name]}
			most={LONGEST_SIDE}
			unit={lengthUnit(navigator.language)}
			disabled={props.disabled}
			onCommit={set(name)}
		/>
	);
	const scale = (name: "scaleHeight" | "scaleWidth", label: string) => (
		<NumberField
			label={label}
			value={props.disabled ? null : FULL_SCALE}
			most={MOST_SCALE}
			unit={PERCENT}
			disabled={props.disabled}
			onCommit={set(name)}
		/>
	);
	return (
		<PaneSection name="size" title={t("format-shape.size")}>
			{side("height")}
			{side("width")}
			<NumberField
				label={t("format-shape.rotation")}
				value={sizeShown().rotation}
				{...TURNS}
				unit={DEGREES}
				disabled={props.disabled || sizeShown().rotation === null}
				isAskedFor={askedSection() === "size"}
				onCommit={set("rotation")}
			/>
			{scale("scaleHeight", t("format-shape.scale-height"))}
			{scale("scaleWidth", t("format-shape.scale-width"))}
			<CheckField
				label={t("format-shape.lock-aspect")}
				checked={props.disabled ? false : sizeShown().lockAspectRatio}
				disabled={props.disabled}
				onChange={(lockAspectRatio) =>
					runCommand(props.session, "object.size", { lockAspectRatio })
				}
			/>
		</PaneSection>
	);
}
