import { createResource, Show } from "solid-js";
import { SheetMarks } from "../../../shared/ui/sheet-marks.tsx";
import { t } from "../../../text.ts";
import { type StyleDraft, styleSheet } from "../state.ts";
import "./style-preview.css";

/** A paragraph or text in a style between other paragraphs, drawn as the page draws it. */
export function StylePreview(props: { draft: StyleDraft }) {
	const [sheet] = createResource(() => props.draft, styleSheet);
	return (
		<Show when={sheet.latest} fallback={<div class="style-preview" />}>
			{(drawn) => (
				<svg
					class="style-preview"
					viewBox={`0 0 ${drawn().width} ${drawn().height}`}
					role="img"
					aria-label={t("edit-styles.preview")}
				>
					<SheetMarks marks={drawn().marks} />
				</svg>
			)}
		</Show>
	);
}
