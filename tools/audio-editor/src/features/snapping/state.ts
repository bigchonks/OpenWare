import { type Command, command, runCommand } from "../../model/command.ts";
import { project } from "../../model/project.ts";
import { selectTime, selectTracks } from "../../model/selection.ts";
import { grid, SNAP_OPTIONS, setGrid, snapped } from "../../model/snap.ts";

type Mode = "off" | "nearest" | "prior";

function setMode(mode: Mode): void {
	setGrid({ mode, ...(mode !== "off" && { lastMode: mode }) });
}

/** `on` sets Snap, omitted flips it. */
export const snapCommand: Command = {
	...command("view.snap", "Snap", undefined, ({ on }) =>
		setMode((typeof on === "boolean" ? on : grid.mode === "off") ? grid.lastMode : "off"),
	),
	checked: () => grid.mode !== "off",
};

/** Snap to: takes an option in lowercase. */
export const snapToCommand = command("view.snap-to", "Snap to", undefined, ({ to }) => {
	const option = String(to).toLowerCase();
	if (SNAP_OPTIONS.some((each) => each.toLowerCase() === option)) setGrid("to", option);
});

function drag({ start, end, tracks }: Readonly<Record<string, unknown>>): void {
	if (Array.isArray(tracks))
		selectTracks(tracks.flatMap((index) => project.tracks[Number(index)]?.id ?? []));
	selectTime(snapped(Number(start)), snapped(Number(end)));
}

const snapModeCommand = command("select.snap-mode", "Snap-To", undefined, ({ mode }) =>
	setMode(mode === "nearest" || mode === "prior" ? mode : "off"),
);
export const commands: Command[] = [
	snapCommand,
	snapToCommand,
	snapModeCommand,
	command("select.drag", "Drag", undefined, drag),
];

/** Extra > Selection's Snap-To Off, Snap-To Nearest and Snap-To Prior, one choice of the three. */
export const snapModeItems: Command[] = (
	[
		["off", "Snap-To Off"],
		["nearest", "Snap-To Nearest"],
		["prior", "Snap-To Prior"],
	] as const
).map(([mode, name]) => ({
	name,
	radio: true,
	checked: () => grid.mode === mode,
	run: () => runCommand(snapModeCommand, { mode }),
}));
