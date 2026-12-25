import { hasFile, slides } from "./document.ts";
import { baseName } from "./file-name.ts";
import { nameFromTitle } from "./name-from-title.ts";

/** The name a dialog offers without its extension: the file's, or for a presentation never saved its first slide's title. */
export function suggestedName(): string {
	const title = hasFile() ? "" : nameFromTitle(slides()[0]?.title ?? "");
	return title === "" ? baseName() : title;
}
