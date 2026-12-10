import { ChevronDown } from "lucide-solid";
import { noteTrackMenu } from "../features/note-tracks/index.ts";
import { sendTrackItem } from "../features/send-to/index.ts";
import { viewItems } from "../features/spectrogram/index.ts";
import { timeTrackMenu } from "../features/time-track/index.ts";
import { formatMenu } from "../features/track-format/index.ts";
import { trackMenuCommands } from "../features/tracks/index.ts";
import { isAudio, type Track } from "../model/project.ts";
import { MenuBarMenu } from "./menu-bar-menu.tsx";

/** A track's Track menu: Rename Track and the moves, then an audio track's Send Track, views, channels, colour, format and rate, a time track's range or a note track's octave moves. */
export function TrackMenu(props: { track: Track }) {
	const audio = () =>
		isAudio(props.track)
			? [sendTrackItem(props.track), ...viewItems(props.track), ...formatMenu(props.track)]
			: [];
	return (
		<MenuBarMenu
			name="Track menu"
			icon={ChevronDown}
			commands={[
				...trackMenuCommands(props.track),
				...audio(),
				...timeTrackMenu(props.track),
				...noteTrackMenu(props.track),
			]}
		/>
	);
}
