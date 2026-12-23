// Part F of the spec, themes, masters, views, notes and zoom (slides.themes to slides.greyscale): the fields its criteria read, added to the core's interfaces in the block below.
// The menu bar's menus are the core's SlidesState.menus, and the sections Slide Sorter shows are part A's SlidesState.sections.
declare module "./slides.ts" {
	// slides.theme-schemes
	interface SlidesState {
		/** The custom colour schemes Design > Colours lists under Custom, by name, in the order they were saved; empty before any is saved. */
		readonly customColourSchemes: readonly string[];
		/** The custom font schemes Design > Fonts lists under Custom, by name, in the order they were saved; empty before any is saved. */
		readonly customFontSchemes: readonly string[];
	}

	// slides.theme-schemes
	interface SlidesTheme {
		/** The name of its colour scheme (a:clrScheme), as Design > Colours checks it: the theme's own name for a built-in theme, Harbor after Design > Colours > Harbor, or a custom scheme's name. */
		readonly colourScheme: string;
		/** The name of its effect scheme (a:fmtScheme), as Design > Effects checks it, such as Flat or Glow. */
		readonly effects: string;
	}

	// slides.slide-master, slides.background-styles
	interface SlidesMaster {
		/** Its name, as Slide Master view's thumbnail pane names it before Slide Master: its theme's name at first, such as Openware, or Custom Design for one added with Insert Slide Master. */
		readonly name: string;
		/** True while it is preserved, as the Slide Master menu's Preserve checks it. */
		readonly preserved: boolean;
		/** The background style its background is, 1 to 12, as Design > Background Styles checks it for the current slide's master; null while its background is no style, such as a colour of its own. */
		readonly backgroundStyle: number | null;
	}

	// slides.master-layouts
	interface SlidesLayout {
		/** The names of its slide master's objects other than placeholders that it shows behind its own; empty while its Hide Background Graphics is checked. */
		readonly graphics: readonly string[];
	}

	// slides.background, slides.background-styles, slides.slide-master, slides.other-masters
	interface Slide {
		/** The background it shows, its own or else its layout's or slide master's: its kind and, for a solid one, its colour as drawn through the slide's theme and colour map, such as #FFFFFF. */
		readonly background: SlidesFill;
		/** The names of the objects other than placeholders of its slide master, then of its layout, that it shows behind its own objects; empty while Hide background graphics is checked for it. */
		readonly graphics: readonly string[];
		/** The placeholders of its notes page as Notes Page view shows them, such as slide-image and body; null while it has no notes page. A slide without one gets one from the notes master when Notes Page view first shows it or it is given notes. */
		readonly notesPage: readonly SlidesPagePlaceholder[] | null;
	}

	// slides.slide-master
	interface SlidesState {
		/** In Slide Master view, the thumbnail pane's options in order: each slide master, named after it with Slide Master, such as Openware Slide Master, followed by its layouts, each named after it with Layout, such as Title Only Layout. Empty in the other views. */
		readonly masterThumbnails: readonly string[];
		/** In Slide Master view, what is selected in the thumbnail pane, as master.select selects it; null in the other views. */
		readonly masterSelection: SlidesMasterSelection | null;
	}

	// slides.other-masters
	interface SlidesPresentation {
		/** The orientation of its notes and handout pages, as Notes Page Orientation and Handout Orientation check it: portrait for 540 x 720 pt, landscape for 720 x 540 pt. */
		readonly notesOrientation: "portrait" | "landscape";
		/** The handout master, as Handout Master view shows it. */
		readonly handoutMaster: SlidesHandoutMaster;
		/** The notes master, as Notes Master view shows it. */
		readonly notesMaster: SlidesNotesMaster;
	}

	// slides.views, slides.panes, slides.notes, slides.slide-sorter
	interface SlidesState {
		/** The parts of the window that show now, in any order, such as thumbnails, slide-editor and notes in Normal view, or slide-sorter in place of those three in Slide Sorter. */
		readonly shown: readonly SlidesWindowPart[];
		/** The part of the window holding the keyboard focus, as view.next-pane and view.previous-pane move it. */
		readonly focus: SlidesWindowPart;
		/** The sizes of the thumbnail pane, the slide editor and the notes pane, in pixels as the window lays them out. */
		readonly paneSizes: SlidesPaneSizes;
		/** The prompt the notes pane shows over its empty text: Click to add notes while the current slide has no notes; empty while it has notes. */
		readonly notesPrompt: string;
	}

	// slides.outline-view
	interface SlidesState {
		/** The Outline as Outline View shows it, one entry per slide in order, whatever the view. */
		readonly outline: readonly SlidesOutlineSlide[];
	}

