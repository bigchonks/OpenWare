import { Show } from "solid-js";
import { pdfProgress } from "../../model/pdf-job.ts";
import "./pdf-progress.css";

/** How many pages of the PDF that a dialog makes are drawn, while it makes one. */
export function PdfProgress(props: {
	label: (drawn: { readonly done: number; readonly count: number }) => string;
}) {
	return (
		<Show when={pdfProgress()}>
			{(drawn) => (
				<label class="pdf-progress">
					{props.label(drawn())}
					<progress value={drawn().done} max={drawn().count} />
				</label>
			)}
		</Show>
	);
}
