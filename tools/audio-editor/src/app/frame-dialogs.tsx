import type { Openware } from "@openware/tool-sdk";
import { type JSX, Show } from "solid-js";
import mp3Wasm from "wasm-media-encoders/wasm/mp3?url";
import oggWasm from "wasm-media-encoders/wasm/ogg?url";
import { PitchSpeedDialog } from "../features/clip-pitch-speed/index.ts";
import { connectCloud } from "../features/cloud/index.ts";
import { ContrastDialog } from "../features/contrast/index.ts";
import { EffectDialogs } from "../features/effects/index.ts";
import { ExportDialog, type FormatForm } from "../features/export/index.ts";
import { FormatOptions, serveEncodersFrom } from "../features/export-formats/index.ts";
import { PlaybackVolumeDialog } from "../features/extra-menu/index.ts";
import { FilterCurvePanel } from "../features/filter-curve/index.ts";
import { GraphicEqBands } from "../features/graphic-eq/index.ts";
import { HelpDialogs } from "../features/help/index.ts";
import { HistoryDialog } from "../features/history/index.ts";
import { LabelEditorDialog } from "../features/label-editor/index.ts";
import {
	ExportLabelsDialog,
	exportLabelsItem,
	importLabelsItem,
} from "../features/label-files/index.ts";
import { MacroManager } from "../features/macros/index.ts";
import { MetadataDialog, metadataItem } from "../features/metadata/index.ts";
import { MixerDialog } from "../features/mixer/index.ts";
import { FrequencyAnalysisDialog } from "../features/plot-spectrum/index.ts";
import { PreferencesDialog } from "../features/preferences/index.ts";
import { ProjectDialogs } from "../features/project/index.ts";
import { ImportRawDialog } from "../features/raw-import/index.ts";
import { RealtimePanel } from "../features/realtime-effects/index.ts";
import { RecoverDialog } from "../features/recovery/index.ts";
import { TimeField } from "../features/selection/index.ts";
import { ShortcutsPage } from "../features/shortcuts/index.ts";
import { SpectrogramSettingsDialog } from "../features/spectrogram/index.ts";
import { TrackFormatDialogs } from "../features/track-format/index.ts";
import { TrackNameDialog } from "../features/tracks/index.ts";
import type { Args, Command, Submenu } from "../model/command.ts";
import { openedMenu, setOpenedMenu } from "../model/context-menu.ts";
import type { Track } from "../model/project.ts";
import { keepInScratch } from "../model/session-parts.ts";
import { ContextMenu } from "./context-menu.tsx";
import { MenuBarMenu } from "./menu-bar-menu.tsx";
import { ProgressDialog } from "./progress-dialog.tsx";

const menuButton = (name: string, commands: () => (Command | Submenu)[]) => (
	<MenuBarMenu name={name} commands={commands()} />
);

const timeBox = (
	label: string,
	name: string,
	seconds: () => number,
	onCommit: (seconds: number) => void,
) => <TimeField label={label} name={name} seconds={seconds()} onCommit={onCommit} />;
const durationField = (seconds: () => number, onCommit: (seconds: number) => void) =>
	timeBox("Duration", "Duration", seconds, onCommit);

const formatControls = (form: FormatForm) => (
	<FormatOptions settings={form.settings} change={form.change} />
);

const panels = {
	"effect.filter-curve": (values: () => Args, onChange: (typed: Args) => void) => (
		<FilterCurvePanel values={values} onChange={onChange} />
	),
	"effect.graphic-eq": (values: () => Args, onChange: (typed: Args) => void) => (
		<GraphicEqBands values={values} onChange={onChange} />
	),
};

/** Dialogs commands open over the frame, the Mixer with `strip` per track, and the open context menu; links cloud and recovery to Openware, and the encoders to the files the build serves them from. */
export function FrameDialogs(props: { openware: Openware; strip: (track: Track) => JSX.Element }) {
	connectCloud(props.openware);
	serveEncodersFrom({ mp3: mp3Wasm, ogg: oggWasm });
	void keepInScratch(props.openware);
	return (
		<>
			<HistoryDialog />
			<MixerDialog strip={props.strip} />
			<EffectDialogs menu={menuButton} duration={durationField} panels={panels} />
			<TrackNameDialog />
			<PitchSpeedDialog />
			<TrackFormatDialogs />
			<SpectrogramSettingsDialog />
			<ExportDialog
				openware={props.openware}
				formats={formatControls}
				onEditMetadata={() => metadataItem.run({})}
			/>
			<MetadataDialog openware={props.openware} />
			<PlaybackVolumeDialog />
			<ExportLabelsDialog openware={props.openware} />
			<ProjectDialogs openware={props.openware} />
			<LabelEditorDialog importItem={importLabelsItem} exportItem={exportLabelsItem} />
			<ContrastDialog openware={props.openware} timeBox={timeBox} />
			<FrequencyAnalysisDialog openware={props.openware} />
			<MacroManager openware={props.openware} />
			<ImportRawDialog />
			<PreferencesDialog
				pages={[["Shortcuts", () => <ShortcutsPage openware={props.openware} />]]}
			/>
			<HelpDialogs />
			<RealtimePanel menu={menuButton} />
			<RecoverDialog />
			<ProgressDialog />
			<Show when={openedMenu()}>
				{(menu) => (
					<ContextMenu at={menu()} commands={menu().commands} onClose={() => setOpenedMenu()} />
				)}
			</Show>
		</>
	);
}
