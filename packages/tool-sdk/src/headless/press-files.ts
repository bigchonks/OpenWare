// Part A of the spec, files (press.workspace to press.languages): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.options
	interface PressState {
		/** Press's options as the Options dialog shows them, keyed as file.options takes them; hideSpellingErrors is the open document's. */
		readonly options: PressOptions;
	}

	// press.protect-file
	interface PressState {
		/** The name of the encrypted file the Password dialog asks the password of, such as locked.docx; null while no file waits for one. */
		readonly waitingForPassword: string | null;
	}

	// press.protect-file
	interface PressDocument {
		/** True while it is marked as final, as File > Protect Document > Mark as Final checks it; Edit Anyway makes it false. */
		readonly markedAsFinal: boolean;
		/** True while it is read-only because it was opened with Always Open Read-only set; false after Edit Anyway, and for a document that is only marked as final. */
		readonly readOnly: boolean;
		/** True while the file opens read-only, as File > Protect Document > Always Open Read-only checks it; Edit Anyway leaves it as it is. */
		readonly alwaysReadOnly: boolean;
	}

	// press.export-pdf
	interface PressSaveOptions {
		/** For pdf: the pages to export, all by default. */
		readonly range?: PressPageRange;
		/** For pdf with the range pages: numbers and ranges such as 1, 3, 5-12 or p1s2. */
		readonly pages?: string;
		/** For pdf: all pages of the range, the default, or only the odd or the even ones. */
		readonly parity?: "all" | "odd" | "even";
		/** For pdf: how many pages one sheet holds, 1 by default. */
		readonly perSheet?: 1 | 2 | 4 | 6 | 8 | 16;
		/** For pdf: Scale to paper size, none (No scaling) by default. */
		readonly paper?: PressPaper;
		/** For pdf: shows tracked changes and comments, true by default. */
		readonly markup?: boolean;
		/** For pdf: Create bookmarks using headings, false by default. */
		readonly bookmarks?: boolean;
		/** For pdf: Document properties, true by default. */
		readonly properties?: boolean;
		/** For pdf: Document structure tags for accessibility, true by default. */
		readonly tags?: boolean;
	}
}

// press.export-pdf, press.print

/** Which pages to print or export: all, current (the page the cursor is on), selection (the selected text alone) or pages (those named). */
export type PressPageRange = "all" | "current" | "selection" | "pages";

/** A paper size to scale the pages to, or none to keep each page's own. */
export type PressPaper = "none" | "A3" | "A4" | "A5" | "Letter" | "Legal" | "Executive";

/** What file.print resolves with: the PDF that went to the printer. */
export interface PressPrinted {
	/** The PDF's name, such as report.pdf. */
	readonly name: string;
	/** The PDF's bytes, as files.print takes them. */
	readonly bytes: Uint8Array;
	/** Its number of sheets, which are the PDF's pages. */
	readonly pages: number;
}

// press.send-to

/** What file.send-to resolves with: the app that took the file, and the file itself. */
export interface PressSent {
	/** The id of the app that took the file, such as pdf-toolkit, or null when no app took it. */
	readonly app: string | null;
	/** The file's name, such as report.docx or report.pdf. */
	readonly name: string;
	/** The file's bytes, as the app receives them. */
	readonly bytes: Uint8Array;
	/** The document's number of pages, or the PDF's. */
	readonly pages: number;
}

// press.properties

/** What file.statistics resolves with: the counts and dates the Properties dialog's Statistics reads. */
export interface PressStatistics {
	readonly pages: number;
	/** The body's words, parted by white space. */
	readonly words: number;
	/** The body's characters without spaces. */
	readonly characters: number;
	readonly charactersWithSpaces: number;
	/** The paragraphs that hold text. */
	readonly paragraphs: number;
	readonly lines: number;
	/** The total editing time in whole minutes, 0 for a new document. */
	readonly editingMinutes: number;
	/** When it was created and last saved, as ISO dates; null when the file does not say, or it was never saved. */
	readonly created: string | null;
	readonly modified: string | null;
	/** Who saved it last, or null when the file does not say. */
	readonly lastModifiedBy: string | null;
	/** The bytes of the file last opened or saved, or null for a document never saved. */
	readonly size: number | null;
}

// press.inspect

