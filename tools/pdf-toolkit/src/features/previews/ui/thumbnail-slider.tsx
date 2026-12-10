import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { t } from "../../../text.ts";
import "./thumbnail-slider.css";

/** The Thumbnail size slider, which makes the page pictures smaller or larger through `session`. */
export function ThumbnailSlider(props: { session: HeadlessSession<PdfState> }) {
	const slider = () => props.session.state().thumbnailSize;
	return (
		<label class="thumbnail-slider">
			<span>{t("previews.size")}</span>
			<input
				type="range"
				min={slider().min}
				max={slider().max}
				step={20}
				value={slider().value}
				onInput={(event) =>
					void props.session.run("previews.size", { size: event.currentTarget.valueAsNumber })
				}
			/>
		</label>
	);
}
