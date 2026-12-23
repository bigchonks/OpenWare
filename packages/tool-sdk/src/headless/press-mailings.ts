// Part K of the spec, mailings (press.mail-merge to press.labels): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.mail-merge, press.recipients, press.merge-preview, press.merge-finish
	interface PressState {
		/**
		 * The mail merge the document is the main document of; null while it is none and the Mail
		 * Merge pane is closed. A document that mail.finish-document or mail.labels makes is none.
		 */
		readonly mailMerge: PressMailMerge | null;
	}

	// press.merge-finish
	interface PressSaveOptions {
		/** With format pdf: the records to merge, as Merge to PDF's Export does. The file is the merged document's PDF, and the main document stays open. Left out, the document itself is written. */
		readonly merge?: PressMergeRecords;
	}
}

/** A merge as the Mailings menu and the Mail Merge pane show it. */
export interface PressMailMerge {
	/** What Start Mail Merge checks; Normal Document while only the pane is open and no type is chosen yet. */
	readonly type: "Letters" | "Envelopes" | "Labels" | "Directory" | "Normal Document";
	/** The name of the file the recipients were read from, such as people.csv, or New List for a list typed in; null while there are no recipients. */
	readonly source: string | null;
	/** The names of the list's fields in their order, as its first row or Customise Columns gives them; empty while there are no recipients. */
	readonly fields: readonly string[];
	/** Every recipient in the list's own order, whatever is ticked, sorted or filtered; empty while there are none. */
	readonly recipients: readonly PressRecipient[];
	/** The records: the numbers of the recipients who get the mailing, ticked and matching the filter, in the sorted order. Record 1 is the first of them. Empty while there are none. */
	readonly records: readonly number[];
	/** The current record, whose data Preview Results shows: its place in `records`, from 1, and 1 after the recipients are read; null while there are no records. */
	readonly record: number | null;
	/** Whether Preview Results shows the record's data in place of the fields' names. */
	readonly preview: boolean;
	/** Whether Highlight Merge Fields is on. */
	readonly highlight: boolean;
	/** The step the Mail Merge pane is at, from 1 to 6; while it is closed the one it was at last, 1 before it first opened. */
	readonly step: number;
}

export interface PressRecipient {
	/** Its place in the list's own order, from 1, which sorting does not change. */
	readonly number: number;
	/** Whether its checkbox in Mail Merge Recipients is ticked; a filter does not change it. */
	readonly included: boolean;
	/** Its data keyed by field name: every field of the list, an empty one as "". */
	readonly values: Readonly<Record<string, string>>;
}

/** Which records to merge, as the arguments of mail.finish-document name them, each with the same default. */
export interface PressMergeRecords {
	readonly records?: "All" | "Current record" | "From";
	readonly from?: number;
	readonly to?: number;
	readonly answers?: readonly string[];
}

/** What mail.select-recipients resolves with: the names of the fields and the number of recipients read. */
export interface PressRecipientList {
	readonly fields: readonly string[];
	readonly recipients: number;
}

/** What mail.finish-document resolves with: the new document's name, such as Letters1, and the number of recipients merged, skipped ones not counted. */
export interface PressMergedDocument {
	readonly name: string;
	readonly copies: number;
}
