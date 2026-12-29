import { For, Show } from "solid-js";
import { project, setProject } from "../../../model/project.ts";
import { beatLength, grid } from "../../../model/snap.ts";
import { transport } from "../../../model/transport.ts";
import { t } from "../../../text.ts";
import "./timeline.css";

/** The most ticks the ruler shows, and the room each needs in pixels: beside its reading, and for each character of it. */
const [TICKS, TICK_ROOM, CHARACTER_ROOM] = [10, 12, 8];

/** A time as the ruler reads it in Beats and Measures: the bar and the beat in it, from 1, such as 2.3. */
function barAndBeat(time: number): string {
	const beats = Math.floor(time / beatLength() + 1e-9);
	return `${Math.floor(beats / grid.upper) + 1}.${(beats % grid.upper) + 1}`;
}

/** The Timeline ruler, in seconds or bars and beats, named after its edge times, with the loop region; it records its width. */
export function Timeline(props: { onPointerDown?: (event: PointerEvent) => void }) {
	const measure = (ruler: HTMLElement) =>
		new ResizeObserver(() => setProject("view", "width", ruler.clientWidth)).observe(ruler);
	const span = () => project.view.end - project.view.start;
	/** Enough decimals to tell neighbouring ticks apart. */
	const decimals = () => Math.min(6, Math.max(2, Math.ceil(-Math.log10(span() / TICKS))));
	const reading = (time: number) =>
		grid.timeline === "beats" ? barAndBeat(time) : time.toFixed(decimals());
	/** As many ticks as the ruler has room for, each with its reading. */
	const count = () => {
		const room = TICK_ROOM + CHARACTER_ROOM * reading(project.view.end).length;
		return Math.min(TICKS, Math.max(1, Math.floor(project.view.width / room)));
	};
	const ticks = () =>
		Array.from({ length: count() }, (_, i) => project.view.start + (span() * i) / count());
	const share = (time: number) => `${((time - project.view.start) / span()) * 100}%`;
	return (
		<section
			class="timeline"
			aria-label={t("Timeline, {start} to {end} s", {
				start: project.view.start.toFixed(3),
				end: project.view.end.toFixed(3),
			})}
			onPointerDown={(event) => props.onPointerDown?.(event)}
		>
			<div class="timeline__ruler" ref={measure}>
				<Show when={transport.loop}>
					{(loop) => (
						<div
							class="timeline__loop"
							classList={{ "timeline__loop--off": !transport.looping }}
							style={{ left: share(loop().start), right: `calc(100% - ${share(loop().end)})` }}
						/>
					)}
				</Show>
				<For each={ticks()}>
					{(time, i) => (
						<span class="timeline__tick" style={{ left: `${(i() * 100) / count()}%` }}>
							{reading(time)}
						</span>
					)}
				</For>
			</div>
		</section>
	);
}
