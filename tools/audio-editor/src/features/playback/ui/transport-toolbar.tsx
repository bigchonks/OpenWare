import { Pause, Play, SkipBack, SkipForward, Square } from "lucide-solid";
import type { JSX } from "solid-js";
import { type Command, runCommand } from "../../../model/command.ts";
import { transport } from "../../../model/transport.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { pauseCommand, play, skipCommands, stopCommand } from "../state.ts";

/** The Transport toolbar: Pause, Play, Stop, Skip to Start and Skip to End, then the controls it is given. */
export function TransportToolbar(props: { children?: JSX.Element }) {
	const stopped = () => transport.state === "Stopped";
	const [toStart, toEnd] = skipCommands as [Command, Command];
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Transport")}>
			<IconButton
				label={t("Pause")}
				keys="P"
				icon={Pause}
				disabled={stopped()}
				onClick={() => runCommand(pauseCommand)}
			/>
			<IconButton label={t("Play")} keys="Space" icon={Play} onClick={() => runCommand(play)} />
			<IconButton
				label={t("Stop")}
				icon={Square}
				disabled={stopped()}
				onClick={() => runCommand(stopCommand)}
			/>
			<IconButton
				label={t("Skip to Start")}
				keys="Home"
				icon={SkipBack}
				onClick={() => runCommand(toStart)}
			/>
			<IconButton
				label={t("Skip to End")}
				keys="End"
				icon={SkipForward}
				onClick={() => runCommand(toEnd)}
			/>
			{props.children}
		</div>
	);
}
