// Part H of the spec, undo, clipboard, export, comments, accessibility and help (slides.undo to
// slides.search): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.undo
	interface SlidesState {
		/** The undo history, as the Edit menu, Quick Access and the Undo list show it. */
		readonly history: SlidesHistory;
	}

	// slides.format-painter
	interface SlidesState {
		/**
		 * The Format Painter: off; once while Edit > Format Painter is checked, until the next object
		 * clicked or text selected takes the formatting; locked after Lock Format Painter, until it
		 * runs again or Escape is pressed.
		 */
		readonly painter: "off" | "once" | "locked";
	}

	// slides.accessibility
	interface SlidesState {
		/** What the status bar's Accessibility button reads: Accessibility: Good to go, or Accessibility: Investigate while the check finds an Error or a Warning. */
		readonly accessibility: string;
	}

	// slides.comments
	interface Slide {
		/** Its comment threads in the order they were posted, as the Comments pane lists them; empty when it has none. */
		readonly comments: readonly SlidesComment[];
	}

	// slides.comments
	interface SlidesSelection {
		/** The selected comment thread: its number among the current slide's threads, from 1, as comment.reply counts them; null while no thread is selected. */
		readonly comment: number | null;
	}

	// slides.alt-text
	interface SlideObject {
		/** Its alternative text, as the Alt Text box shows it and p:cNvPr's descr saves it; empty when it has none. */
		readonly altText: string;
		/** True while it is marked as decorative (Mark as decorative ticked). */
		readonly decorative: boolean;
	}

	// slides.export-pdf, slides.export-images, slides.export-gif: the options of the export dialogs,
	// named as the spec's control notes name them in parentheses. Each applies to its format only.
	interface SlidesSaveOptions {
		/** Export to PDF's Range: all, the default; current, the current slide; selection, the slides selected in the thumbnail pane; slides, from `from` to `to`. */
		readonly range?: "all" | "current" | "selection" | "slides";
		/** The first slide for range slides, from 1; 1 by default. */
		readonly from?: number;
		/** The last slide for range slides; the last slide by default. */
		readonly to?: number;
		/** Publish what: slides, the default, handouts, notes (Notes pages) or outline (Outline view). */
		readonly what?: "slides" | "handouts" | "notes" | "outline";
		/** Slides per page for handouts: 1, 2, 3, 4, 6, the default, or 9. */
		readonly perPage?: 1 | 2 | 3 | 4 | 6 | 9;
		/** The handout order for 4 or more per page: horizontal, the default, or vertical. */
		readonly order?: "horizontal" | "vertical";
		/** Frame slides; false by default. */
		readonly frame?: boolean;
		/** Include hidden slides; false by default, which leaves hidden slides out. */
		readonly hidden?: boolean;
		/** Include comments: a page listing each slide's threads after it; false by default. */
		readonly comments?: boolean;
		/** Document properties written into the PDF's document information; true by default. */
		readonly properties?: boolean;
		/** Document structure tags for accessibility, a tagged PDF; true by default. */
		readonly tags?: boolean;
		/** Export to PNG's and Export to JPEG's slides: all, the default, one picture per slide in a ZIP; current, the current slide alone (Just This One). */
		readonly slides?: "all" | "current";
		/** The picture's width in pixels; the slide's width at 96 dpi by default. Given alone, the height follows in proportion. */
		readonly width?: number;
		/** The picture's height in pixels; the slide's height at 96 dpi by default. Given alone, the width follows in proportion. */
		readonly height?: number;
		/** GIF Quality: extra-large, large, medium, the default, or small: 1080, 720, 480 or 240 px high. */
		readonly quality?: "extra-large" | "large" | "medium" | "small";
		/** Make background transparent; false by default. */
		readonly transparent?: boolean;
		/** Seconds to spend on each slide, to a hundredth; 1 by default. */
		readonly seconds?: number;
		/** First slide in export range, from 1; 1 by default. */
		readonly first?: number;
		/** Last slide in export range; the last slide by default. */
		readonly last?: number;
	}
}

/** The undo history. */
export interface SlidesHistory {
	/** The Undo list: one name per change that can be undone, newest first, named after its command as the list shows it, such as Duplicate or Delete; empty with nothing to undo. */
	readonly undo: readonly string[];
	/** What the Edit menu's first item reads: Undo and the last change, such as Undo Duplicate, or Undo alone with nothing to undo. */
	readonly undoItem: string;
	/** What the Edit menu's second item reads: Redo and the change undone last, such as Redo Duplicate; Repeat and the last change, such as Repeat Duplicate, while nothing can be redone; Redo alone with neither. */
	readonly redoItem: string;
}

/** A comment thread on a slide. */
export interface SlidesComment {
	/** The name its first comment was posted under, such as Guest. */
	readonly author: string;
	/** Its first comment's text. */
	readonly text: string;
	/** The name of the object it is anchored to, or null for a thread on the slide itself. */
	readonly anchor: string | null;
	/** True while it is resolved (marked Resolved, collapsed and dimmed); false while it is open. */
	readonly resolved: boolean;
	/** Its replies in the order posted. */
	readonly replies: readonly SlidesCommentReply[];
}

/** A reply in a comment thread. */
export interface SlidesCommentReply {
	readonly author: string;
	readonly text: string;
}

/** What review.check-accessibility and review.recheck resolve with: what the Accessibility pane lists. */
export interface SlidesAccessibilityReport {
	/** One per item of Inspection Results, Errors first, then Warnings, then Tips; empty when it reads No accessibility issues found. */
	readonly issues: readonly SlidesAccessibilityIssue[];
}

/** One item of the Accessibility pane's Inspection Results, such as Circle (Slide 3) under Missing alternative text. */
export interface SlidesAccessibilityIssue {
	/** Its kind as the pane names it without the count, such as Missing alternative text or Check reading order. */
	readonly kind: string;
	readonly severity: "Error" | "Warning" | "Tip";
	/** The position of its slide, from 1. */
	readonly slide: number;
	/** The name of the object it is about, or null for an issue about the slide, such as Missing slide title. */
	readonly object: string | null;
}

/** What help.keyboard-shortcuts, help.shortcuts-category and help.search-shortcuts resolve with: what the Keyboard Shortcuts dialog shows. */
export interface SlidesShortcutList {
	/** The category chosen in Categories, such as Frequently used; it stays chosen while a search lists matches from every category. */
	readonly category: string;
	/** The Shortcuts list's items in order: a command with two shortcuts, such as Redo's Ctrl+Y and F4, has an item for each. */
	readonly shortcuts: readonly SlidesShortcut[];
}

/** One item of the Keyboard Shortcuts dialog's list. */
export interface SlidesShortcut {
	/** What it does, as the list names it, such as New Comment. */
	readonly action: string;
	/** Its keys as the spec and the menu item write them, such as Ctrl+Alt+M. */
	readonly keys: string;
}

/** What help.search-commands resolves with: what the Search dialog's Results list. */
export interface SlidesCommandResults {
	/** The matching menu items in menu bar order; empty when the list reads No results. */
	readonly results: readonly SlidesCommandResult[];
}

/** One result of Help > Search: a menu item. */
export interface SlidesCommandResult {
	/** The menu item's name as the list shows it, such as Duplicate, or Undo while it is disabled. */
	readonly name: string;
	/** Its menu path, the menu bar button and each submenu down to the item, joined by " > ", such as Edit or Review > Delete. */
	readonly menu: string;
	/** The shortcut the menu item shows beside its name, such as Ctrl+D, or null when it has none. */
	readonly shortcut: string | null;
	/** False while the menu item is disabled. */
	readonly enabled: boolean;
}
