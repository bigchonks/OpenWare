import type { Openware } from "@openware/tool-sdk";
import { Show } from "solid-js";
import { alignMenus } from "../features/align/index.ts";
import { timelineMenu } from "../features/beats/index.ts";
import { ClipGrip, timeShiftCommands } from "../features/clip-move/index.ts";
import {
	ClipChangeButtons,
	pitchSpeedItem,
	pitchSpeedMenu,
} from "../features/clip-pitch-speed/index.ts";
import {
	audioMenuAt,
	ClipTitle,
	clipCommands,
	clipMenuCommands,
	selectClipAt,
} from "../features/clips/index.ts";
import { cloudMenu } from "../features/cloud/index.ts";
import { cursorCommands, cursorKeyCommands } from "../features/cursor/index.ts";
import { CutLineMarks } from "../features/cut-lines/index.ts";
import { copyRegions, copySelection, deleteOnKey, editCommands } from "../features/edit/index.ts";
import { typeOnKey } from "../features/edit-behaviours/index.ts";
import { effectCommands } from "../features/effects/index.ts";
import { pressWithTool, ToolsToolbar, toolCommands } from "../features/envelope/index.ts";
import { exportAsCommands, exportCommands, mixDown } from "../features/export/index.ts";
import {
	extraMenusItem,
	extraMenusShown,
	fullScreenItem,
	volumeCommands,
} from "../features/extra-menu/index.ts";
import { helpMenu } from "../features/help/index.ts";
import { historyCommands, historyViewCommands, redoShortcut } from "../features/history/index.ts";
import { labelEditorItem } from "../features/label-editor/index.ts";
import { exportLabelsItem, importLabelsItem } from "../features/label-files/index.ts";
import { labeledAudioCommands } from "../features/labeled-audio/index.ts";
import {
	addLabelTrackCommand,
	LabelTrackView,
	labelCommands,
	labelMenu,
	labelMoves,
} from "../features/labels/index.ts";
import { LoopingButton, loopMenu, startLoopDrag } from "../features/looping/index.ts";
import { metadataItem } from "../features/metadata/index.ts";
import { PlaybackMeter } from "../features/meters/index.ts";
import { mixerCommands } from "../features/mixer/index.ts";
import {
	focusedMixCommands,
	mixCommands,
	mixMenus,
	muteCommand,
	soloCommand,
	TrackMixer,
} from "../features/mixing/index.ts";
import {
	exportMidiItem,
	importMidiItem,
	NoteKeys,
	NoteTrackView,
} from "../features/note-tracks/index.ts";
import {
	cutPreviewCommand,
	playAroundCommands,
	seekCommands,
} from "../features/play-around/index.ts";
import { playAtSpeedItems } from "../features/play-at-speed/index.ts";
import { skipToMenu, transportOptionsMenu } from "../features/play-view/index.ts";
import {
	playAt,
	playingCommands,
	skipCommands,
	TransportToolbar,
} from "../features/playback/index.ts";
import { preferencesItem } from "../features/preferences/index.ts";
import { openAfterAsking, projectCommands } from "../features/project/index.ts";
import { importRawItem } from "../features/raw-import/index.ts";
import { addRealtimeCommand, effectsCommand } from "../features/realtime-effects/index.ts";
import { removeSpecialCommands } from "../features/remove-special/index.ts";
import { ScrubRuler, scrubbingMenu, scrubKeys } from "../features/scrub/index.ts";
import { selectMenuCommands, selectShortcuts } from "../features/select-commands/index.ts";
import {
	clickTrackName,
	SelectSeveralButton,
	selectCommands,
	startSelecting,
} from "../features/selection/index.ts";
import { connectSending, sendSelectedItems, sendToMenu } from "../features/send-to/index.ts";
import { snapModeItems } from "../features/snapping/index.ts";
import { spectralMenu, spectralPress } from "../features/spectral-selection/index.ts";
import { SpectrogramPicture, SpectrogramScale } from "../features/spectrogram/index.ts";
import { syncLockCommand } from "../features/sync-lock/index.ts";
import { addTimeTrackCommand, TimeTrackView } from "../features/time-track/index.ts";
import { toolbarsMenu } from "../features/toolbars/index.ts";
import {
	focusCommand,
	focusItems,
	focusOnKey,
	trackMenuCommand,
} from "../features/track-focus/index.ts";
import { tracksMenuItems } from "../features/track-format/index.ts";
import {
	addTrackCommands,
	deleteTrack,
	focusedTrackCommands,
	removeTracksCommand,
	startDraggingTrack,
	trackMenuCommands,
} from "../features/tracks/index.ts";
import { pressScale, scaleMenu, showCommands } from "../features/waveform-views/index.ts";
import {
	importCommands,
	importOffered,
	StatusBar,
	Timeline,
	TrackArea,
} from "../features/workspace/index.ts";
import {
	followFingers,
	startResizing,
	toggleCollapsed,
	trackSizeCommands,
	wheelTimeline,
	zoomCommands,
} from "../features/zoom/index.ts";
import { type Command, runOnTrack, type Submenu } from "../model/command.ts";
import { openContextMenu } from "../model/context-menu.ts";
import { connectFiles } from "../model/files.ts";
import type { Clip, Track } from "../model/project.ts";
import { t } from "../text.ts";
import { BottomRow } from "./bottom-row.tsx";
import { EditToolbar } from "./edit-toolbar.tsx";
import { EffectMenus } from "./effect-menus.tsx";
import { FrameDialogs } from "./frame-dialogs.tsx";
import { MenuBarMenu } from "./menu-bar-menu.tsx";
import { ShortcutKeys } from "./shortcut-keys.tsx";
import { type NamedToolbar, ToolbarRow } from "./toolbar-row.tsx";
import { TrackMenu } from "./track-menu.tsx";
import "./frame.css";

