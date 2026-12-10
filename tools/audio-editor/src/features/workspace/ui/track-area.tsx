import { For, Show } from "solid-js";
import { project, setProject } from "../../../model/project.ts";
import { t, translate } from "../../../text.ts";
import { chooseAudio } from "../state.ts";
import { type TrackHandlers, TrackView } from "./track-view.tsx";
import "./track-area.css";

/** What pressing a key in the track area and right-clicking the empty area below its tracks do. */
interface AreaHandlers {
	onKeyDown?: (event: KeyboardEvent) => void;
	onAreaContextMenu?: (event: MouseEvent) => void;
}

/** The workspace: the tracks stacked in project order, or an Import audio button while empty; it records its height. */
export function TrackArea(props: TrackHandlers & AreaHandlers) {
	const measure = (area: HTMLElement) =>
		new ResizeObserver(() => setProject("view", "height", area.clientHeight)).observe(area);
	const onContextMenu = (event: MouseEvent) => {
		if ((event.target as Element).closest(".track-view") !== null) return;
		event.preventDefault();
		props.onAreaContextMenu?.(event);
	};
	return (
		<section
			class="track-area"
			aria-label={t("Track area")}
			ref={measure}
			onKeyDown={props.onKeyDown}
			onContextMenu={onContextMenu}
		>
			<Show when={project.problem !== ""}>
				<p class="notice notice--danger" role="alert">
					{translate(project.problem)}
				</p>
			</Show>
			<Show
				when={project.tracks.length > 0}
				fallback={
					<div class="track-area__empty">
						<button type="button" onClick={chooseAudio}>
							{t("Import audio")}
						</button>
					</div>
				}
			>
				<For each={project.tracks}>{(track) => <TrackView track={track} {...props} />}</For>
			</Show>
		</section>
	);
}
