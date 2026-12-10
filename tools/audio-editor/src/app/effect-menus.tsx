import type { Openware } from "@openware/tool-sdk";
import { adjustableFadeCommand } from "../features/adjustable-fade/index.ts";
import { autoDuckCommand } from "../features/auto-duck/index.ts";
import { bassTrebleCommand } from "../features/bass-treble/index.ts";
import { beatFinderCommand } from "../features/beat-finder/index.ts";
import { changePitchCommand } from "../features/change-pitch/index.ts";
import { changeSpeedCommand } from "../features/change-speed/index.ts";
import { changeTempoCommand } from "../features/change-tempo/index.ts";
import { chirpCommand } from "../features/chirp/index.ts";
import { classicFiltersCommand } from "../features/classic-filters/index.ts";
import { clickRemovalCommand } from "../features/click-removal/index.ts";
import { clipFixCommand } from "../features/clip-fix/index.ts";
import { compressorCommand } from "../features/compressor/index.ts";
import { contrastItem } from "../features/contrast/index.ts";
import { crossfadeClipsCommand, crossfadeTracksCommand } from "../features/crossfades/index.ts";
import { delayCommand } from "../features/delay/index.ts";
import { distortionCommand } from "../features/distortion/index.ts";
import { dtmfCommand } from "../features/dtmf/index.ts";
import { echoCommand } from "../features/echo/index.ts";
import { amplifyCommand, repeatCommand } from "../features/effects/index.ts";
import { fadeCommands } from "../features/fades/index.ts";
import { filterCurveCommand } from "../features/filter-curve/index.ts";
import { findClippingCommand } from "../features/find-clipping/index.ts";
import { graphicEqCommand } from "../features/graphic-eq/index.ts";
import { invertCommand } from "../features/invert/index.ts";
import { labelSoundsCommand } from "../features/label-sounds/index.ts";
import { commands as legacyDynamics } from "../features/legacy-dynamics/index.ts";
import { limiterCommand } from "../features/limiter/index.ts";
import { loudnessCommand } from "../features/loudness/index.ts";
import { applyMacroMenu, macroManagerItem } from "../features/macros/index.ts";
import { measureRmsCommand } from "../features/measure-rms/index.ts";
import { phaserCommand, tremoloCommand, wahwahCommand } from "../features/modulation/index.ts";
import { noiseCommand } from "../features/noise/index.ts";
import { noiseGateCommand } from "../features/noise-gate/index.ts";
import { noiseReductionCommand } from "../features/noise-reduction/index.ts";
import { normalizeCommand } from "../features/normalize/index.ts";
import { notchCommand } from "../features/notch/index.ts";
import { passFilterCommands } from "../features/pass-filters/index.ts";
import { paulstretchCommand } from "../features/paulstretch/index.ts";
import { plotSpectrumItem } from "../features/plot-spectrum/index.ts";
import { pluckCommand } from "../features/pluck/index.ts";
import { addRealtimeCommand } from "../features/realtime-effects/index.ts";
import { regularLabelsCommand } from "../features/regular-labels/index.ts";
import { repairCommand } from "../features/repair/index.ts";
import { repeatSelectionCommand } from "../features/repeat/index.ts";
import { reverbCommand } from "../features/reverb/index.ts";
import { reverseCommand } from "../features/reverse/index.ts";
import { rhythmTrackCommand } from "../features/rhythm-track/index.ts";
import { rissetDrumCommand } from "../features/risset-drum/index.ts";
import { sampleDataItems } from "../features/sample-data/index.ts";
import { shelfCommand } from "../features/shelf/index.ts";
import { silenceCommand } from "../features/silence/index.ts";
import { slidingStretchCommand } from "../features/sliding-stretch/index.ts";
import { spectralToolsMenu } from "../features/spectral-edit/index.ts";
import { studioFadeOutCommand } from "../features/studio-fade-out/index.ts";
import { toneCommand } from "../features/tone/index.ts";
import { truncateSilenceCommand } from "../features/truncate-silence/index.ts";
import { vocoderCommand } from "../features/vocoder/index.ts";
import { type Command, runCommand } from "../model/command.ts";
import { analyzerItem, effectItem } from "../model/effect.ts";
import { MenuBarMenu } from "./menu-bar-menu.tsx";

/** A submenu of the Effect menu holding the items of the effects whose commands it is given. */
const effectMenu = (name: string, items: Command[]) => ({ name, items: items.map(effectItem) });
const volumeCommands = [amplifyCommand, autoDuckCommand, compressorCommand, limiterCommand];
const eqCommands = [
	bassTrebleCommand,
	filterCurveCommand,
	graphicEqCommand,
	...passFilterCommands,
	notchCommand,
	shelfCommand,
];
const pitchCommands = [changePitchCommand, changeSpeedCommand, changeTempoCommand];
const repairCommands = [
	clickRemovalCommand,
	clipFixCommand,
	noiseGateCommand,
	noiseReductionCommand,
];
/** The Effect menu: Add Realtime Effects, Repeat Last Effect, then the effects grouped as in the desktop editor. */
const allEffects = [
	addRealtimeCommand,
	repeatCommand,
	effectMenu("Volume and Compression", [...volumeCommands, normalizeCommand, loudnessCommand]),
	{
		name: "Fading",
		items: [
			effectItem(adjustableFadeCommand),
			{ ...crossfadeClipsCommand, run: () => runCommand(crossfadeClipsCommand) },
			...[crossfadeTracksCommand, ...fadeCommands, studioFadeOutCommand].map(effectItem),
		],
	},
	effectMenu("EQ and Filters", eqCommands),
	effectMenu("Delay and Reverb", [delayCommand, echoCommand, reverbCommand]),
	effectMenu("Distortion and Modulation", [
		...[distortionCommand, phaserCommand, tremoloCommand, vocoderCommand, wahwahCommand],
	]),
	effectMenu("Noise Removal and Repair", [...repairCommands, repairCommand]),
	effectMenu("Pitch and Tempo", [...pitchCommands, paulstretchCommand, slidingStretchCommand]),
	effectMenu("Special", [
		invertCommand,
		repeatSelectionCommand,
		reverseCommand,
		truncateSilenceCommand,
	]),
	spectralToolsMenu,
	effectMenu("Legacy", [classicFiltersCommand, ...legacyDynamics]),
];
/** The Generate menu: the generators in alphabetical order. */
const generators = [
	chirpCommand,
	dtmfCommand,
	noiseCommand,
	pluckCommand,
	rhythmTrackCommand,
	rissetDrumCommand,
	silenceCommand,
	toneCommand,
].map(effectItem);

/** The Analyze menu: the analyzers with settings open their dialogs, and Measure RMS shows its result at once. */
const analyzers = [
	contrastItem,
	plotSpectrumItem,
	...[beatFinderCommand, findClippingCommand, labelSoundsCommand].map(effectItem),
	analyzerItem(measureRmsCommand),
];

/** The Generate, Effect, Analyze and Tools menus; Tools dialogs follow the effect dialogs, and they and macros save to `openware`. */
export function EffectMenus(props: { openware: Openware }) {
	return (
		<>
			<MenuBarMenu name="Generate" commands={generators} />
			<MenuBarMenu name="Effect" commands={allEffects} />
			<MenuBarMenu name="Analyze" commands={analyzers} />
			<MenuBarMenu
				name="Tools"
				commands={[
					macroManagerItem,
					applyMacroMenu(props.openware),
					effectItem(regularLabelsCommand),
					...sampleDataItems(props.openware),
				]}
			/>
		</>
	);
}