/** The File menu's Import and Export items, which save exported files to `openware`. */
const fileMenu = (openware: Openware) => [
	{ name: "Import", items: [...importCommands, importLabelsItem, importMidiItem, importRawItem] },
	...exportCommands,
	sendToMenu,
	{ name: "Export Other", items: [exportLabelsItem, exportMidiItem(openware)] },
];
const viewMenu = [
	toolbarsMenu,
	{ name: "Zoom", items: zoomCommands },
	timelineMenu,
	skipToMenu,
	{ name: "Track Size", items: trackSizeCommands },
	...historyViewCommands,
	...mixerCommands,
	...showCommands,
	extraMenusItem,
];
const selectMenu = [...selectCommands, ...selectMenuCommands, spectralMenu];
const removeSpecial = removeSpecialCommands(copySelection);
const labeledAudioMenu = { name: "Labeled Audio", items: labeledAudioCommands(copyRegions) };
/** Edit > Audio Clips: the clip commands, then Pitch and Speed and its commands. */
const clipsMenu = { name: "Audio Clips", items: [...clipCommands, ...pitchSpeedMenu] };
const editMenu = [
	...historyCommands,
	...editCommands,
	{ name: "Remove Special", items: removeSpecial },
	clipsMenu,
	{ name: "Labels", items: [labelEditorItem, ...labelMenu] },
	labeledAudioMenu,
	metadataItem,
	preferencesItem,
];
const addNew = [...addTrackCommands, addLabelTrackCommand, addTimeTrackCommand];
const transportMenu = [
	{ name: "Playing", items: playingCommands },
	scrubbingMenu,
	{ name: "Cursor to", items: [...cursorCommands, ...skipCommands.slice(0, 2)] },
	{ name: "Looping", items: loopMenu },
	transportOptionsMenu,
];
const tracksMenu = [
	{ name: "Add New", items: addNew },
	removeTracksCommand,
	...tracksMenuItems(mixDown),
	...mixMenus,
	...alignMenus,
	syncLockCommand,
];
/** The Extra menu of keyboard and power-user commands, which View > Extra Menus shows before Help. */
const extraMenu = [
	{ name: "Transport", items: [...playingCommands, cutPreviewCommand, ...scrubKeys] },
	{ name: "Tools", items: toolCommands },
	{ name: "Mixer", items: volumeCommands },
	{ name: "Edit", items: timeShiftCommands },
	{ name: "Play-at-Speed", items: playAtSpeedItems(playAt) },
	{ name: "Seek", items: seekCommands },
	{ name: "Selection", items: [...snapModeItems, ...skipCommands.slice(2), ...labelMoves] },
	{ name: "Focus", items: focusItems },
	{ name: "Cursor", items: cursorKeyCommands },
	{
		name: "Track",
		items: [
			...focusedMixCommands,
			muteCommand,
			soloCommand,
			trackMenuCommand(trackMenuCommands),
			...focusedTrackCommands,
		],
	},
	{ name: "Export", items: exportAsCommands },
	fullScreenItem,
];
/** The menu of the empty area below the tracks. */
const areaMenu = [
	...addNew.map((command) => ({ ...command, name: `Add ${command.name}` })),
	...exportCommands,
	...selectCommands.slice(0, 1).map((command) => ({ ...command, name: "Select All" })),
];
const shortcuts = [
	...playAroundCommands,
	...importCommands,
	...exportCommands,
	...historyCommands,
	redoShortcut,
	...editCommands,
	...removeSpecial,
	...clipsMenu.items,
	...labelCommands,
	...labeledAudioMenu.items,
	preferencesItem,
	...selectCommands,
	...selectShortcuts,
	...spectralMenu.items,
	...zoomCommands,
	...trackSizeCommands,
	...playingCommands,
	...scrubKeys,
	...loopMenu,
	...skipCommands,
	...cursorCommands,
	...cursorKeyCommands,
	...mixCommands,
	trackMenuCommand(trackMenuCommands),
	...effectCommands,
	addRealtimeCommand,
	...toolCommands,
	fullScreenItem,
];
/** A clip's title bar, which a drag moves: its name or rename box, its Clip pitch and Clip speed buttons, and its Clip menu. */
const clipTitle = (track: Track, clip: Clip) => (
	<ClipGrip track={track} clip={clip}>
		<ClipTitle track={track} clip={clip}>
			<ClipChangeButtons track={track} clip={clip} />
			<MenuBarMenu
				name="Clip menu"
				commands={[
					...editCommands.slice(0, 3),
					...clipMenuCommands(track, clip),
					pitchSpeedItem(track, clip),
				]}
			/>
		</ClipTitle>
	</ClipGrip>
);
/** What the right-click menu of a track's audio takes from the features: Cut, Copy and Paste, a clip's Pitch and Speed, and the sends. */
const audioMenu = {
	take: editCommands.slice(0, 2),
	paste: editCommands.slice(2, 3),
	clip: (track: Track, clip: Clip) => [pitchSpeedItem(track, clip)],
	last: sendSelectedItems,
};
const trackMarks = (track: Track) =>
	(track.labels && <LabelTrackView track={track} />) ||
	(track.notes && <NoteTrackView track={track} />) ||
	(track.points ? <TimeTrackView track={track} /> : <CutLineMarks track={track} />);
