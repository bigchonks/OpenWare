import { For } from "solid-js";
import { orbitSlots } from "../orbit.ts";
import type { ShellTool } from "../releases.ts";
import { AppTile } from "./app-tile.tsx";
import { Logo } from "./logo.tsx";

const RINGS = [0, 1];
const MIN_TILES = 8;
const MAX_TILES = 16;

/**
 * The release's apps circling the Openware mark on two tilted rings, in depth: the tiles at the
 * front pass before the mark and look larger and brighter than those behind it. A picture alone,
 * so it is hidden from screen readers.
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
												<AppTile
													name={tool.name}
													project={tool.project}
													class="orbit__tile"
													plain
												/>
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
