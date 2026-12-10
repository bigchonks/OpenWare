import { effectCommand, filtered, shelfSection } from "../../model/effect.ts";

/** Where the bass shelf ends and the treble shelf starts, in Hz. */
const [BASS_HZ, TREBLE_HZ] = [250, 3000];
const DEFAULTS = { bass: 0, treble: 0, volume: 0, linkVolumeControlToToneControls: false };
/** How far Volume falls to keep the level while a tone control is raised by `db`, or rises while it is lowered. */
const levelling = (db: unknown) => (Number(db) > 0 ? Number(db) / 2 : Number(db) / 4);
/** Bass and Treble, a low shelf and a high shelf on the selection, then Volume, which follows them while linked. */
export const bassTrebleCommand = effectCommand({
	id: "effect.bass-treble",
	name: "Bass and Treble",
	fields: [
		{ arg: "bass", label: "Bass (dB)", min: -30, max: 30, slider: true },
		{ arg: "treble", label: "Treble (dB)", min: -30, max: 30, slider: true },
		{ arg: "volume", label: "Volume (dB)", min: -30, max: 30, slider: true },
		{ arg: "linkVolumeControlToToneControls", label: "Link Volume control to Tone controls" },
	],
	settings: (typed) => {
		const settings = { ...DEFAULTS, ...typed };
		const volume = -levelling(settings.bass) - levelling(settings.treble);
		return settings.linkVolumeControlToToneControls ? { ...settings, volume } : settings;
	},
	process: (channels, { bass, treble, volume }, rate) => {
		const low = shelfSection(false, BASS_HZ, Number(bass), rate);
		const high = shelfSection(true, TREBLE_HZ, Number(treble), rate);
		const gain = 10 ** (Number(volume) / 20);
		return channels.map((samples) => [low, high].reduce(filtered, samples).map((s) => s * gain));
	},
});
