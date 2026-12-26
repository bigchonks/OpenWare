import { createEffect, createMemo } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { faceFor, fontVersion, loadWantedFonts } from "../../../model/fonts.ts";
import { previewPaper } from "../../../model/label-format.ts";
import { sketchText } from "../../../model/sketch-text.ts";
import type { TextLook } from "../../../model/text-look.ts";
import { SheetMarks } from "../../../shared/ui/sheet-marks.tsx";
import { t } from "../../../text.ts";
import { previewedLook } from "../state.ts";
import "./font-preview.css";

/** The least room that the text is shown in, in points, which larger text is made smaller to fit. */
const LEAST_WIDTH = 400;
const LEAST_HEIGHT = 60;

/** Text with the settings of the dialog, drawn as the page draws it. While something typed cannot be had, it stays as it was. */
export function FontPreview(props: { typed: Arguments }) {
	const { background = "#FFFFFF" } = previewPaper();
	const look = createMemo<TextLook>(
		(before) => {
			try {
				return previewedLook(props.typed, background);
			} catch {
				return before;
			}
		},
		previewedLook({}, background),
	);
	createEffect(() => {
		if (faceFor(look()).bytes === undefined) void loadWantedFonts();
	});
	const sketch = createMemo(() => {
		// Text is measured anew once its font is loaded.
		fontVersion();
		return sketchText(t("font-dialog.sample", { font: look().font }), look());
	});
	const view = () => {
		const { width, height } = sketch();
		const [across, down] = [Math.max(LEAST_WIDTH, width), Math.max(LEAST_HEIGHT, height)];
		return `${(width - across) / 2} ${(height - down) / 2} ${across} ${down}`;
	};
	return (
		<svg
			class="font-preview"
			viewBox={view()}
			role="img"
			aria-label={t("paragraph.preview")}
			style={{ "background-color": background }}
		>
			<SheetMarks marks={sketch().marks} />
		</svg>
	);
}
