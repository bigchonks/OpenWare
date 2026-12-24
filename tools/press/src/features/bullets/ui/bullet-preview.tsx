import { Index, type JSX, Show } from "solid-js";
import { FALLBACKS } from "../../../model/fonts.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import { type BulletAlignment, type BulletFormat, colourOf, previewPaper } from "../state.ts";
import "./bullet-preview.css";

/** How many items the preview shows. */
const ITEMS = ["", "", ""];

/** Shows the bullet that the dialog makes, on the document's paper beside lines that stand for text. */
export function BulletPreview(props: {
	character: string;
	font: string;
	/** The address of the picture shown in place of the character. */
	picture: string | undefined;
	format: BulletFormat;
	alignment: BulletAlignment;
}) {
	const paper = previewPaper();
	const look = (): JSX.CSSProperties => {
		const { colour, size, bold, italic } = props.format;
		const families = [props.font || paper.font, ...FALLBACKS].map((name) => `"${name}"`);
		return {
			"font-family": families.join(", "),
			"font-size": points(size ?? paper.size),
			"font-weight": bold ? "bold" : "normal",
			"font-style": italic ? "italic" : "normal",
			color: colour === undefined ? paper.colour : colourOf(colour),
		};
	};
	return (
		<figure class="bullet-preview">
			<figcaption>{t("bullets.preview")}</figcaption>
			<div
				class="bullet-preview__page"
				style={{ "background-color": paper.background, color: paper.colour }}
			>
				<Index each={ITEMS}>
					{() => (
						<div class="bullet-preview__item">
							<span
								class="bullet-preview__place"
								classList={{
									"bullet-preview__place--centred": props.alignment === "Centred",
									"bullet-preview__place--right": props.alignment === "Right",
								}}
								style={look()}
							>
								<Show when={props.picture} fallback={props.character}>
									{(picture) => <img class="bullet-preview__picture" alt="" src={picture()} />}
								</Show>
							</span>
							<span class="bullet-preview__text" />
						</div>
					)}
				</Index>
			</div>
		</figure>
	);
}
