import type { AudioState, HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { adjustableFadeCommand } from "./features/adjustable-fade/state.ts";
import { commands as align } from "./features/align/state.ts";
import { autoDuckCommand } from "./features/auto-duck/state.ts";
import { bassTrebleCommand } from "./features/bass-treble/state.ts";
import { beatFinderCommand } from "./features/beat-finder/state.ts";
import { commands as beats } from "./features/beats/state.ts";
import { changePitchCommand } from "./features/change-pitch/state.ts";
import { changeSpeedCommand } from "./features/change-speed/state.ts";
import { changeTempoCommand } from "./features/change-tempo/state.ts";
import { chirpCommand } from "./features/chirp/state.ts";
import { classicFiltersCommand } from "./features/classic-filters/state.ts";
import { clickRemovalCommand } from "./features/click-removal/state.ts";
import { clipFixCommand } from "./features/clip-fix/state.ts";
import { commands as clipMove } from "./features/clip-move/state.ts";
import { commands as clipPitchSpeed } from "./features/clip-pitch-speed/state.ts";
import { commands as clips } from "./features/clips/state.ts";
import { openFromCloudCommand, saveToCloudCommand } from "./features/cloud/state.ts";
import { compressorCommand } from "./features/compressor/state.ts";
import { contrastCommands } from "./features/contrast/state.ts";
import { crossfadeClipsCommand, crossfadeTracksCommand } from "./features/crossfades/state.ts";
import { commands as cursor } from "./features/cursor/state.ts";
import { removeCommand, restoreCommand } from "./features/cut-lines/state.ts";
import { delayCommand } from "./features/delay/state.ts";
import { distortionCommand } from "./features/distortion/state.ts";
import { commands as draw } from "./features/draw/state.ts";
import { dtmfCommand } from "./features/dtmf/state.ts";
import { echoCommand } from "./features/echo/state.ts";
import { copy, copyRegions, editCommands, replaceSpan } from "./features/edit/state.ts";
import { typeLabelCommand } from "./features/edit-behaviours/state.ts";
import { commands as effects } from "./features/effects/state.ts";
import { commands as envelope } from "./features/envelope/state.ts";
import { mixDown } from "./features/export/logic/mix-down.ts";
import { exportFile, exportPart, settingsFrom } from "./features/export/state.ts";
import { formatEncoder } from "./features/export-formats/state.ts";
import { commands as extraMenus } from "./features/extra-menu/state.ts";
import { commands as fades } from "./features/fades/state.ts";
import { filterCurveCommand } from "./features/filter-curve/state.ts";
import { findClippingCommand } from "./features/find-clipping/state.ts";
import { graphicEqCommand } from "./features/graphic-eq/state.ts";
import { helpCommands } from "./features/help/state.ts";
import { commands as history } from "./features/history/state.ts";
import { decodeAudioFile } from "./features/import-formats/state.ts";
import { invertCommand } from "./features/invert/state.ts";
import { commands as labelEditor } from "./features/label-editor/state.ts";
import { commands as labelFiles } from "./features/label-files/state.ts";
import { labelSoundsCommand } from "./features/label-sounds/state.ts";
import { labeledAudioCommands } from "./features/labeled-audio/state.ts";
import { commands as labels } from "./features/labels/state.ts";
import { commands as legacyDynamics } from "./features/legacy-dynamics/state.ts";
import { limiterCommand } from "./features/limiter/state.ts";
import { commands as looping } from "./features/looping/state.ts";
import { loudnessCommand } from "./features/loudness/state.ts";
import { macroCommands } from "./features/macros/state.ts";
import { measureRmsCommand } from "./features/measure-rms/state.ts";
import { commands as metadata, withTags } from "./features/metadata/state.ts";
import { resetClipCommand } from "./features/meters/state.ts";
import { commands as mixing } from "./features/mixing/state.ts";
import { commands as modulation } from "./features/modulation/state.ts";
// The Multi-Tool adds what its presses do.
import "./features/multi-tool/state.ts";
import { exportMultiple } from "./features/multiple-export/state.ts";
import { noiseCommand } from "./features/noise/state.ts";
import { noiseGateCommand } from "./features/noise-gate/state.ts";
import { commands as noiseReduction } from "./features/noise-reduction/state.ts";
import { normalizeCommand } from "./features/normalize/state.ts";
import { notchCommand } from "./features/notch/state.ts";
import { commands as noteTracks } from "./features/note-tracks/state.ts";
import { commands as passFilters } from "./features/pass-filters/state.ts";
import { paulstretchCommand } from "./features/paulstretch/state.ts";
import { commands as playAround } from "./features/play-around/state.ts";
import { playAtSpeedCommands } from "./features/play-at-speed/state.ts";
import { commands as playView } from "./features/play-view/state.ts";
import { playAt, commands as playback, playTracks } from "./features/playback/state.ts";
// Plot Spectrum adds the save format spectrum.
import "./features/plot-spectrum/state.ts";
import { pluckCommand } from "./features/pluck/state.ts";
import { commands as preferences } from "./features/preferences/state.ts";
import { openFiles, commands as projectFile } from "./features/project/state.ts";
import { commands as rawImport } from "./features/raw-import/state.ts";
import { commands as realtime } from "./features/realtime-effects/state.ts";
import { commands as recovery } from "./features/recovery/state.ts";
import { regularLabelsCommand } from "./features/regular-labels/state.ts";
import { removeSpecialCommands } from "./features/remove-special/state.ts";
import { repairCommand } from "./features/repair/state.ts";
import { repeatSelectionCommand } from "./features/repeat/state.ts";
import { reverbCommand } from "./features/reverb/state.ts";
import { reverseCommand } from "./features/reverse/state.ts";
import { rhythmTrackCommand } from "./features/rhythm-track/state.ts";
import { rissetDrumCommand } from "./features/risset-drum/state.ts";
import { commands as sampleData } from "./features/sample-data/state.ts";
import { commands as scrub } from "./features/scrub/state.ts";
import { selectShortcuts } from "./features/select-commands/state.ts";
import { commands as selection } from "./features/selection/state.ts";
import { type SendPart, sendToCommand } from "./features/send-to/state.ts";
import { shelfCommand } from "./features/shelf/state.ts";
import { shortcutCommands } from "./features/shortcuts/state.ts";
import { silenceCommand } from "./features/silence/state.ts";
import { slidingStretchCommand } from "./features/sliding-stretch/state.ts";
import { commands as snapping } from "./features/snapping/state.ts";
import { commands as spectralEdit } from "./features/spectral-edit/state.ts";
import { commands as spectralSelection } from "./features/spectral-selection/state.ts";
import { commands as spectrogram } from "./features/spectrogram/state.ts";
import { studioFadeOutCommand } from "./features/studio-fade-out/state.ts";
import { commands as syncLocking } from "./features/sync-lock/state.ts";
import { commands as timeTrack } from "./features/time-track/state.ts";
import { toneCommand } from "./features/tone/state.ts";
import { commands as toolbars } from "./features/toolbars/state.ts";
import { commands as focusing, trackMenuCommand } from "./features/track-focus/state.ts";
import { trackFormatCommands } from "./features/track-format/state.ts";
import { trackMenuCommands, commands as tracks } from "./features/tracks/state.ts";
import { truncateSilenceCommand } from "./features/truncate-silence/state.ts";
import { vocoderCommand } from "./features/vocoder/state.ts";
import { commands as waveform } from "./features/waveform/state.ts";
import { commands as waveformViews } from "./features/waveform-views/state.ts";
import { importFiles, commands as workspace } from "./features/workspace/state.ts";
import { commands as zoom } from "./features/zoom/state.ts";
import type { Args, Command } from "./model/command.ts";
import { connectPlayer } from "./model/effect.ts";
import { connectSplicer } from "./model/generator.ts";
import { reporting, setProject } from "./model/project.ts";
import {
	connectDecoder,
	connectOpener,
	connectRunner,
	saveFormat,
	sessionState,
	startFeatures,
} from "./model/session-parts.ts";
import { resetGrid } from "./model/snap.ts";

/** The commands of the effects, generators and analyzers, most of which have one each. */
const SINGLE_COMMANDS = [
	[invertCommand, reverseCommand, normalizeCommand, echoCommand, studioFadeOutCommand],
	[repairCommand, clipFixCommand, notchCommand, shelfCommand, bassTrebleCommand, ...noiseReduction],
	[compressorCommand, limiterCommand, measureRmsCommand, truncateSilenceCommand],
	[repeatSelectionCommand, changeSpeedCommand, changeTempoCommand, changePitchCommand],
	[paulstretchCommand, autoDuckCommand, vocoderCommand, crossfadeClipsCommand],
	[toneCommand, noiseCommand, silenceCommand, chirpCommand, dtmfCommand, ...sampleData],
	[pluckCommand, rhythmTrackCommand, rissetDrumCommand, delayCommand, adjustableFadeCommand],
	[classicFiltersCommand, distortionCommand, ...legacyDynamics, clickRemovalCommand],
	[noiseGateCommand, loudnessCommand, slidingStretchCommand, reverbCommand],
	[crossfadeTracksCommand, ...modulation, graphicEqCommand, filterCurveCommand],
	[findClippingCommand, beatFinderCommand, labelSoundsCommand, regularLabelsCommand],
	[...contrastCommands, resetClipCommand, saveToCloudCommand, openFromCloudCommand, ...toolbars],
	[...labeledAudioCommands(copyRegions), ...preferences, ...recovery, typeLabelCommand],
].flat();
/** Every command the session runs, by feature. */
const ALL: Command[] = [
	[...workspace, ...waveform, ...selection, ...playback, ...playAtSpeedCommands(playAt)],
	[...looping, ...editCommands, ...removeSpecialCommands(copy), ...clips, ...clipMove],
	[restoreCommand, removeCommand, ...waveformViews, ...envelope, ...draw, ...scrub, ...realtime],
	[...helpCommands(() => ALL), ...shortcutCommands(() => ALL)],
	[...playAround, ...cursor, ...history, ...zoom, ...projectFile, ...tracks, ...align, ...labels],
	[...labelFiles, ...labelEditor, ...syncLocking, ...snapping, ...beats, ...playView, ...timeTrack],
	[...selectShortcuts, ...mixing, ...focusing, ...noteTracks, ...metadata, ...extraMenus],
	[...rawImport, ...clipPitchSpeed, sendToCommand({ mix: (range) => save({ range }), part })],
	[trackMenuCommand(trackMenuCommands), ...macroCommands(() => ALL, save)],
	[...spectrogram, ...spectralSelection, ...spectralEdit],
	[...trackFormatCommands(mixDown), ...effects, ...fades, ...passFilters, ...SINGLE_COMMANDS],
].flat();
const COMMANDS = new Map(ALL.flatMap((command) => (command.id ? [[command.id, command]] : [])));

/** Saves in a format a feature adds, such as project or labels, or exports audio in the chosen format with the project's tags, or a ZIP of one file per label or track. */
function save(options: Args): HeadlessFile | Promise<HeadlessFile> {
	const { format = "wav" } = options;
	const saveAs = saveFormat(String(format));
	if (saveAs !== undefined) return saveAs(options);
	const settings = settingsFrom(options);
	const encoder = formatEncoder(settings);
	if (encoder === undefined && format !== "wav")
		throw new Error(`Saving as ${String(format)} is not available.`);
	if (options.split !== undefined)
		return exportMultiple(options, (part) => exportPart(settings, part, encoder).then(withTags));
	return exportFile(settings, encoder).then(withTags);
}

/** One part of a send, such as a track alone, written as Export Audio writes a WAV file by default. */
function part(sent: SendPart): Promise<HeadlessFile> {
	return exportPart({ ...settingsFrom({}), channels: sent.channels }, sent).then(withTags);
}

/** The ids of the commands whose controls are disabled now. */
const disabledIds = () =>
	ALL.flatMap(({ id, enabled }) => (id && enabled?.() === false ? [id] : []));
/** Runs the command `id` with `args`; one whose control is disabled changes nothing. */
function runById(id: string, args: Args): unknown {
	const command = COMMANDS.get(id);
	if (command === undefined) throw new Error(`${id} is not a command of this build.`);
	return command.enabled?.() === false ? undefined : command.run(args);
}

/** The audio editor without its interface. The project is the tool's one model, so a new session starts an empty one. */
export function createSession(): HeadlessSession<AudioState> {
	startFeatures();
	connectOpener((files) => openFiles(files, importFiles));
	connectDecoder(decodeAudioFile);
	connectRunner(runById);
	resetGrid();
	connectPlayer(playTracks);
	connectSplicer(replaceSpan);
	// The track area's size in pixels until the interface measures it.
	setProject("view", { start: 0, end: 1, width: 1000, height: 600 });
	return {
		open: (files) => reporting(() => openFiles(files, importFiles)),
		run: (id, args = {}) => reporting(() => runById(id, args)),
		state: () => sessionState(disabledIds()),
		save: (options = {}) => reporting(() => save(options)),
		commands: () => ["open", "save", ...COMMANDS.keys()],
	};
}
