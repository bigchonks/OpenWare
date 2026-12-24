import type { PlacedNote } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import type { LineLayer } from "./line-view.tsx";
import { PageText } from "./page-text.tsx";
import "./note-view.css";

/** A footnote or endnote in its place on the page. */
export function NoteView(props: { placed: PlacedNote; lineLayer: LineLayer }) {
	const name = () => {
		const { kind, mark } = props.placed.note;
		return kind === "footnote"
			? t("footnotes.footnote", { mark })
			: t("footnotes.endnote", { mark });
	};
	return (
		<fieldset
			class="note-view"
			aria-label={name()}
			style={{
				left: points(props.placed.left),
				top: points(props.placed.top),
				width: points(props.placed.width),
				height: points(props.placed.height),
			}}
		>
			<div
				class="note-view__text"
				style={{ left: points(-props.placed.left), top: points(-props.placed.top) }}
			>
				<PageText placed={props.placed} lineLayer={props.lineLayer} />
			</div>
		</fieldset>
	);
}
