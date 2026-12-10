import { type Args, type Command, command, enabledWhen, runCommand } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { project, projectEnd } from "../../model/project.ts";
import { playbackMoves, transport } from "../../model/transport.ts";

function playCutPreview(): void {
	const { start, end } = project.selection;
	playbackMoves.playParts([
		[Math.max(0, start - 2), start],
		[end, Math.min(end + 1, projectEnd())],
	]);
}

const seek =
	(direction: number) =>
	({ long }: Args) =>
		playbackMoves.seekBy(
			direction * (long ? preferences.longSeekPeriod : preferences.shortSeekPeriod),
		);

const playing = () => transport.state === "Playing";
const [seekBack, seekForward] = enabledWhen(playing, [
	command("transport.seek-back", "Seek Back", "ArrowLeft", seek(-1)),
	command("transport.seek-forward", "Seek Forward", "ArrowRight", seek(1)),
]) as [Command, Command];

const longSeek = (seekBy: Command): Command => ({
	name: `Long ${seekBy.name}`,
	keys: `Shift+${seekBy.keys}`,
	enabled: playing,
	run: () => runCommand(seekBy, { long: true }),
});

export const cutPreviewCommand = command(
	"transport.play-cut-preview",
	"Play Cut Preview",
	"C",
	playCutPreview,
);
/** Also the track area's arrows while playing: Left and Right seek; Shift uses the Long period. */
export const seekCommands: Command[] = [
	seekBack,
	seekForward,
	longSeek(seekBack),
	longSeek(seekForward),
];
export const commands: Command[] = [cutPreviewCommand, ...seekCommands];
