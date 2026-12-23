import type { PressIn } from "./press.ts";

// Part J of the spec, review (press.word-count to press.restrict-formatting): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.word-count
	interface PressState {
		/** What the status bar's word count reads: <n> words, 1 word for one, or <n> of <N> words while text is selected, such as 1 of 44 words. It follows every edit and the last choice of Include textboxes, footnotes and endnotes. */
		readonly wordCount: string;
	}

	// press.spelling
	interface PressState {
		/** The spelling errors flagged now, in the order of the text, the body's with its tables first, without suggestions, which take long to work out for every word of a document: review.spelling and review.spelling-suggestions give those of one error. Empty when there are none, while Hide Spelling Errors is on and while Check spelling as you type is off. */
		readonly misspellings: readonly PressMisspelling[];
	}

	// press.proofing-language
	interface PressTextFormat {
		/** The proofing language, its own or the document's default, as the Language dialog lists it, such as English (United Kingdom); the tag, such as cy-GB, for a language the dialog has no name for. */
		readonly language: string;
	}

	// press.read-aloud
	interface PressState {
		/** What Read Aloud is reading, also while it is paused; null while nothing is being read. */
		readonly readAloud: PressReadAloud | null;
	}

	// press.accessibility
	interface PressState {
		/** The issues the Accessibility pane lists, in its order, checked again after every change; empty when it reads No accessibility issues found and while the pane is closed. */
		readonly accessibility: readonly PressAccessibilityIssue[];
	}

	// press.comments
	interface PressState {
		/** The comment threads, resolved and hidden ones too, in the order of the text they are on; empty when there are none. */
		readonly comments: readonly PressComment[];
	}

	// press.comments
	interface PressSelection {
		/** The number of the selected comment thread, which comment.post, comment.select, comment.next and comment.previous select; null while none is selected. */
		readonly comment: number | null;
	}

	// press.track-changes
	interface PressState {
		/** The tracked changes, hidden ones too, in document order; the same in every view, apart from the offsets, which are the view's. Empty when there are none. */
		readonly changes: readonly PressChange[];
		/** What the Mode box reads: Reviewing while changes are tracked, for everyone or as Just Mine. */
		readonly mode: "Editing" | "Reviewing" | "Viewing";
	}

	// press.markup, press.tracking-options
	interface PressState {
		/** What Display for Review and Show Markup are set to, also by Track Changes Options. */
		readonly markup: PressMarkup;
	}

	// press.reviewing-pane
	interface PressState {
		/** What the Reviewing pane shows; null while it is hidden. */
		readonly reviewingPane: PressReviewingPane | null;
	}

	// press.compare
	interface PressState {
		/** Which documents Show Source Documents shows beside the result of a comparison, as review.source-documents names them; Hide while none shows and in every other document. */
		readonly sourceDocuments: "Hide" | "Original" | "Revised" | "Both";
	}

	// press.restrict-editing
	interface PressState {
		/** The protection in force once review.start-protection has run or a protected file is opened; null while the document is not protected, also when only tracking is locked. */
		readonly protection: PressProtection | null;
	}
}

/** What review.word-count resolves with: what the Word Count dialog lists. */
export interface PressWordCount {
	readonly pages: number;
	readonly words: number;
	/** Characters (no spaces). */
	readonly characters: number;
	readonly charactersWithSpaces: number;
	readonly paragraphs: number;
	readonly lines: number;
}

/** A spelling error: an item of misspellings. */
export interface PressMisspelling {
	/** misspelt for a word not in the dictionary, repeated for the second of two like words. */
	readonly kind: "misspelt" | "repeated";
	/** The word as it stands in the text. */
	readonly word: string;
	/** Its paragraph and its offsets in it, as text.select takes them. */
	readonly paragraph: number;
	readonly start: number;
	readonly end: number;
	/** The text it is in, or null for the body. */
	readonly in: PressIn | null;
}

/** What review.spelling, review.next-misspelling and review.spelling-suggestions resolve with; the first two with null when no error is left. */
export interface PressSpellingError extends PressMisspelling {
	/** Up to five words to put in its place, the best first; empty when there are none and for a repeated word. */
	readonly suggestions: readonly string[];
}

/** The word Read Aloud is at. */
export interface PressReadAloud {
	/** False while the reading is paused. */
	readonly playing: boolean;
	/** The word being read, without the punctuation round it, its paragraph and its offsets in it. */
	readonly word: string;
	readonly paragraph: number;
	readonly start: number;
	readonly end: number;
	/** The text it is in, a table's cell for one, or null for the body. */
	readonly in: PressIn | null;
}

/** An issue the Accessibility pane lists: an item of accessibility, and of what review.check-accessibility and review.recheck resolve with. */
export interface PressAccessibilityIssue {
	/** Its place in the list, from 1, as review.select-issue and review.fix-issue take it. */
	readonly number: number;
	readonly level: "Error" | "Warning" | "Tip";
	/** Its kind as the pane names it, without the count, such as Missing alternative text. */
	readonly kind: string;
	/** What it is about, as the pane lists it: an object's name, Table <n>, a heading's text or the text of a run. */
	readonly item: string;
	/** The body paragraph it is in or its object is anchored to, from 1; for a table the paragraph after it, or the last one when none follows. */
	readonly paragraph: number;
}

