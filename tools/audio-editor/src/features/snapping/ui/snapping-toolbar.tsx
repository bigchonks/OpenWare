import { For } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { grid, SNAP_OPTIONS } from "../../../model/snap.ts";
import { t, translate } from "../../../text.ts";
import { snapCommand, snapToCommand } from "../state.ts";

/** The Snapping toolbar: Snap (what follows edges, clips, labels) and Snap to (the grid). */
export function SnappingToolbar() {
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Snapping")}>
			<label class="frame__toolbar">
				<input
					type="checkbox"
					checked={grid.mode !== "off"}
					onChange={(event) => runCommand(snapCommand, { on: event.currentTarget.checked })}
				/>
				{t("Snap")}
			</label>
			<select
				aria-label={t("Snap to")}
				onChange={(event) => runCommand(snapToCommand, { to: event.currentTarget.value })}
			>
				<For each={SNAP_OPTIONS}>
					{(option) => (
						<option value={option.toLowerCase()} selected={option.toLowerCase() === grid.to}>
							{translate(option)}
						</option>
					)}
				</For>
			</select>
		</div>
	);
}
