import type { Suite } from "@suite/tool-sdk";
import { documentName, pages, sources } from "../../../model/document.ts";
import { selected } from "../../../model/selection.ts";
import { toPdf } from "../../../model/to-pdf.ts";
import { extractName } from "../logic/extract-name.ts";

/** Saves the selected pages, in document order, as a new PDF. */
export function ExtractMenuItem(props: { suite: Suite }) {
	const extract = async () => {
		const chosen = pages().filter((page) => selected().has(page.key));
		const data = await toPdf(chosen, sources());
		await props.suite.files.save({
			name: extractName(documentName()),
			type: "application/pdf",
			data,
		});
	};
	return (
		<button
			type="button"
			role="menuitem"
			disabled={selected().size === 0}
			onClick={() => void extract()}
		>
			Extract selected pages
		</button>
	);
}
