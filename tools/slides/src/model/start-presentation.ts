import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { accountName } from "./account-name.ts";
import { openPresentation } from "./document.ts";
import { withDocumentProperties } from "./document-properties.ts";
import { type OfficePackage, readPackage } from "./package.ts";
import { readPresentation } from "./presentation.ts";
import { savedView } from "./view.ts";

/** How many presentations the session has started, which numbers the next one's name. */
let started = 0;

/** Starts the numbering of new presentations at Presentation1 again, as a new session does. */
export function resetNumbering(): void {
	started = 0;
}

/** Makes `pack` the open presentation, as a new one that no file holds yet, named Presentation and its number. Its author is the signed-in person. */
export function startPresentation(pack: OfficePackage): void {
	const own = withDocumentProperties(pack, { author: accountName() });
	openPresentation(t("file.new-name", { number: started + 1 }), own);
	started += 1;
}

/** The package that a file holds. Throws a problem naming the file when it is no presentation. */
export function readPresentationFile({ name, bytes }: HeadlessFile): OfficePackage {
	try {
		const pack = readPackage(bytes);
		readPresentation(pack);
		// Reads the view it opens in too, whose part may be damaged.
		savedView(pack);
		return pack;
	} catch {
		throw new Error(t("problem.cannot-open", { file: name }));
	}
}
