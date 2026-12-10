import type { PDFDocument } from "pdf-lib";
import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import { addSaveStep, onDocumentOpen, openedPdf } from "../../model/document.ts";

const [title, setTitle] = createSignal("");
const [author, setAuthor] = createSignal("");

export { author, title };

async function writeProperties(output: PDFDocument): Promise<void> {
	output.setTitle(title());
	output.setAuthor(author());
}

/** Shows the properties of the document that was just opened, and makes Save PDF keep them. */
function loadProperties(): void {
	const pdf = openedPdf();
	setTitle(pdf?.getTitle() ?? "");
	setAuthor(pdf?.getAuthor() ?? "");
	addSaveStep("metadata", writeProperties);
}

onDocumentOpen(loadProperties);

/** Changing the document's title and author, which Save PDF saves; one left out stays as it is. */
export const commands: Commands = {
	"metadata.set": {
		run(args) {
			if (args.title !== undefined) setTitle(String(args.title));
			if (args.author !== undefined) setAuthor(String(args.author));
		},
	},
};
