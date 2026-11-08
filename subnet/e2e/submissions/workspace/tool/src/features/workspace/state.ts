import type { Suite } from "@suite/tool-sdk";
import {
	addSources,
	documentName,
	newKey,
	openDocument,
	pages,
	sources,
} from "../../model/document.ts";
import { clearProblem, reportProblem } from "../../model/problem.ts";
import { readPdf } from "../../model/read-pdf.ts";
import { clearSelection } from "../../model/selection.ts";
import { toPdf } from "../../model/to-pdf.ts";

const PDF = [".pdf", "application/pdf"];

/** Opening a PDF into the workspace and saving the document. */
export function createWorkspaceActions(suite: Suite) {
	return {
		async open(): Promise<void> {
			const [file] = await suite.files.open({ accept: PDF });
			if (file === undefined) return;
			const data = new Uint8Array(file.data);
			const source = newKey("file");
			try {
				const read = await readPdf(file.name, source, data);
				openDocument(file.name, read);
				addSources(new Map([[source, data]]));
				clearSelection();
				clearProblem();
			} catch {
				reportProblem(`${file.name} is not a readable PDF.`);
			}
		},
		async save(): Promise<void> {
			const data = await toPdf(pages(), sources());
			await suite.files.save({ name: documentName(), type: "application/pdf", data });
		},
	};
}
