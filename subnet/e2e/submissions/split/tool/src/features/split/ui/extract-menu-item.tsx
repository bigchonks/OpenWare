import type { Suite } from "@suite/tool-sdk";
import { canExtract, extractSelected } from "../state.ts";

/** Saves the selected pages, in document order, as a new PDF. */
export function ExtractMenuItem(props: { suite: Suite }) {
	const extract = async () => {
		const file = await extractSelected();
		await props.suite.files.save({ name: file.name, type: "application/pdf", data: file.bytes });
	};
	return (
		<button type="button" role="menuitem" disabled={!canExtract()} onClick={() => void extract()}>
			Extract selected pages
		</button>
	);
}
