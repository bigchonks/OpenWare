// Part B of the spec, text (slides.text to slides.autocorrect): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.font, slides.font-dialog, slides.highlight, slides.paragraph, slides.bullets, slides.symbols
	interface SlidesState {
		/**
		 * What the Font toolbar's boxes show for the selected text, or all the text of the selected
		 * objects when no text is selected: the Font box's font as it names it, such as Liberation
		 * Serif, and the Font Size box's size in points. The font is "" and the size null where the
		 * text holds several, and while no object is selected and no text is edited.
		 */
		readonly fontBoxes: { readonly font: string; readonly size: number | null };
		/**
		 * The toggles that read as pressed for the selection now, by name: the Font and Paragraph
		 * toolbars' buttons (Bold, Italic, Underline, Strikethrough, Align Left, Centre, Align Right,
		 * Justify, Bullets and Numbering) and the checked menuitemcheckbox items of Format > Text
		 * (Superscript, Subscript and Text Shadow besides the toolbar's). Each name is listed once;
		 * empty while no object is selected and no text is edited.
		 */
		readonly pressed: readonly string[];
		/** The Symbol dialog's Recently used symbols, newest first and at most 20, each as the character itself, such as €; empty before any symbol is inserted. */
		readonly recentSymbols: readonly string[];
	}

	// slides.replace-fonts
	interface SlidesPresentation {
		/**
		 * The fonts the presentation uses, as the Replace Font dialog's Replace box lists them: in
		 * alphabetical order, each named as the Font box names it, such as Inter or Liberation Serif.
		 * A font text takes from the theme counts once, by its own name.
		 */
		readonly fonts: readonly string[];
	}

	// slides.text
	interface SlideObject {
		/** The prompt an empty placeholder shows in the slide editor, such as Click to add title; null while it holds text and for an object that is no placeholder. */
		readonly prompt: string | null;
	}

	// slides.text-layout
	interface SlidesText {
		/** The space between the object's edges and its text in points, as the Format Shape pane's Text Box section shows it: 7.2, 7.2, 3.6 and 3.6 for a shape that sets none. */
		readonly margins: {
			readonly left: number;
			readonly right: number;
			readonly top: number;
			readonly bottom: number;
		};
	}

	// slides.bullets
	interface SlidesParagraph {
		/** What its list draws before it: its number with the style's punctuation, such as 1) or C., or its bullet character, such as •; empty when it has neither. */
		readonly label: string;
	}
}

/** What edit.find resolves with: the match it selected. */
export interface SlidesFoundMatch {
	/** The position of the slide holding the match, from 1. */
	readonly slide: number;
	/** The name of the object whose text holds the match, or notes for the slide's speaker notes. */
	readonly object: string;
	/** The match's first offset in that text, from 0, its paragraphs joined by one "\n", as text.select counts. */
	readonly start: number;
	/** The offset just after the match's last character. */
	readonly end: number;
}
