import { For } from "solid-js";
import { orbitSlots } from "../../orbit.ts";
import type { ShellTool } from "../../releases.ts";
import { Avatar } from "../account/avatar.tsx";
import { AppTile } from "../app-tile.tsx";
import { AppsIcon, FileIcon, PlusIcon, SettingsIcon, SidebarIcon } from "../icons.tsx";
import { Logo } from "../logo.tsx";

/* Pictures of Openware for the landing page. They show the product and are hidden from screen readers. */

const RINGS = [0, 1];
const MIN_TILES = 8;
const MAX_TILES = 16;

/**
 * The release's apps circling the Openware mark on two tilted rings, in depth: the tiles at the
 * front pass before the mark and look larger and brighter than those behind it.
 */
export function Orbit(props: { tools: readonly ShellTool[] }) {
	const slots = () => orbitSlots(props.tools.length, RINGS.length, MIN_TILES, MAX_TILES);
	return (
		<div class="orbit" aria-hidden="true">
			<span class="orbit__core">
				<Logo size={96} />
			</span>
			<For each={RINGS}>
				{(ring) => (
					<div class="orbit__plane" data-ring={ring}>
						<span class="orbit__path" />
						<For each={slots().filter((slot) => slot.ring === ring)}>
							{(slot) => {
								const tool = props.tools[slot.item];
								return (
									tool && (
										<span class="orbit__slot" style={{ "--turn": String(slot.turn) }}>
											<span class="orbit__face">
												<AppTile name={tool.name} project={tool.project} class="orbit__tile" />
											</span>
										</span>
									)
								);
							}}
						</For>
					</div>
				)}
			</For>
		</div>
	);
}

const AUDIO = { name: "Audio editor", project: "audio-editor" };
const PDF = { name: "PDF toolkit", project: "pdf-toolkit" };

const OPEN_SESSIONS = [
	{ title: "Podcast episode 12", app: AUDIO, current: true },
	{ title: "Contract review", app: PDF },
	{ title: "Field recording", app: AUDIO },
];
const SAVED_SESSIONS = [
	{ title: "Quarterly report", app: PDF },
	{ title: "Voice memo cleanup", app: AUDIO },
];

/** A waveform as vertical strokes: phrases of sound with quiet between, the same for the same seed. */
function wave(seed: number, width: number, height: number): string {
	let state = seed * 7919;
	const random = () => {
		state = (state * 16807) % 2147483647;
		return state / 2147483647;
	};
	const middle = height / 2;
	let level = 0.5;
	let path = "";
	for (let x = 0; x <= width; x += 3) {
		const position = x / width;
		const phrase = Math.abs(Math.sin(position * Math.PI * (4 + seed * 1.7)));
		const envelope = 0.08 + 0.92 * phrase ** 0.7;
		level = level * 0.55 + random() * 0.45;
		const reach = Math.max(0.8, middle * 0.95 * envelope * (0.2 + 0.8 * level));
		path += `M${x} ${(middle - reach).toFixed(1)}V${(middle + reach).toFixed(1)}`;
	}
	return path;
}

const CLIPS = [
	{ track: "Host", clips: [{ name: "host.wav", start: 2, end: 64, seed: 1, tone: "accent" }] },
	{ track: "Guest", clips: [{ name: "guest.wav", start: 18, end: 96, seed: 2, tone: "info" }] },
	{
		track: "Music",
		clips: [
			{ name: "intro.mp3", start: 0, end: 22, seed: 3, tone: "success" },
			{ name: "outro.mp3", start: 74, end: 100, seed: 4, tone: "success" },
		],
	},
];

function Waveform(props: { seed: number }) {
	return (
		<svg class="shot-clip__wave" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true">
			<path d={wave(props.seed, 600, 60)} />
		</svg>
	);
}

function Timeline() {
	return (
		<div class="shot-editor">
			<div class="shot-editor__toolbar">
				<For each={[1, 2, 3, 4, 0, 5, 6, 7, 0, 8, 9]}>
					{(slot) =>
						slot === 0 ? <span class="shot-editor__gap" /> : <span class="shot-editor__tool" />
					}
				</For>
				<span class="shot-editor__time">00:12:48.320</span>
			</div>
			<div class="shot-editor__ruler">
				<For each={["0:00", "2:00", "4:00", "6:00", "8:00", "10:00", "12:00", "14:00"]}>
					{(mark) => <span>{mark}</span>}
				</For>
			</div>
			<div class="shot-editor__tracks">
				<For each={CLIPS}>
					{(row) => (
						<div class="shot-track">
							<div class="shot-track__head">
								<span class="shot-track__name">{row.track}</span>
								<span class="shot-track__buttons">
									<span>M</span>
									<span>S</span>
								</span>
							</div>
							<div class="shot-track__lane">
								<For each={row.clips}>
									{(clip) => (
										<div
											class="shot-clip"
											data-tone={clip.tone}
											style={{
												"inset-inline-start": `${clip.start}%`,
												"inline-size": `${clip.end - clip.start}%`,
											}}
										>
											<span class="shot-clip__name">{clip.name}</span>
											<Waveform seed={clip.seed} />
										</div>
									)}
								</For>
							</div>
						</div>
					)}
				</For>
				<span class="shot-editor__playhead" />
			</div>
		</div>
	);
}

function ShotRow(props: {
	title: string;
	app: { name: string; project: string };
	current?: boolean;
}) {
	return (
		<span class="shot-row" data-current={props.current === true ? "" : undefined}>
			<AppTile name={props.app.name} project={props.app.project} size="small" />
			<span class="shot-row__title">{props.title}</span>
		</span>
	);
}

/** The workspace with its sidebar and an audio session open: the hero's picture of the product. */
export function ProductShot() {
	return (
		<div class="shot" aria-hidden="true">
			<div class="shot__chrome">
				<span class="shot__dots">
					<span />
					<span />
					<span />
				</span>
				<span class="shot__address">openware.app/t/audio-editor</span>
			</div>
			<div class="shot__body">
				<div class="shot__sidebar">
					<span class="shot__brand">
						<Logo size={18} />
						Openware
						<SidebarIcon size={16} class="shot__collapse" />
					</span>
					<span class="shot__new">
						<PlusIcon size={14} />
						New session
					</span>
					<span class="shot__nav">
						<span>
							<AppsIcon size={14} />
							Apps
						</span>
						<span>
							<FileIcon size={14} />
							Files
						</span>
						<span>
							<SettingsIcon size={14} />
							Settings
						</span>
					</span>
					<span class="shot__heading">Open</span>
					<For each={OPEN_SESSIONS}>{(row) => <ShotRow {...row} />}</For>
					<span class="shot__heading">Saved</span>
					<For each={SAVED_SESSIONS}>{(row) => <ShotRow {...row} />}</For>
					<span class="shot__account">
						<Avatar name="Ada Lovelace" size="small" />
						<span>
							Ada Lovelace
							<small>Free plan</small>
						</span>
					</span>
				</div>
				<div class="shot__main">
					<div class="shot__bar">
						<AppTile name={AUDIO.name} project={AUDIO.project} size="small" />
						<strong>Podcast episode 12</strong>
						<span class="shot__app">Audio editor</span>
						<span class="shot__saved">Saved</span>
					</div>
					<Timeline />
				</div>
			</div>
		</div>
	);
}
