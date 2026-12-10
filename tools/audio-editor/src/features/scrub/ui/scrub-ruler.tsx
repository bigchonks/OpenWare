import { onCleanup, onMount, Show } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { project } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { moving, ruler, scrubbingByKey, scrubKeys, scrubToCommand, seekTo } from "../state.ts";

function timeAt(event: PointerEvent): number {
	const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const { start, end } = project.view;
	return start + ((event.clientX - box.left) / box.width) * (end - start);
}

function onPointerMove(event: PointerEvent): void {
	if (event.buttons === 1) seekTo(timeAt(event));
	else if (moving("scrub")) runCommand(scrubToCommand, { time: timeAt(event) });
}

/** Shown while Scrub Ruler is on; releasing I or U ends scrubbing anywhere. */
export function ScrubRuler() {
	const onKeyUp = (event: KeyboardEvent) => {
		const key = scrubKeys.find(({ keys }) => keys === event.key.toUpperCase());
		if (key && scrubbingByKey()) runCommand(key, { held: false });
	};
	onMount(() => document.addEventListener("keyup", onKeyUp));
	onCleanup(() => document.removeEventListener("keyup", onKeyUp));
	return (
		<Show when={ruler()}>
			<section class="timeline" aria-label={t("Scrub ruler")}>
				<div
					class="timeline__ruler"
					onPointerDown={(event) => runCommand(scrubToCommand, { time: timeAt(event) })}
					onPointerMove={onPointerMove}
				/>
			</section>
		</Show>
	);
}
