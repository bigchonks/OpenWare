import { currentDocument } from "./document.ts";
import { settingsOf } from "./settings.ts";
import { booleanAttribute, findChild } from "./xml.ts";

/** Whether the document is protected against changes; one that only has its changes tracked is not. */
export function isProtected(): boolean {
	const { pack, main } = currentDocument();
	const protection = findChild(settingsOf(pack, main), "w:documentProtection");
	if (protection?.attributes["w:edit"] === "trackedChanges") return false;
	return booleanAttribute(protection, "w:enforcement") ?? false;
}
