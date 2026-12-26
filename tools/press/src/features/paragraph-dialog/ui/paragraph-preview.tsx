import { For } from "solid-js";
import type { ShownSettings } from "../../../model/paragraph-settings.ts";
import { t } from "../../../text.ts";
import { previewLines } from "../logic/preview-lines.ts";
import "./paragraph-preview.css";

/** The part of the lines that the preview shows, in points. */
const VIEW = "0 0 450 190";
/** How thick the bar of a line is, in points. */
const BAR = 5;

/** A picture of a paragraph with the dialog's settings, its lines as bars between those around it. */
export function ParagraphPreview(props: { settings: ShownSettings }) {
	return (
		<svg
			class="paragraph-preview"
			viewBox={VIEW}
			preserveAspectRatio="xMidYMin meet"
			role="img"
			aria-label={t("paragraph.preview")}
		>
			<For each={previewLines(props.settings)}>
				{(line) => (
					<rect
						class={line.isOwn ? "paragraph-preview__own" : "paragraph-preview__around"}
						x={line.left}
						y={line.top}
						width={line.width}
						height={BAR}
					/>
				)}
			</For>
		</svg>
	);
}
