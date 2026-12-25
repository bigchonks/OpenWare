import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { MessageSquare } from "lucide-solid";
import { createMemo, Index } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import { colourOf, commentAreas, markedThreads, markerPlace, showFromMarker } from "../state.ts";
import "./comment-marks.css";

/** Tints the text of a line that comments are on in their authors' colours, and while the comments are hidden shows a marker beside it for each that starts there. */
export function CommentMarks(props: { session: HeadlessSession; placed: PlacedLine }) {
	const areas = createMemo(() => commentAreas(props.placed));
	const threads = createMemo(() => markedThreads(props.placed));
	return (
		<>
			<Index each={areas()}>
				{(area) => (
					<span
						class="comment-marks__text"
						classList={{ "comment-marks__text--current": area().isCurrent }}
						style={{
							left: points(area().left),
							width: points(area().width),
							color: `var(--openware-${area().colour})`,
						}}
					/>
				)}
			</Index>
			<Index each={threads()}>
				{(thread, at) => (
					<button
						type="button"
						class="quiet comment-marks__marker"
						aria-label={t("comments.thread", { author: thread().first.author })}
						style={{
							left: `calc(${points(markerPlace(props.placed))} + ${at} * var(--openware-space-6))`,
							color: `var(--openware-${colourOf(thread().first.author)})`,
						}}
						onMouseDown={(event) => event.stopPropagation()}
						onKeyDown={(event) => event.stopPropagation()}
						onClick={() => showFromMarker(props.session, thread())}
					>
						<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />
					</button>
				)}
			</Index>
		</>
	);
}
