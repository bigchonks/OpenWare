import { createSignal } from "solid-js";
import {
	type Args,
	type Command,
	command,
	interfaceSession,
	type Submenu,
	trackCommand,
} from "../../model/command.ts";
import { effectFor, effectSettings, setDialogFor } from "../../model/effect.ts";
import { pushState } from "../../model/history.ts";
import {
	focusIndex,
	hearThrough,
	isAudio,
	project,
	setProject,
	type Track,
} from "../../model/project.ts";
import { addStatePart } from "../../model/session-parts.ts";

type RealtimeEffect = NonNullable<Track["realtimeEffects"]>[number];
const [panelId, setPanelId] = createSignal<number>();
const panelIndex = () => project.tracks.findIndex((track) => track.id === panelId());
export const panelTrack = () => project.tracks[panelIndex()];
const stackOf = (track: Track) => track.realtimeEffects ?? [];
const flip = (on: unknown, was: boolean) => (on === undefined ? !was : Boolean(on));
const filledIn = (name: unknown, settings: unknown) =>
	effectSettings(effectFor(name), (settings ?? {}) as Args);

// Playback and export hear each enabled effect of a track's stack in turn, unless Enable effects is off.
hearThrough((track) => {
	const live = track.realtimeOff ? [] : stackOf(track).filter((each) => each.enabled);
	const channels = live.reduce((parts, { name, settings }) => {
		const all = { ...settings, first: 0, last: parts[0]?.length ?? 0 };
		return effectFor(name).process(
			parts.map((part) => part.slice()),
			all,
			track.sampleRate,
		);
	}, track.channels);
	return live.length > 0 ? { ...track, channels } : track;
});
addStatePart(() => ({ effectsPanel: panelTrack() ? panelIndex() : null }));

/** A command changing the stack of the track its args name, else the side panel's, as one undo step. */
function stackCommand(
	id: string,
	name: string,
	change: (track: Track, args: Args) => Partial<Track>,
): Command {
	return command(id, name, undefined, (args) => {
		const index = args.track === undefined ? panelIndex() : Number(args.track);
		const track = project.tracks[index];
		if (track === undefined || !isAudio(track)) return;
		setProject("tracks", index, change(track, args));
		pushState(`${name}: ${track.name}`, name);
	});
}
const changeAt = (track: Track, args: Args, update: (each: RealtimeEffect) => RealtimeEffect) => ({
	realtimeEffects: stackOf(track).map((each, i) =>
		i === Number(args.effect) ? update(each) : each,
	),
});
function moved(track: Track, from: number, to: number): RealtimeEffect[] {
	const rest = stackOf(track).filter((_, i) => i !== from);
	rest.splice(to, 0, ...stackOf(track).slice(from, from + 1));
	return rest;
}

/** The Effects button's: the side panel opens on the track, or closes while it shows it. */
export const effectsCommand = trackCommand("track.effects", "Effects", (track) =>
	setPanelId(panelId() === track.id ? undefined : track.id),
);
/** Opens the side panel on the focused audio track, else the first selected one. */
export const addRealtimeCommand = command(
	"effect.add-realtime",
	"Add Realtime Effects",
	"E",
	() => {
		const tracks = [
			project.tracks[focusIndex()],
			...project.tracks.filter((each) => each.selected),
		];
		setPanelId(tracks.find((each) => each !== undefined && isAudio(each))?.id ?? panelId());
	},
);
export const commands: Command[] = [
	effectsCommand,
	addRealtimeCommand,
	stackCommand("realtime.add", "Add Effect", (track, { name, settings }) => ({
		realtimeEffects: [
			...stackOf(track),
			{ name: effectFor(name).name, enabled: true, settings: filledIn(name, settings) },
		],
	})),
	stackCommand("realtime.settings", "Effect Settings", (track, args) =>
		changeAt(track, args, (each) => {
			const settings = filledIn(each.name, { ...each.settings, ...(args.settings as Args) });
			return { ...each, settings };
		}),
	),
	stackCommand("realtime.enabled", "Enable Effect", (track, args) =>
		changeAt(track, args, (each) => ({ ...each, enabled: flip(args.on, each.enabled) })),
	),
	stackCommand("realtime.remove", "Remove Effect", (track, args) => ({
		realtimeEffects: stackOf(track).filter((_, i) => i !== Number(args.effect)),
	})),
	stackCommand("realtime.move", "Move Effect", (track, args) => ({
		realtimeEffects: moved(track, Number(args.effect), Number(args.to)),
	})),
	stackCommand("realtime.enable-all", "Enable Effects", (track, args) => ({
		realtimeOff: !flip(args.on, !track.realtimeOff),
	})),
];

/** Runs the command `id` on the side panel's track. */
export const runOnPanel = (id: string, args: Args = {}) =>
	interfaceSession().run(id, { track: panelIndex(), ...args });
/** Opens the dialog of the side panel's effect at `index` on its settings; Apply keeps changes. */
export function openSettings(index: number): void {
	const live = panelTrack()?.realtimeEffects?.[index];
	if (live === undefined) return;
	const effect = effectFor(live.name);
	const typedOr = (typed: Args) => (Object.keys(typed).length > 0 ? typed : live.settings);
	setDialogFor({
		...effect,
		settings: (typed) => effectSettings(effect, typedOr(typed)),
		apply: (settings) => runOnPanel("realtime.settings", { effect: index, settings }),
	});
}
/** Add effect's item for effect.`id`: it joins the end of the stack and its settings open. */
const realtimeItem = (id: string): Command => ({
	name: effectFor(`effect.${id}`).name,
	run: () =>
		runOnPanel("realtime.add", { name: `effect.${id}` }).then(
			() => openSettings(stackOf(panelTrack() as Track).length - 1),
			() => undefined,
		),
});
/** The effects that can run live, which keep the length and need no other track, as in the Effect menu. */
const LIVE: [string, string[]][] = [
	["Volume and Compression", ["amplify", "compressor", "limiter"]],
	["EQ and Filters", ["bass-treble", "filter-curve", "graphic-eq", "high-pass", "low-pass"]],
	["Delay and Reverb", ["echo", "reverb"]],
	["Distortion and Modulation", ["distortion", "phaser", "tremolo", "wahwah"]],
	["Special", ["invert"]],
];
export const liveEffects = (): Submenu[] =>
	LIVE.map(([name, ids]) => ({ name, items: ids.map(realtimeItem) }));