	// slides.zoom, slides.slide-sorter
	interface SlidesState {
		/** The current view's zoom, as Zoom level and the Zoom slider show it. Each view keeps its own. */
		readonly zoom: SlidesViewZoom;
	}

	// slides.ruler-grid
	interface SlidesState {
		/** True while the horizontal and vertical rulers show, as View > Ruler checks it. */
		readonly ruler: boolean;
		/** True while the grid shows over the slide editor, as View > Gridlines checks it. */
		readonly gridlines: boolean;
		/** True while the drawing guides show, as View > Guides checks it. */
		readonly guides: boolean;
	}

	// slides.ruler-grid
	interface SlidesPresentation {
		/** Its drawing guides, shown or not, in the order they were added; empty while it has none. */
		readonly drawingGuides: readonly SlidesGuide[];
	}

	// slides.greyscale
	interface SlidesState {
		/** How the slide editor and thumbnails draw the slides, as View > Colour, Greyscale and Black and White check it. */
		readonly colourMode: "colour" | "greyscale" | "black-and-white";
	}

	// slides.greyscale
	interface SlideObject {
		/** How it is drawn in Greyscale and Black and White views, as object.greyscale-setting names it; automatic until one is chosen. */
		readonly greyscale: SlidesGreyscaleSetting;
	}
}

/** A part of the window, as view.next-pane moves the focus among them. */
export type SlidesWindowPart =
	| "menu-bar"
	| "toolbar-row"
	| "thumbnails"
	| "outline"
	| "slide-editor"
	| "notes"
	| "slide-sorter"
	| "reading-view"
	| "task-pane"
	| "status-bar";

/** The sizes view.pane-size and view.reset-panes set, in pixels; each is 0 while its part does not show. */
export interface SlidesPaneSizes {
	/** The thumbnail pane's width. */
	readonly thumbnails: number;
	/** The slide editor's width. */
	readonly editor: number;
	/** The notes pane's height. */
	readonly notes: number;
}

/** What Slide Master view's thumbnail pane selects. */
export interface SlidesMasterSelection {
	/** The position of the selected slide master, or of the selected layout's master, in presentation.masters, from 1. */
	readonly master: number;
	/** The selected layout's name, such as Title Only; null while the slide master itself is selected. */
	readonly layout: string | null;
}

/** A placeholder of the handout master, the notes master or a notes page, as master.placeholder names it. */
export type SlidesPagePlaceholder =
	| "header"
	| "date"
	| "footer"
	| "page-number"
	| "slide-image"
	| "body";

export interface SlidesHandoutMaster {
	/** The slide frames each handout page holds, 1, 2, 3, 4, 6 or 9, or outline for Slide Outline, as Slides Per Page checks it; 6 for a new presentation. */
	readonly slidesPerPage: number | "outline";
	/** The placeholders it holds, as the Handout Master menu checks them: header, date, footer and page-number for a new presentation. */
	readonly placeholders: readonly SlidesPagePlaceholder[];
}

export interface SlidesNotesMaster {
	/** The placeholders it holds, as the Notes Master menu checks them: all six for a new presentation. */
	readonly placeholders: readonly SlidesPagePlaceholder[];
}

/** A slide as the Outline shows it. */
export interface SlidesOutlineSlide {
	/** Its title's text, beside its number and slide icon; empty when it has none. */
	readonly title: string;
	/** The paragraphs of its subtitle, body and content placeholders below the title, in order; none while it is collapsed. Text of other objects is not shown. */
	readonly body: readonly SlidesOutlineLine[];
	/** True while it is collapsed, showing its title alone. */
	readonly collapsed: boolean;
}

export interface SlidesOutlineLine {
	readonly text: string;
	/** Its list level, from 1. */
	readonly level: number;
}

/** A view's zoom. */
export interface SlidesViewZoom {
	/** The zoom in per cent, from 10 to 400, as Zoom level reads it, such as 66; while the view fits, the per cent fitting gives. */
	readonly percent: number;
	/** True while the view fits the slide, or the page, to the window, as a presentation opens; false once a per cent is set. */
	readonly fit: boolean;
}

/** A drawing guide. */
export interface SlidesGuide {
	readonly orientation: "vertical" | "horizontal";
	/** Its position in points from the slide's left edge for a vertical guide, or top edge for a horizontal one. */
	readonly position: number;
}

/** How an object is drawn in Greyscale and Black and White views, as object.greyscale-setting names it. */
export type SlidesGreyscaleSetting =
	| "automatic"
	| "greyscale"
	| "light-greyscale"
	| "inverse-greyscale"
	| "grey-with-white-fill"
	| "black-with-greyscale-fill"
	| "black-with-white-fill"
	| "black"
	| "white"
	| "dont-show";
