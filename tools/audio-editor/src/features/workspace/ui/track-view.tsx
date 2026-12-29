import { ChevronsDownUp, ChevronsUpDown, Lock, X } from "lucide-solid";
import { createEffect, For, Index, type JSX, Show } from "solid-js";
import { followDrag, isFinger } from "../../../model/pointer-drag.ts";
import { type Clip, isAudio, project, type Track } from "../../../model/project.ts";
import { selectedShares } from "../../../model/spectrogram.ts";
import { syncLockedTracks } from "../../../model/sync-lock.ts";
import { chosenTool } from "../../../model/tool.ts";
import { transport } from "../../../model/transport.ts";
import { fullScale } from "../../../model/vertical-scale.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t, translate } from "../../../text.ts";
import { isSecondTap } from "../logic/is-second-tap.ts";
import { MultiViewDivider } from "./multi-view-divider.tsx";
import { WaveformView } from "./waveform-view.tsx";
import "./track-view.css";

/** What pressing or wheeling over a track's parts does, and what its menus and marks show. */
export interface TrackHandlers {
	onContentPointerDown?: (event: PointerEvent, track: Track) => void;
	onContentDoubleClick?: (event: MouseEvent, track: Track) => void;
	/** A right-click on an audio track's waveform or spectrogram, below the clip title bars. */
	onContentContextMenu?: (event: MouseEvent, track: Track) => void;
	onContentWheel?: (event: WheelEvent) => void;
	onEdgePointerDown?: (event: PointerEvent, track: Track) => void;
	onScalePointerDown?: (event: PointerEvent, track: Track) => void;
	onScaleContextMenu?: (event: MouseEvent, track: Track) => void;
	onNameClick?: (event: MouseEvent, track: Track) => void;
	onNamePointerDown?: (event: PointerEvent, track: Track) => void;
	onDeleteClick?: (track: Track) => void;
	onCollapseClick?: (track: Track) => void;
	onTrackFocus?: (track: Track) => void;
	trackMenu?: (track: Track) => JSX.Element;
	trackMixer?: (track: Track) => JSX.Element;
	clipTitle?: (track: Track, clip: Clip) => JSX.Element;
	trackMarks?: (track: Track) => JSX.Element;
	/** What fills the vertical scale of a track that holds no audio. */
	trackScale?: (track: Track) => JSX.Element;
	/** A clip's spectrogram picture, and an audio track's spectrogram scale, which show in Spectrogram view and Multi-view, and what pressing its spectrogram does. */
	clipSpectrogram?: (track: Track, clip: Clip) => JSX.Element;
	spectrogramScale?: (track: Track) => JSX.Element;
	onSpectrogramPointerDown?: (event: PointerEvent, track: Track) => void;
}

/** A track's control panel: name (locked while sync-locked), Track menu, Delete track and Collapse in a row, and an audio track's mixer below them. */
function ControlPanel(props: TrackHandlers & { track: Track }) {
	return (
		<div class="track-view__panel">
			<button
				type="button"
				class="quiet track-view__name"
				aria-pressed={props.track.selected}
				onClick={(event) => props.onNameClick?.(event, props.track)}
				onPointerDown={(event) => props.onNamePointerDown?.(event, props.track)}
			>
				<span class="track-view__name-text">{props.track.name}</span>
				<Show when={!props.track.selected && syncLockedTracks().includes(props.track)}>
					<Lock class="track-view__sync-lock" size={12} aria-hidden="true" />
				</Show>
			</button>
			{props.trackMenu?.(props.track)}
			<IconButton
				small
				label={t("Delete track")}
				icon={X}
				disabled={transport.state === "Playing"}
				onClick={() => props.onDeleteClick?.(props.track)}
			/>
			<IconButton
				small
				label={props.track.collapsed ? t("Expand") : t("Collapse")}
				icon={props.track.collapsed ? ChevronsUpDown : ChevronsDownUp}
				onClick={() => props.onCollapseClick?.(props.track)}
			/>
			{isAudio(props.track) && props.trackMixer?.(props.track)}
		</div>
	);
}

