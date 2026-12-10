import { FastForward } from "lucide-solid";
import { type Command, runCommand } from "../../../model/command.ts";
import { transport } from "../../../model/transport.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { type Player, playAtSpeedCommands } from "../state.ts";
/** The Play-at-Speed toolbar: Play-at-Speed, which Shift and a click plays once, and the Playback speed slider. */
export function PlayAtSpeedToolbar(props: { play: Player }) {
	const [setSpeed, play, playOnce] = playAtSpeedCommands(props.play) as [Command, Command, Command];
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Play-at-Speed")}>
			<IconButton
				label={t("Play-at-Speed")}
				icon={FastForward}
				onClick={(event) => runCommand(event.shiftKey ? playOnce : play)}
			/>
			<input
				type="range"
				aria-label={t("Playback speed")}
				aria-valuetext={transport.speed.toFixed(2)}
				min="0.01"
				max="3"
				step="0.01"
				value={transport.speed}
				onInput={(event) => runCommand(setSpeed, { speed: Number(event.currentTarget.value) })}
			/>
		</div>
	);
}
