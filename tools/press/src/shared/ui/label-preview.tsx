import { createEffect, Index, type JSX, Show } from "solid-js";
import { currentDocument } from "../../model/document.ts";
import { FALLBACKS, faceFor, loadWantedFonts } from "../../model/fonts.ts";
import {
	type LabelAlignment,
	type LabelFormat,
	previewPaper,
	shownFont,
} from "../../model/label-format.ts";
import { colourHex } from "../../model/text-colour.ts";
import { t } from "../../text.ts";
import { points } from "../points.ts";
import "./label-preview.css";

/** Shows the bullets or numbers that a dialog makes, on the document's paper beside lines that stand for text. */
export function LabelPreview(props: {
	/** What each item's label reads. */
	labels: readonly string[];
	/** The address of the picture shown in place of the labels. */
	picture?: string | undefined;
	format: LabelFormat;
	alignment: LabelAlignment;
}) {
	const paper = previewPaper();
	createEffect(() => {
		const { font = paper.font, bold = false, italic = false } = props.format;
		if (faceFor({ font, bold, italic }).bytes === undefined) void loadWantedFonts();
	});
	const look = (): JSX.CSSProperties => {
		const { font, colour, size, bold, italic } = props.format;
		const own = font === undefined ? paper.font : shownFont(font);
		const families = [own, ...FALLBACKS].map((name) => `"${name}"`);
		return {
			"font-family": families.join(", "),
			"font-size": points(size ?? paper.size),
			"font-weight": bold ? "bold" : "normal",
			"font-style": italic ? "italic" : "normal",
			color: colour === undefined ? paper.colour : colourHex(colour, currentDocument().looks.theme),
		};
	};
	return (
		<figure class="label-preview">
			<figcaption>{t("list-label.preview")}</figcaption>
			<div
				class="label-preview__page"
				style={{ "background-color": paper.background, color: paper.colour }}
			>
				<Index each={props.labels}>
					{(label) => (
						<div class="label-preview__item">
							<span
								class="label-preview__place"
								classList={{
									"label-preview__place--centred": props.alignment === "Centred",
									"label-preview__place--right": props.alignment === "Right",
								}}
								style={look()}
							>
								<Show when={props.picture} fallback={label()}>
									{(picture) => <img class="label-preview__picture" alt="" src={picture()} />}
								</Show>
							</span>
							<span class="label-preview__text" />
						</div>
					)}
				</Index>
			</div>
		</figure>
	);
}