const span = () => project.view.end - project.view.start || 1;
/** Where a time lies across the track content, and how wide a span is there, as CSS percentages. */
const share = (time: number) => `${((time - project.view.start) / span()) * 100}%`;
const width = (from: number, to: number) => `${((to - from) / span()) * 100}%`;

/** A clip: its title bar along its top and its waveform, named after it and its span. */
function ClipView(props: TrackHandlers & { track: Track; clip: Clip }) {
	return (
		<fieldset
			class="track-view__clip"
			aria-label={t("{name}, {start} to {end} s", {
				name: props.clip.name,
				start: props.clip.start.toFixed(3),
				end: props.clip.end.toFixed(3),
			})}
			style={{ left: share(props.clip.start), width: width(props.clip.start, props.clip.end) }}
		>
			<div class="track-view__title">
				{props.clipTitle?.(props.track, props.clip) ?? props.clip.name}
			</div>
			<Show when={props.track.view !== "spectrogram"}>
				<WaveformView track={props.track} clip={props.clip} />
			</Show>
			<Show when={props.track.view}>{props.clipSpectrogram?.(props.track, props.clip)}</Show>
		</fieldset>
	);
}

/** An audio track's vertical scale, named after its top, centre and bottom values. */
function ScaleView(props: TrackHandlers & { track: Track }) {
	const scale = () => props.track.scale ?? fullScale();
	const text = (value: number) =>
		scale().type === "linear-amp"
			? value.toFixed(1)
			: t("{value} dB", { value: Math.round(value) });
	const marks = () => {
		const { type, bottom, top } = scale();
		return type === "linear-amp" ? [top, (top + bottom) / 2, bottom] : [top, bottom, top];
	};
	return (
		<section
			class="track-view__scale"
			aria-label={t("Vertical scale, {bottom} to {top}", {
				bottom: text(scale().bottom),
				top: text(scale().top),
			})}
			onPointerDown={(event) => props.onScalePointerDown?.(event, props.track)}
			onContextMenu={(event) => props.onScaleContextMenu?.(event, props.track)}
		>
			<For each={marks()}>{(mark) => <span>{text(mark)}</span>}</For>
		</section>
	);
}

