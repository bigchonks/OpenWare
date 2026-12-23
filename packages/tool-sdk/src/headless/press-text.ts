// Part B of the spec, text (press.undo to press.special-typing): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.clipboard, press.clipboard-pane, press.move-text
	interface PressState {
		/**
		 * What the Clipboard pane lists, open or not: each thing cut or copied in Press, the newest
		 * first and at most 24, kept when another document opens. Paste pastes the first one. Empty at
		 * first and after Clear All. What edit.paste takes as text, html or files is not added.
		 */
		readonly clipboard: readonly PressClipboardItem[];
		/** The text of each thing in the Spike, the first one cut first, written as a clipboard item's text; empty while the Spike is. */
		readonly spike: readonly string[];
		/** The question the status bar's Move or copy text asks: Move to where? after edit.move-text and Copy to where? after edit.copy-text run without a place; null once a place is given or Escape is pressed, and at any other time. */
		readonly placeQuestion: string | null;
	}

	// press.format-painter
	interface PressState {
		/** once while Format Painter waits for the next text or object, locked while Lock Format Painter is on, otherwise off. */
		readonly painter: "off" | "once" | "locked";
	}

	// press.find, press.advanced-find
	interface PressState {
		/** The Navigation pane's search. */
		readonly search: {
			/** True while the Navigation pane is open on its Results tab. */
			readonly open: boolean;
			/** Every match the Results tab lists, in reading order, as text.select takes it; empty before a search, with No matches and once the search ends. */
			readonly results: readonly PressRange[];
		};
		/** The matches Reading Highlight marks on the screen now, in reading order; empty while it marks none. They follow the text as it changes, until Clear Highlighting. */
		readonly readingHighlight: readonly PressRange[];
	}

	// press.font
	interface PressState {
		/**
		 * What the Font toolbar's boxes show for the selected text, for what is typed next at a cursor,
		 * or for all the text of the selected objects: the Font box's font by its name, such as
		 * Liberation Serif (the theme's fonts resolved), and the Font Size box's size in points. The
		 * font is "" and the size null where the text holds several or there is none.
		 */
		readonly fontBoxes: { readonly font: string; readonly size: number | null };
	}

	// press.highlight
	interface PressState {
		/** The colour of the highlighter pen while it is on, as text.highlight names it, such as Turquoise; null while it is off. */
		readonly highlighter: string | null;
	}

	// press.symbols
	interface PressState {
		/** The recently used symbols, newest first and 20 at most, each as the character itself, such as €; at first the 20 the Symbol submenu lists. */
		readonly recentSymbols: readonly string[];
	}
}

/** Something cut or copied, as the Clipboard pane lists it. */
export interface PressClipboardItem {
	/** What it is: text, cells of a table, or objects, one or more. Text that holds a table or an object in line is text. */
	readonly kind: "text" | "cells" | "objects";
	/** Its text, written as selection.text writes what was selected; empty for objects. */
	readonly text: string;
}
