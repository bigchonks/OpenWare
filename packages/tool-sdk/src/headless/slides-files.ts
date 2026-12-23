// Part A of the spec, presentation, files and slides (slides.workspace to slides.inspect): the
// fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.workspace
	interface SlidesState {
		/** What the status bar's Status reads, such as Slide 2 of 3 in Normal view. */
		readonly status: string;
	}

	// slides.workspace
	interface Slide {
		/** Its option's name in the thumbnail pane: its title's text, or Slide <n> when it has none. */
		readonly name: string;
	}

	// slides.sections
	interface SlidesState {
		/** The presentation's sections in order, as the thumbnail pane's headers show them; empty while it has none. */
		readonly sections: readonly SlidesSection[];
	}

	// slides.header-footer
	interface Slide {
		/** What its notes page shows of the Header and Footer dialog's Notes and Handouts tab. */
		readonly notesHeaderFooter: SlidesNotesHeaderFooter;
	}

	// slides.properties
	interface SlidesPresentation {
		/** The counts the Properties dialog's Statistics reads, for the presentation as it is now. */
		readonly statistics: SlidesStatistics;
	}

	// slides.protect
	interface SlidesPresentation {
		/** True while it is marked as final, as Mark as Final checks it: the Marked as Final bar shows above the slide editor. */
		readonly markedAsFinal: boolean;
	}
}

// slides.sections
/** A section, as its header in the thumbnail pane shows it. */
export interface SlidesSection {
	/** Its name, such as Default Section or Untitled Section. */
	readonly name: string;
	/** The positions of its slides, from 1, in order; empty for a section without slides. */
	readonly slides: readonly number[];
	/** True while it is collapsed in the thumbnail pane, showing only its header and its number of slides. */
	readonly collapsed: boolean;
}

// slides.header-footer
/** The text of each item a notes page shows from the Notes and Handouts tab; each is null while it is not shown. */
export interface SlidesNotesHeaderFooter {
	/** The header at the top left, such as Draft. */
	readonly header: string | null;
	/** The date and time at the top right, as it reads now. */
	readonly date: string | null;
	/** The footer at the bottom left. */
	readonly footer: string | null;
	/** The page number at the bottom right, its slide's number, such as 2. */
	readonly pageNumber: string | null;
}

// slides.properties
/** What the Properties dialog's Statistics counts. */
export interface SlidesStatistics {
	/** Every slide, hidden ones too. */
	readonly slides: number;
	/** The hidden slides. */
	readonly hiddenSlides: number;
	/** The slides whose speaker notes hold text. */
	readonly notes: number;
}

// slides.send-to
/** What file.send-to resolves with: the app that took the file, and the file itself. */
export interface SlidesSent {
	/** The id of the app that took the file, such as pdf-toolkit, or null when no app took it. */
	readonly app: string | null;
	/** The file's name, such as deck.pptx or deck.pdf. */
	readonly name: string;
	/** The file's bytes, as the app receives them. */
	readonly bytes: Uint8Array;
	/** Its number of slides for a presentation, or of pages for a PDF. */
	readonly count: number;
}

// slides.print
/** What file.print resolves with: the PDF that went to the printer. */
export interface SlidesPrinted {
	/** The PDF's name, such as deck.pdf. */
	readonly name: string;
	/** The PDF's bytes, as files.print takes them. */
	readonly bytes: Uint8Array;
	/** Its number of pages. */
	readonly pages: number;
}

// slides.inspect
/** What file.inspect resolves with: for each kind inspected, how many items it found; a kind not inspected is left out. */
export interface SlidesInspection {
	/** The comments on slides. */
	readonly comments?: number;
	/** The document properties and personal information found, such as the Author and comment authors' names: more than 0 when any holds text. */
	readonly properties?: number;
	/** The custom XML parts. */
	readonly customXml?: number;
	/** The objects hidden in the Selection pane. */
	readonly invisible?: number;
	/** The objects lying wholly outside the slide. */
	readonly offSlide?: number;
	/** The slides whose speaker notes hold text. */
	readonly notes?: number;
	/** The ink drawings on slides. */
	readonly ink?: number;
	/** The hidden slides. */
	readonly hiddenSlides?: number;
}
