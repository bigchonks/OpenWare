import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";

const PDF = [".pdf", "application/pdf"];

/** Adds the pages of the PDFs the user chooses after the last page. */
export function AddPdfsMenuItem(props: { suite: Suite; session: HeadlessSession<PdfState> }) {
	const add = async () => {
		const chosen = await props.suite.files.open({ accept: PDF, multiple: true });
		const files = chosen.map((file) => ({ name: file.name, bytes: new Uint8Array(file.data) }));
		await props.session.run("file.add-pdfs", { files });
	};
	return (
		<button type="button" role="menuitem" onClick={() => void add()}>
			Add PDFs
		</button>
	);
}
