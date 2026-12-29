import { applyDesign } from "./apply-design.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** Changes the document's theme as one step of Undo, named `name`, unless it has the look that `change` gives it already. */
export function applyTheme(name: string, change: (document: OpenDocument) => OfficePackage): void {
	applyDesign({ name, change, lookOf: ({ looks }) => looks.theme });
}
