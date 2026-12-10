import { project } from "../../../model/project.ts";
import { transport } from "../../../model/transport.ts";
import { formatTime } from "../../../shared/format-time.ts";
import { t } from "../../../text.ts";
import "./time-toolbar.css";

/** The Time toolbar: the play head's position while playing or paused, and the cursor's while stopped. */
export function TimeToolbar() {
	const position = () =>
		transport.state === "Stopped" ? project.selection.start : transport.position;
	return (
		<div class="time-toolbar" role="toolbar" aria-label={t("Time")}>
			{/* Not a live region: it changes many times a second while playing. */}
			<span
				class="time-toolbar__position"
				role="status"
				aria-label={t("Audio position")}
				aria-live="off"
			>
				{formatTime(position())}
			</span>
		</div>
	);
}
