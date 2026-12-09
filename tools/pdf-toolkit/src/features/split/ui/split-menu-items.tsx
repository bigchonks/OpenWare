import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { canExtract, canSplit } from "../state.ts";

type Props = { openware: Openware; session: HeadlessSession<PdfState> };

/** Extract selected pages, which saves them as a new PDF, and Split into single pages, which saves a ZIP with one PDF for each page. */
export function SplitMenuItems(props: Props) {
	const save = async (command: string, type: string) => {
		const file = (await props.session.run(command)) as HeadlessFile;
		await props.openware.files.save({ name: file.name, type, data: file.bytes });
	};
	return (
		<>
			<button
				type="button"
				role="menuitem"
				disabled={!canExtract()}
				onClick={() => void save("file.extract", "application/pdf")}
			>
				Extract selected pages
			</button>
			<button
				type="button"
				role="menuitem"
				disabled={!canSplit()}
				onClick={() => void save("file.split", "application/zip")}
			>
				Split into single pages
			</button>
		</>
	);
}
