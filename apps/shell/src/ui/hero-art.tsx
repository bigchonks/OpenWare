import { For, Show } from "solid-js";
import type { ShellTool } from "../releases.ts";
import { TILE_PALETTE } from "../tile-palette.ts";
import { AppTile } from "./app-tile.tsx";
import { CheckIcon, FileIcon, SearchIcon, ShieldIcon } from "./icons.tsx";

const ROW = 3;
const MAX_SLOTS = 6;

/** Whole rows of slots for the published apps, or two rows of placeholders when there are none. */
function slotCount(apps: number) {
	return apps === 0 ? MAX_SLOTS : Math.min(MAX_SLOTS, Math.ceil(apps / ROW) * ROW);
}

/**
 * A place for an app that is not published yet. With no apps at all it is a faint tile in one of
 * the tile hues with a name bar; beside real apps it is a quiet neutral slot.
 */
function EmptySlot(props: { index: number; releaseEmpty: boolean }) {
	const colours = () => {
		if (!props.releaseEmpty) return undefined;
		const tile = TILE_PALETTE[(props.index * 3 + 1) % TILE_PALETTE.length];
		return { "--tile-bg": tile?.background, "--tile-border": tile?.border };
	};
	return (
		<li class="hero-art__app">
			<span
				class="hero-art__ghost"
				classList={{ "hero-art__ghost--quiet": !props.releaseEmpty }}
				style={colours()}
			/>
			<Show when={props.releaseEmpty}>
				<span class="hero-art__line" />
			</Show>
		</li>
	);
}

/** The landing page's decorative picture: the current apps in a launcher window, with two notes. */
export function HeroArt(props: { tools: readonly ShellTool[] }) {
	const slots = () =>
		Array.from({ length: slotCount(props.tools.length) }, (_, index) => ({
			index,
			tool: props.tools[index],
		}));
	const empty = () => props.tools.length === 0;
	return (
		<div class="hero-art" aria-hidden="true">
			<div class="hero-art__window">
				<div class="hero-art__bar">
					<span class="hero-art__dots">
						<span />
						<span />
						<span />
					</span>
					<span class="hero-art__search">
						<SearchIcon size={14} />
						Search apps
					</span>
				</div>
				<ul class="hero-art__apps">
					<For each={slots()}>
						{(slot) => (
							<Show
								when={slot.tool}
								fallback={<EmptySlot index={slot.index} releaseEmpty={empty()} />}
							>
								{(tool) => (
									<li class="hero-art__app">
										<AppTile name={tool().name} project={tool().project} size="large" />
										<span class="hero-art__name">{tool().name}</span>
									</li>
								)}
							</Show>
						)}
					</For>
				</ul>
			</div>
			<div class="hero-art__note hero-art__note--file">
				<span class="hero-art__note-icon">
					<FileIcon size={18} />
				</span>
				<span class="hero-art__note-text">
					<strong>report.pdf</strong>
					<span class="hero-art__note-detail">
						<ShieldIcon size={14} />
						Stays on this device
					</span>
				</span>
			</div>
			<div class="hero-art__note hero-art__note--saved">
				<span class="hero-art__note-icon hero-art__note-icon--success">
					<CheckIcon size={16} />
				</span>
				Saved to your device
			</div>
		</div>
	);
}