/** What file.inspect resolves with: for each kind inspected, how many items it found, 0 when none; a kind not inspected is left out. */
export interface PressInspection {
	/** The comments, their replies and the tracked changes, each counting one. */
	readonly comments?: number;
	/** The properties with text and the authors named: more than 0 when there is any. */
	readonly properties?: number;
	/** The task pane add-ins the file names. */
	readonly addIns?: number;
	/** The embedded objects and workbooks, a chart's own workbook left out. */
	readonly embedded?: number;
	/** The macros, legacy form fields and controls kept from the file. */
	readonly macros?: number;
	/** The ink drawings. */
	readonly ink?: number;
	/** The headings whose text is collapsed. */
	readonly collapsed?: number;
	/** The custom XML parts, their property parts left out. */
	readonly customXml?: number;
	/** The headers, footers and watermarks, those without content left out. */
	readonly headers?: number;
	/** The objects hidden in the Selection pane. */
	readonly invisible?: number;
	/** The unbroken stretches of text formatted as hidden. */
	readonly hiddenText?: number;
}

// press.options

export type PressPasteOption = "Keep Source Formatting" | "Merge Formatting" | "Keep Text Only";

/** The options of file.options, which says what each one does. */
export interface PressOptions {
	/** The user name in use: the one typed, or Openware's name for the person, Guest in a headless session. */
	readonly userName: string;
	/** The initials in use: those typed, or the first letters of the user name's words. */
	readonly initials: string;
	readonly unit: "Inches" | "Centimetres" | "Millimetres" | "Points" | "Picas";
	readonly showWhiteSpace: boolean;
	readonly showHighlight: boolean;
	readonly showTabs: boolean;
	readonly showSpaces: boolean;
	readonly showParagraphMarks: boolean;
	readonly showHiddenText: boolean;
	readonly showOptionalHyphens: boolean;
	readonly showObjectAnchors: boolean;
	readonly exportDrawings: boolean;
	readonly exportBackground: boolean;
	readonly exportHiddenText: boolean;
	readonly exportUpdateFields: boolean;
	readonly checkSpelling: boolean;
	readonly ignoreUppercase: boolean;
	readonly ignoreNumbers: boolean;
	readonly ignoreAddresses: boolean;
	readonly flagRepeated: boolean;
	readonly mainDictionaryOnly: boolean;
	/** The open document's own, saved in its file; false for a new one. */
	readonly hideSpellingErrors: boolean;
	readonly typingReplaces: boolean;
	readonly selectWholeWord: boolean;
	readonly smartParagraph: boolean;
	readonly dragAndDrop: boolean;
	readonly ctrlClickLinks: boolean;
	readonly overtype: boolean;
	readonly insertKeyOvertype: boolean;
	readonly clickAndType: boolean;
	readonly normalForLists: boolean;
	readonly pasteWithin: PressPasteOption;
	readonly pasteBetween: PressPasteOption;
	readonly pasteConflict: PressPasteOption | "Use Destination Styles";
	readonly pasteOther: PressPasteOption;
	readonly pastePictures:
		| "In line with text"
		| "Square"
		| "Tight"
		| "Behind text"
		| "In front of text"
		| "Through"
		| "Top and bottom";
	readonly pasteKeepLists: boolean;
	readonly insertKeyPaste: boolean;
	readonly pasteButton: boolean;
	readonly smartCutPaste: boolean;
	readonly showBookmarks: boolean;
	readonly fieldShading: "Never" | "Always" | "When selected";
}

// press.shortcut-help

/** A shortcut the Keyboard Shortcuts dialog lists. The help commands resolve with a list of them, in the order the dialog shows; a command with two shortcuts has an entry for each. */
export interface PressShortcut {
	/** One set of keys, as its menu item shows it, joined by + without spaces, such as Ctrl+Alt+M. */
	readonly keys: string;
	/** What it does, named as its menu item, such as Comment or Select All. */
	readonly action: string;
}

// press.search

/** A menu item the Search dialog lists. help.search-commands resolves with a list of them, in menu bar order, empty when nothing matches. */
export interface PressCommandResult {
	/** The menu item's name, such as Select All. */
	readonly name: string;
	/** The menus that lead to it, such as Edit > Select, or Edit alone. */
	readonly menu: string;
	/** Its shortcut as the menu shows it, such as Ctrl+A, or null when it has none. */
	readonly shortcut: string | null;
	/** False while the menu item is disabled. */
	readonly enabled: boolean;
}
