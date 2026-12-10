import {
	type Command,
	command,
	runCommand,
	type Submenu,
	trackCommand,
} from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { preferences } from "../../model/preferences.ts";
import { focusIndex, project, setProject, type Track } from "../../model/project.ts";

/** How far the Gain slider reaches each way, in dB, and the Pan slider, in percent. */
export const GAIN_LIMIT = 36;
export const PAN_LIMIT = 100;
type Mix = Partial<Pick<Track, "gain" | "pan" | "mute" | "solo">>;
const all = () => project.tracks;
const selected = () => project.tracks.filter((track) => track.selected);
const clamp = (n: unknown, limit: number) => Math.max(-limit, Math.min(limit, Number(n) || 0));
/** Changes the mix of `tracks` as one undo step named after the command `name`. */
function mix(tracks: readonly Track[], change: Mix, name: string): void {
	const ids = tracks.map((track) => track.id);
	setProject("tracks", (track) => ids.includes(track.id), change);
	pushState(name, name);
}
/** A track's Mute or Solo, which `on` switches on or off and which flips without it. */
const toggle = (key: "mute" | "solo", name: string, keys: string): Command => ({
	...trackCommand(`track.${key}`, name, (track, { on }) =>
		mix([track], { [key]: typeof on === "boolean" ? on : !track[key] }, name),
	),
	keys,
});
export const muteCommand = toggle("mute", "Mute/Unmute", "Shift+U");
/** Solo, which with the Solo button set to Simple unsolos the other tracks as it solos one. */
export const soloCommand: Command = {
	...trackCommand("track.solo", "Solo/Unsolo", (track, { on }) => {
		const solo = typeof on === "boolean" ? on : !track.solo;
		if (solo && preferences.soloButton === "simple")
			setProject("tracks", (each) => each.id !== track.id, { solo: false });
		mix([track], { solo }, "Solo/Unsolo");
	}),
	keys: "Shift+S",
};
export const gainCommand = trackCommand("track.gain", "Gain", (track, { gain }) =>
	mix([track], { gain: clamp(gain, GAIN_LIMIT) }, "Gain"),
);
export const panCommand = trackCommand("track.pan", "Pan", (track, { pan }) =>
	mix([track], { pan: clamp(pan, PAN_LIMIT) }, "Pan"),
);
/** A command giving the tracks `tracks` returns the mix `change`, as one undo step named after it. */
function mixing(names: [string, string, string?], tracks: () => Track[], change: Mix): Command {
	const [id, name, keys] = names;
	return command(id, name, keys, () => mix(tracks(), change, name));
}
/** Tracks > Mute/Unmute and Tracks > Pan. */
export const mixMenus: Submenu[] = [
	{
		name: "Mute/Unmute",
		items: [
			mixing(["tracks.mute-all", "Mute All Tracks", "Ctrl+U"], all, { mute: true }),
			mixing(["tracks.unmute-all", "Unmute All Tracks", "Ctrl+Shift+U"], all, { mute: false }),
			mixing(["tracks.mute", "Mute Tracks", "Ctrl+Alt+U"], selected, { mute: true }),
			mixing(["tracks.unmute", "Unmute Tracks", "Ctrl+Shift+Alt+U"], selected, { mute: false }),
		],
	},
	{
		name: "Pan",
		items: [
			mixing(["tracks.pan-left", "Left"], selected, { pan: -PAN_LIMIT }),
			mixing(["tracks.pan-right", "Right"], selected, { pan: PAN_LIMIT }),
			mixing(["tracks.pan-center", "Center"], selected, { pan: 0 }),
		],
	},
];
/** An item moving the focused track's Gain or Pan, `key`, by `by` through `slider`, its command. */
function nudge(name: string, slider: Command, [key, by]: ["gain" | "pan", number]): Command {
	return {
		name,
		run: () => {
			const track = project.tracks[focusIndex()];
			if (track !== undefined) runCommand(slider, { [key]: track[key] + by });
		},
	};
}
/** Extra > Track's steps of the focused track's Gain, in dB, and Pan, in percent. */
export const focusedMixCommands: Command[] = [
	nudge("Increase Gain on Focused Track", gainCommand, ["gain", 1]),
	nudge("Decrease Gain on Focused Track", gainCommand, ["gain", -1]),
	nudge("Pan Left on Focused Track", panCommand, ["pan", -10]),
	nudge("Pan Right on Focused Track", panCommand, ["pan", 10]),
];
const trackMix = [muteCommand, soloCommand, gainCommand, panCommand];
/** Every mixing command, for the session and the shortcut keys. */
export const commands = [...trackMix, ...mixMenus.flatMap((menu) => menu.items)];