/** A comment thread. */
export interface PressComment {
	/** Its place among the threads, from 1, as comment.reply counts them. */
	readonly number: number;
	/** Of its first comment: the name it was posted under, that person's initials, such as AL for Ana Lima, when it was posted, as an ISO 8601 date and time, and its text, paragraphs joined by "\n". */
	readonly author: string;
	readonly initials: string;
	readonly date: string;
	readonly text: string;
	readonly resolved: boolean;
	/** Its replies in the order posted. */
	readonly replies: readonly PressCommentReply[];
	/** The text it is on: the paragraph and offset it starts at, and the offset it ends at, in a later paragraph when it is on several. For one on an object, the object's anchor. */
	readonly paragraph: number;
	readonly start: number;
	readonly end: number;
	/** The text that paragraph is in, or null for the body. */
	readonly in: PressIn | null;
	/** The name of the object it is on, or null for one on text. */
	readonly object: string | null;
}

/** A reply in a comment thread, with the fields of PressComment. */
export interface PressCommentReply {
	readonly author: string;
	readonly initials: string;
	readonly date: string;
	readonly text: string;
}

/** What a tracked change did, as the spec names the kinds. */
export type PressChangeKind =
	| "Inserted"
	| "Deleted"
	| "Formatted"
	| "Moved from"
	| "Moved to"
	| "Inserted row"
	| "Deleted row"
	| "Inserted cells"
	| "Deleted cells";

/** A tracked change. Adjoining text of one kind and one author is one change. */
export interface PressChange {
	/** Its place among the changes, from 1, as tracking.accept takes it. */
	readonly number: number;
	readonly kind: PressChangeKind;
	readonly author: string;
	/** When it was made, as an ISO 8601 date and time. */
	readonly date: string;
	/** The text inserted, deleted, moved or formatted: a paragraph mark is "\n" and an object "\uFFFC", also a floating one. A row's is its cells' text, joined by "\t". */
	readonly text: string;
	/** The new formatting of a Formatted change, such as Font: Bold, Italic, Centred or Table formatted; empty for the other kinds. */
	readonly description: string;
	/** The paragraph and offset it starts at, and the offset it ends at, in a later paragraph when its text holds a "\n": one of a paragraph's mark alone starts at that paragraph's end and ends at 0. In a view that leaves its text out both are the place it would stand. */
	readonly paragraph: number;
	readonly start: number;
	readonly end: number;
	/** The text that paragraph is in, the row's first cell for a row, or null for the body. */
	readonly in: PressIn | null;
	/** False while Show Markup hides its kind or its author; the view chosen does not change it. */
	readonly shown: boolean;
}

/** The choices of Display for Review and Show Markup. */
export interface PressMarkup {
	/** All Markup at first and whenever a document opens. */
	readonly view: "All Markup" | "Simple Markup" | "No Markup" | "Original";
	/** Whether Show Markup shows each kind; all true at first. */
	readonly comments: boolean;
	readonly ink: boolean;
	readonly insertionsDeletions: boolean;
	readonly formatting: boolean;
	/** Comments and formatting at first. */
	readonly balloons: "Revisions" | "Nothing" | "Comments and formatting";
}

/** The Reviewing pane, and what tracking.reviewing-pane resolves with. Hidden kinds and reviewers are left out. */
export interface PressReviewingPane {
	/** vertical in the side panel, horizontal under the document. */
	readonly as: "vertical" | "horizontal";
	/** The number of revisions it reads: the sum of the five counts below. */
	readonly total: number;
	/** The insertions and deletions, those of rows and cells among them. */
	readonly insertions: number;
	readonly deletions: number;
	/** The moves, the two halves of one counted once. */
	readonly moves: number;
	readonly formatting: number;
	/** The comments, each reply counted as one. */
	readonly comments: number;
	/** Its list, in document order; a reply follows its thread's first comment. */
	readonly entries: readonly PressRevision[];
}

/** An item of the Reviewing pane's list. */
export interface PressRevision {
	/** A change's kind, or Commented for a comment or a reply. */
	readonly kind: PressChangeKind | "Commented";
	readonly author: string;
	/** An ISO 8601 date and time. */
	readonly date: string;
	/** The change's text, or the comment's or the reply's own. */
	readonly text: string;
	/** The change's number in changes; null for a comment or a reply. */
	readonly change: number | null;
	/** The number of the comment thread; null for a change. */
	readonly comment: number | null;
	/** The reply's number in its thread, from 1; null for a change and for a thread's first comment. */
	readonly reply: number | null;
}

/** The protection in force. */
export interface PressProtection {
	/** The only editing allowed, as Type of editing names it; null when only formatting is restricted. */
	readonly type:
		| "Tracked changes"
		| "Comments"
		| "Filling in forms"
		| "No changes (Read-only)"
		| null;
	/** Whether formatting is limited to a selection of styles. */
	readonly formatting: boolean;
	/** Whether a password is needed to stop it. */
	readonly password: boolean;
}
