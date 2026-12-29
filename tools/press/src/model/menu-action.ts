import type { LineStyle } from "./box-elements.ts";
import type { LineDrawing } from "./shape-icon.ts";
import type { SketchedSheet } from "./sketch-sheet.ts";

/** An action of the menus and toolbars. */
export interface MenuAction {
	readonly label: string;
	/** Its keys as the spec writes them, such as Ctrl+O; menus and tooltips show the first. */
	readonly shortcuts?: readonly string[];
	/** What it shows beside its name to tell more of it, such as the size of a paper. */
	readonly detail?: string;
	readonly disabled?: boolean | undefined;
	/** Whether what it switches is on, for an action that switches something on and off. */
	readonly checked?: boolean;
	/** Whether it is one of several choices, of which `checked` marks the one that is on. */
	readonly isChoice?: boolean;
	/** The colour it chooses, as #RRGGBB, for one that shows as that colour alone. */
	readonly colour?: string;
	/** The bullet it chooses, drawn before its name: a character, or a picture at an address. */
	readonly sample?: { readonly text: string; readonly image?: string | undefined };
	/** The line it chooses, drawn after its name. */
	readonly line?: LineStyle;
	/** The address of a picture that shows what it inserts, drawn above its name. */
	readonly picture?: string;
	/** The fonts it chooses, whose names it shows drawn in themselves after its own. */
	readonly fonts?: readonly string[];
	/** The colours of the group it only names. */
	readonly colours?: readonly MenuAction[];
	/** The sizes of a table in the grid it only names, ten in a row, from one column and row up. */
	readonly sizes?: readonly MenuAction[];
	/** The drawing it shows as in a grid of drawings. */
	readonly drawing?: LineDrawing;
	/** The picture in colours that it shows as in a grid of drawings. */
	readonly sketch?: SketchedSheet;
	/** What a right-click on it offers instead. */
	readonly others?: readonly MenuAction[];
	/** The actions of the grid of drawings it only names. */
	readonly drawn?: readonly MenuAction[];
	/** How many of these stand in a row, eight where it does not tell. */
	readonly drawnInRow?: number;
	/** The actions of the group it only names, one below another. */
	readonly group?: readonly MenuAction[];
	/** The actions of the submenu it opens instead of running. */
	readonly submenu?: readonly MenuAction[];
	/** Shows what it would do while it is pointed at in a grid of drawings, and no longer once it is not. */
	preview?(isPointedAt: boolean): void;
	run?(): void;
}
