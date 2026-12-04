import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { canExtract } from "../state.ts";

/** Saves the selected pages, in document order, as a new PDF. */
export function ExtractMenuItem(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	const extract = async () => {
		const file = (await props.session.run("file.extract")) as HeadlessFile;
		await props.openware.files.save({ name: file.name, type: "application/pdf", data: file.bytes });
	};
	return (
		<button type="button" role="menuitem" disabled={!canExtract()} onClick={() => void extract()}>
			Extract selected pages
		</button>
	);
}
