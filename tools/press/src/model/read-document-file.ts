import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { withClock } from "./date-fields.ts";
import { openDocument } from "./open-document.ts";
import { type OfficePackage, readPackage } from "./package.ts";

/** The package of a document or template, its dates and times those of now. Throws for a file that is neither. */
export function readDocumentFile({ name, bytes }: HeadlessFile): OfficePackage {
	try {
		const document = openDocument(readPackage(bytes));
		if (document.body.paragraphs.length === 0) throw new Error("It holds no paragraph");
		return withClock(document, new Date());
	} catch {
		throw new Error(t("problem.cannot-open", { file: name }));
	}
}