/** Keys pressed in the track area: Delete removes the selected audio, and the arrows and Enter move the track focus. */
const onAreaKeyDown = (event: KeyboardEvent) => {
	for (const onKey of [deleteOnKey, focusOnKey]) onKey(event);
};
/** A track's Mute, Solo, Effects, Gain and Pan, in its control panel and its strip in the Mixer. */
const trackMixer = (track: Track) => <TrackMixer track={track} extra={effectsCommand} />;
const TOP_TOOLBARS: NamedToolbar[] = [
	["Transport", () => <TransportToolbar children={<LoopingButton />} />],
	["Tools", () => <ToolsToolbar children={<SelectSeveralButton />} />],
	["Edit", () => <EditToolbar commands={shortcuts} />],
	["Cut/Copy/Paste", () => <EditToolbar commands={shortcuts} clipboard />],
	["Playback Meter", () => <PlaybackMeter />],
];
/** The id by which the Menu button of a phone opens the menu bar. */
const MENU_BAR = "menus";
/** The menu bar, a row of menus above the toolbars; on a phone the Menu button opens it over the tool. */
function MenuBar(props: { openware: Openware; fileItems: (Command | Submenu)[] }) {
	return (
		<nav id={MENU_BAR} class="menu-bar frame__menu-bar" popover aria-label={t("Menu bar")}>
			<MenuBarMenu name="File" commands={props.fileItems} />
			<MenuBarMenu name="Edit" commands={editMenu} />
			<MenuBarMenu name="Select" commands={selectMenu} />
			<MenuBarMenu name="View" commands={viewMenu} />
			<MenuBarMenu name="Transport" commands={transportMenu} />
			<MenuBarMenu name="Tracks" commands={tracksMenu} />
			<EffectMenus openware={props.openware} />
			<Show when={extraMenusShown()}>
				<MenuBarMenu name="Extra" commands={extraMenu} />
			</Show>
			<MenuBarMenu name="Help" commands={helpMenu} />
		</nav>
	);
}
/** The toolbars at the top, after the Menu button, which only a phone shows. */
function TopRow() {
	return (
		<ToolbarRow class="frame__toolbar-row" toolbars={TOP_TOOLBARS}>
			<button type="button" class="menu-bar__open quiet" popovertarget={MENU_BAR}>
				{t("Menu")}
			</button>
		</ToolbarRow>
	);
}
/** The editor's frame: the menu bar, the toolbars, the Timeline, the track area, the bottom toolbars and the status bar. Its choosers ask `openware` for their files, audio another app hands over is imported at once, and File > Send To hands audio to another app through it. */
export function Frame(props: { openware: Openware }) {
	connectFiles(props.openware.files);
	importOffered(props.openware.files);
	connectSending(props.openware.files);
	const projectMenu = projectCommands(props.openware);
	const fileItems = [...projectMenu, ...cloudMenu(openAfterAsking), ...fileMenu(props.openware)];
	return (
		<main class="frame">
			<MenuBar openware={props.openware} fileItems={fileItems} />
			<TopRow />
			<Timeline onPointerDown={startLoopDrag} />
			<ScrubRuler />
			<TrackArea
				onReady={followFingers}
				onContentPointerDown={pressWithTool(startSelecting)}
				onContentDoubleClick={selectClipAt}
				onContentContextMenu={(event, track) =>
					openContextMenu(event, audioMenuAt(event, track, audioMenu))
				}
				clipTitle={clipTitle}
				onContentWheel={wheelTimeline}
				onEdgePointerDown={startResizing}
				onNameClick={clickTrackName}
				onNamePointerDown={startDraggingTrack}
				trackMenu={(track) => <TrackMenu track={track} />}
				trackMixer={trackMixer}
				trackMarks={trackMarks}
				trackScale={(track) => track.notes && <NoteKeys track={track} />}
				clipSpectrogram={(track, clip) => <SpectrogramPicture track={track} clip={clip} />}
				spectrogramScale={(track) => <SpectrogramScale track={track} />}
				onSpectrogramPointerDown={pressWithTool(spectralPress(startSelecting))}
				onDeleteClick={deleteTrack}
				onCollapseClick={toggleCollapsed}
				onTrackFocus={(track) => runOnTrack(focusCommand, track)}
				onKeyDown={onAreaKeyDown}
				onAreaContextMenu={(event) => openContextMenu(event, areaMenu)}
				onScalePointerDown={pressScale}
				onScaleContextMenu={(event, track) => openContextMenu(event, scaleMenu(track))}
			/>
			<BottomRow />
			<StatusBar />
			<FrameDialogs openware={props.openware} strip={trackMixer} />
			<ShortcutKeys commands={[...projectMenu, ...shortcuts]} onOtherKey={typeOnKey} />
		</main>
	);
}
