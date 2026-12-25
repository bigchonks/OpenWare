import { currentDocument } from "./document.ts";
import { settingsOf } from "./settings.ts";
import { booleanAttribute, findChild, type XmlElement } from "./xml.ts";

/** What protects the document, or undefined while nothing does. */
function protectionNow(): XmlElement | undefined {
	const { pack, main } = currentDocument();
	const protection = findChild(settingsOf(pack, main), "w:documentProtection");
	return booleanAttribute(protection, "w:enforcement") ? protection : undefined;
}

/** Whether the document is protected against changes; one that only has its changes tracked is not. */
export function isProtected(): boolean {
	const protection = protectionNow();
	return protection !== undefined && protection.attributes["w:edit"] !== "trackedChanges";
}

/** Whether nobody may switch Track Changes: while the document is protected in any way, that being locked too. */
export function isTrackingLocked(): boolean {
	return protectionNow() !== undefined;
}
