import { createStore } from "solid-js/store";

export interface Preferences {
	/** Tracks: name of new audio tracks, before their number. */
	defaultAudioTrackName: string;
	shortSeekPeriod: number;
	longSeekPeriod: number;
	/** Playback: seconds of selection an effect's Preview plays. */
	effectsPreviewLength: number;
	/** Interface: quietest meter level, dB. */
	meterDbRange: number;
	/** Interface: the Extra menu shows in the menu bar; the same switch as View > Extra Menus. */
	showExtraMenus: boolean;
	/** Behaviors: a command needing selected audio acts on all when none is. */
	selectAllAudioIfSelectionRequired: boolean;
	/** Behaviors: Cut leaves a cut line holding the removed audio. */
	enableCutLines: boolean;
	/** Behaviors: deleting moves later clips left, closing the gap. */
	editingAClipCanMoveOtherClips: boolean;
	/** Behaviors: pasted audio stays its own clip, splitting the one it lands in. */
	alwaysPasteAudioAsNewClips: boolean;
	/** Behaviors: track focus past the last track wraps to the first. */
	moveTrackFocusCycles: boolean;
	/** Behaviors: typing with an audio track selected adds a label. */
	typeToCreateALabel: boolean;
	/** Behaviors: Solo button mode, multi or simple (soloing unsolos the others). */
	soloButton: "multi" | "simple";
}

export const FACTORY_PREFERENCES: Readonly<Preferences> = {
	defaultAudioTrackName: "Audio",
	shortSeekPeriod: 1,
	longSeekPeriod: 15,
	effectsPreviewLength: 6,
	meterDbRange: -60,
	showExtraMenus: false,
	selectAllAudioIfSelectionRequired: false,
	enableCutLines: false,
	editingAClipCanMoveOtherClips: false,
	alwaysPasteAudioAsNewClips: false,
	moveTrackFocusCycles: false,
	typeToCreateALabel: false,
	soloButton: "multi",
};

const [preferences, setPreferences] = createStore<Preferences>({ ...FACTORY_PREFERENCES });

export { preferences, setPreferences };