/** The regions over a track's content below the clip title bars: each one's name and its top and height as shares, the waveform above the spectrogram in Multi-view. */
function regionsOf(track: Track): [string | undefined, number, number][] {
	if (!isAudio(track)) return [[undefined, 0, 1]];
	const split = track.split ?? 0.5;
	if (track.view === "multi")
		return [
			["Waveform", 0, split],
			["Spectrogram", split, 1 - split],
		];
	return [[track.view === "spectrogram" ? "Spectrogram" : "Waveform", 0, 1]];
}
/** Where the selected frequencies lie down a spectrogram region, as CSS: their top, height and centre line. */
function bandStyle(track: Track) {
	const [low = 0, high = 1, centre = 0] = selectedShares(track) ?? [];
	const down = (share: number) => `${(1 - share) * 100}%`;
	return {
		top: down(high),
		height: `${(high - low) * 100}%`,
		"--centre": `${((high - centre) / (high - low || 1)) * 100}%`,
	};
}
/** A region over a track's content, where the pointer selects time: the selection on a selected track, in a spectrogram within the selected frequencies, and the play head while playing. */
function Region(
	props: TrackHandlers & { track: Track; region: ReturnType<typeof regionsOf>[number] },
) {
	let lastTap: PointerEvent | undefined;
	const cursor = () => project.selection.start === project.selection.end;
	const spectral = () => props.region[0] === "Spectrogram";
	const band = () => spectral() && selectedShares(props.track) !== undefined;
	/** Counts a tap on `region`: the second of two is a double-click, which not every phone's browser sends. */
	const tap = (region: Element, down: PointerEvent) => {
		const isDouble = isSecondTap(lastTap, down);
		lastTap = isDouble ? undefined : down;
		const { clientX, clientY } = down;
		if (isDouble)
			region.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX, clientY }));
	};
	const press = (event: PointerEvent & { currentTarget: Element }) => {
		const region = event.currentTarget;
		const start = spectral() ? props.onSpectrogramPointerDown : props.onContentPointerDown;
		start?.(event, props.track);
		// After `start`, so that a double-click finds what its taps did done.
		if (isFinger(event))
			followDrag(event, { drop: (up) => up === event && tap(region, event), sideways: true });
	};
	return (
		<section
			class="track-view__waveform"
			classList={{ "track-view__waveform--drawn": chosenTool() !== "select" }}
			aria-label={props.region[0] && translate(props.region[0])}
			style={{ top: below(props.region[1]), height: part(props.region[2]) }}
			onPointerDown={press}
			onDblClick={(event) => props.onContentDoubleClick?.(event, props.track)}
			onContextMenu={(event) =>
				isAudio(props.track) && props.onContentContextMenu?.(event, props.track)
			}
		>
			<Show when={props.track.selected}>
				<div
					class="track-view__selection"
					classList={{
						"track-view__selection--cursor": cursor(),
						"track-view__selection--band": band(),
					}}
					style={{
						left: share(project.selection.start),
						width: width(project.selection.start, project.selection.end),
						...(band() ? bandStyle(props.track) : {}),
					}}
				/>
			</Show>
			<Show when={transport.state !== "Stopped"}>
				<div class="track-view__play-head" style={{ left: share(transport.position) }} />
			</Show>
		</section>
	);
}
/** A share of the height below the clip title bars, and where that share lies down the track's content, as CSS. */
const part = (share: number) => `calc((100% - var(--clip-title-height)) * ${share})`;
const below = (share: number) => `calc(var(--clip-title-height) + ${part(share)})`;

/** Moves the keyboard focus into `group` while its track has the focus, unless it is already there. */
const holdFocus = (group: HTMLElement, track: Track) =>
	createEffect(
		() => project.focus === track.id && !group.matches(":focus-within") && group.focus(),
	);

/** One track: its control panel, vertical scale, clips on the timeline and the selection on them. Its group holds the keyboard focus while the track has it. */
export function TrackView(props: TrackHandlers & { track: Track }) {
	return (
		<fieldset
			ref={(group) => holdFocus(group, props.track)}
			tabindex="-1"
			onFocusIn={() => props.onTrackFocus?.(props.track)}
			class="track-view"
			classList={{
				"track-view--collapsed": props.track.collapsed,
				"track-view--audio": isAudio(props.track),
			}}
			style={{
				"block-size": props.track.collapsed ? undefined : `${props.track.height}px`,
				"--split": props.track.view === "multi" ? String(props.track.split ?? 0.5) : undefined,
			}}
			aria-label={props.track.name}
			data-track-id={props.track.id}
		>
			<ControlPanel {...props} />
			<Show
				when={isAudio(props.track)}
				fallback={<div class="track-view__scale">{props.trackScale?.(props.track)}</div>}
			>
				<div
					class="track-view__scales"
					classList={{ "track-view__scales--parts": !!props.track.view }}
				>
					<Show when={props.track.view !== "spectrogram"}>
						<ScaleView {...props} />
					</Show>
					<Show when={props.track.view}>{props.spectrogramScale?.(props.track)}</Show>
				</div>
			</Show>
			<div class="track-view__content" onWheel={(event) => props.onContentWheel?.(event)}>
				<For each={props.track.clips}>{(clip) => <ClipView {...props} clip={clip} />}</For>
				<Index each={regionsOf(props.track)}>
					{(region) => <Region {...props} region={region()} />}
				</Index>
				<Show when={props.track.view === "multi"}>
					<MultiViewDivider track={props.track} />
				</Show>
				{props.trackMarks?.(props.track)}
			</div>
			<div
				class="track-view__edge"
				aria-hidden="true"
				onPointerDown={(event) => props.onEdgePointerDown?.(event, props.track)}
			/>
		</fieldset>
	);
}
