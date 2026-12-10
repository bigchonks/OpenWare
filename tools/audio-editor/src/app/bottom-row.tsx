import { TimeSignatureToolbar } from "../features/beats/index.ts";
import { PlayAtSpeedToolbar } from "../features/play-at-speed/index.ts";
import { playAt, TimeToolbar } from "../features/playback/index.ts";
import { SelectionToolbar } from "../features/selection/index.ts";
import { SnappingToolbar } from "../features/snapping/index.ts";
import { SpectralSelectionToolbar } from "../features/spectral-selection/index.ts";
import { type NamedToolbar, ToolbarRow } from "./toolbar-row.tsx";

const BOTTOM_TOOLBARS: NamedToolbar[] = [
	["Time Signature", () => <TimeSignatureToolbar />],
	["Snapping", () => <SnappingToolbar />],
	["Time", () => <TimeToolbar />],
	["Selection", () => <SelectionToolbar />],
	["Spectral Selection", () => <SpectralSelectionToolbar />],
	["Play-at-Speed", () => <PlayAtSpeedToolbar play={playAt} />],
];

/** The frame's bottom row: the Time Signature, Snapping, Time, Selection, Spectral Selection and Play-at-Speed toolbars, each while View > Toolbars shows it. */
export function BottomRow() {
	return <ToolbarRow class="frame__bottom-row" toolbars={BOTTOM_TOOLBARS} />;
}
