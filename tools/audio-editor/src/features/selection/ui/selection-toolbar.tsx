import { project } from "../../../model/project.ts";
import { ModeSelect } from "../../../shared/ui/mode-select.tsx";
import { t } from "../../../text.ts";
import { selectionMode } from "../logic/selection-mode.ts";
import {
	chooseSelectionMode,
	type SelectionModeId,
	selectionModeId,
	typeSelectionField,
} from "../state.ts";
import { TimeField } from "./time-field.tsx";
import "./selection-toolbar.css";

const MODES: [SelectionModeId, string][] = [
	["start-end", "Start and End"],
	["start-length", "Start and Length"],
	["length-end", "Length and End"],
	["length-center", "Length and Center"],
];

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** The Selection toolbar: the selected time in two fields, which the mode chooses between. */
export function SelectionToolbar() {
	const mode = () => selectionMode(selectionModeId());
	const values = () => mode().read(project.selection);
	const field = (index: 0 | 1) => (
		<TimeField
			label={capitalized(mode().quantities[index])}
			name={`Selection ${mode().quantities[index]}`}
			seconds={values()[index]}
			onCommit={(seconds) => typeSelectionField(index, seconds)}
		/>
	);
	return (
		<div class="selection-toolbar" role="toolbar" aria-label={t("Selection")}>
			<ModeSelect
				label={t("Selection mode")}
				modes={MODES}
				chosen={selectionModeId()}
				onChoose={(id) => chooseSelectionMode(id as SelectionModeId)}
			/>
			{field(0)}
			{field(1)}
		</div>
	);
}
