import { For } from "solid-js";
import { LONGEST_SIDE } from "../../../model/resize-objects.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { MARGIN_SIDES, MOST_MARGIN } from "../../../model/text-margins.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { cellLayoutShown, tableSizeShown } from "../state.ts";

interface SectionsProps {
	readonly session: Session;
	readonly isDisabled: (command: string) => boolean;
}

/** A field for a length, which `command` takes in points as its argument `name`. */
function LengthField(
	props: SectionsProps & {
		label: string;
		value: number | null;
		command: string;
		name: string;
		most?: number;
		isAskedFor?: boolean;
	},
) {
	const set = (value: number | undefined) => {
		if (value !== undefined) runCommand(props.session, props.command, { [props.name]: value });
	};
	return (
		<NumberField
			label={props.label}
			value={props.value}
			most={props.most ?? LONGEST_SIDE}
			unit={lengthUnit(navigator.language)}
			disabled={props.isDisabled(props.command)}
			isAskedFor={props.isAskedFor ?? false}
			onCommit={set}
		/>
	);
}

/** The height of the rows and the width of the columns that hold the selected cells or the cursor's cell. */
function CellSize(props: SectionsProps) {
	return (
		<PaneSection name="cell-size" title={t("format-table.cell-size")}>
			<LengthField
				{...props}
				label={t("format-table.row-height")}
				value={tableSizeShown().rowHeight}
				command="table.cell-size"
				name="height"
				isAskedFor={askedSection() === "cell-size"}
			/>
			<LengthField
				{...props}
				label={t("format-table.column-width")}
				value={tableSizeShown().columnWidth}
				command="table.cell-size"
				name="width"
			/>
		</PaneSection>
	);
}

function TableSize(props: SectionsProps) {
	return (
		<PaneSection name="table-size" title={t("format-table.table-size")}>
			<For each={["height", "width"] as const}>
				{(side) => (
					<LengthField
						{...props}
						label={t(`format-shape.${side}`)}
						value={tableSizeShown()[side]}
						command="table.size"
						name={side}
					/>
				)}
			</For>
			<CheckField
				label={t("format-table.lock-aspect")}
				checked={tableSizeShown().isLocked}
				disabled={props.isDisabled("table.size")}
				onChange={(lockAspectRatio) => runCommand(props.session, "table.size", { lockAspectRatio })}
			/>
		</PaneSection>
	);
}

function CellMargins(props: SectionsProps) {
	return (
		<PaneSection name="cell-margins" title={t("format-table.cell-margins")}>
			<For each={MARGIN_SIDES}>
				{(side) => (
					<LengthField
						{...props}
						label={t(`format-table.${side}-margin`)}
						value={cellLayoutShown().margins[side] ?? null}
						command="table.cell-margins"
						name={side}
						most={MOST_MARGIN}
						isAskedFor={side === "left" && askedSection() === "cell-margins"}
					/>
				)}
			</For>
		</PaneSection>
	);
}

/** What the Format Table pane sets: the size of the selected cells or the cursor's cell, that of the whole table, and the cells' margins. */
export function FormatTableSections(props: SectionsProps) {
	return (
		<>
			<CellSize {...props} />
			<TableSize {...props} />
			<CellMargins {...props} />
		</>
	);
}
