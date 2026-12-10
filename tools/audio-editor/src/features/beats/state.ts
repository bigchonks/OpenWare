import { type Command, command, runCommand, type Submenu } from "../../model/command.ts";
import { grid, setGrid } from "../../model/snap.ts";

export const BEAT_NOTES = [2, 4, 8, 16, 32, 64];

const timelineCommand = command("view.timeline", "Timeline", undefined, ({ format }) =>
	setGrid("timeline", format === "beats" ? "beats" : "seconds"),
);
export const tempoCommand = command("project.tempo", "Tempo", undefined, ({ tempo }) => {
	const bpm = Number(tempo);
	if (bpm > 0 && bpm <= 999) setGrid("tempo", bpm);
});
export const signatureCommand = command(
	"project.time-signature",
	"Time Signature",
	undefined,
	({ upper, lower }) => {
		const beats = Math.round(Number(upper ?? grid.upper));
		const note = Number(lower ?? grid.lower);
		if (beats >= 1 && beats <= 128 && BEAT_NOTES.includes(note))
			setGrid({ upper: beats, lower: note });
	},
);

export const timelineMenu: Submenu = {
	name: "Timeline",
	items: (
		[
			["seconds", "Minutes and Seconds"],
			["beats", "Beats and Measures"],
		] as const
	).map(([format, name]) => ({
		name,
		radio: true,
		checked: () => grid.timeline === format,
		run: () => runCommand(timelineCommand, { format }),
	})),
};

export const commands: Command[] = [timelineCommand, tempoCommand, signatureCommand];
