import { For } from "solid-js";
import { runOnTrack } from "../../../model/command.ts";
import { project, type Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { removeCommand, restoreCommand } from "../state.ts";
import "./cut-line-marks.css";

/** A track's cut lines, which a click restores and a right-click removes. */
export function CutLineMarks(props: { track: Track }) {
	const left = (at: number) => (at - project.view.start) / (project.view.end - project.view.start);
	return (
		<For each={props.track.cutLines}>
			{(line, index) => (
				<button
					type="button"
					class="cut-line"
					aria-label={t("Cut line at {time} s", { time: line.at.toFixed(3) })}
					style={{ left: `${left(line.at) * 100}%` }}
					onClick={() => runOnTrack(restoreCommand, props.track, { line: index() })}
					onContextMenu={(event) => {
						event.preventDefault();
						runOnTrack(removeCommand, props.track, { line: index() });
					}}
				/>
			)}
		</For>
	);
}
