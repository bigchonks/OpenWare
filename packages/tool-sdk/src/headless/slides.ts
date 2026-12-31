/**
 * Slides' state, which its headless session's state() returns. Lengths are points (72 per inch)
 * from the slide's top-left corner, angles degrees clockwise, font sizes points, times seconds and
 * colours #RRGGBB in upper case, as the spec (product/spec/slides.yaml) writes them.
 *
 * Command ids are `<area>.<action>`, as the spec lists them. Slides are addressed by position from
 * 1 and objects by name, as the Selection pane shows them; a command acts on the selection, which
 * tests make with slide.select, object.select, text.edit and text.select first. open() is File >
 * Open; save() writes the presentation as File > Save does, or another file the spec's save
 * options name (a template, a show, a PDF, pictures).
 *
 * A problem, such as a file that cannot be read, rejects the call with the text the interface's
 * alert shows, changes nothing, and `problem` holds that text until the next call. A command whose
 * control is disabled now is listed in `disabled`, and running it changes nothing. A command whose
 * interface first asks a question, such as Save changes?, takes the answer as an arg; without it,
 * it changes nothing and rejects with the question.
 *
 * A session with nothing to restore starts with no presentation: an empty name, no slide masters
 * and no slides. file.new then makes Presentation1, as the spec's "a new presentation" is.
 *
 * The core below is what every part of the spec reads. Each part adds the fields its features need
 * in its own file, by module augmentation of these interfaces (see the files exported at the end).
 */

export interface SlidesState {
	readonly presentation: SlidesPresentation;
	/** The slides in order. */
	readonly slides: readonly Slide[];
	/** The position of the current slide, the one the slide editor shows, from 1; null when there are no slides. */
	readonly current: number | null;
	readonly selection: SlidesSelection;
	/** The other people who can change the presentation and have it open now, in no particular order; empty while nobody does. */
	readonly others: readonly SlidesOther[];
	/** The view the View menu checks. Slide Master, Handout Master and Notes Master are the master views. */
	readonly view: SlidesView;
	/** The ids of the commands whose controls are disabled now, such as text.bold while nothing is selected. */
	readonly disabled: readonly string[];
	/** The problem an alert shows now, such as a file that cannot be opened, or null when none does. */
	readonly problem: string | null;
	/** The open task pane's name, as the side panel's header names it, such as Format Shape, Selection, Animation Pane or Comments; null while none is open. */
	readonly taskPane: string | null;
	/** The open task pane's selected tab, such as Shape Options or Text Options in Format Shape; null for a pane without tabs, or while none is open. */
	readonly taskPaneTab: string | null;
	/**
	 * The menu bar's buttons in order, as they are named, contextual and view menus included: the
	 * view's own menu while Slide Master, Handout Master, Notes Master, Greyscale or Black and White
	 * view shows, then File to View, then the contextual menus showing now (such as Picture while a
	 * picture is selected, or Table while the cursor is in a table), then Help.
	 */
	readonly menus: readonly string[];
}

export type SlidesView =
	| "normal"
	| "outline"
	| "slide-sorter"
	| "notes-page"
	| "reading"
	| "slide-master"
	| "handout-master"
	| "notes-master";

export interface SlidesPresentation {
	/** The file it was opened from or last saved as, such as deck.pptx, or Presentation1 for a new one never saved; empty with none open. */
	readonly name: string;
	/** Every slide's width and height, 960 x 540 for Widescreen (16:9). */
	readonly size: { readonly width: number; readonly height: number };
	/** The slide masters in order, each with its theme and layouts. */
	readonly masters: readonly SlidesMaster[];
}

export interface SlidesMaster {
	readonly theme: SlidesTheme;
	/** Its placeholders and other objects, back to front. */
	readonly objects: readonly SlideObject[];
	/** Its layouts in order, eleven for a new presentation, from Title Slide to Vertical Title and Text. */
	readonly layouts: readonly SlidesLayout[];
}

export interface SlidesLayout {
	/** As the Layout menu lists it, such as Title Only. */
	readonly name: string;
	/** Its placeholders and other objects, back to front, each with the frame a slide's placeholder of its kind takes. */
	readonly objects: readonly SlideObject[];
}

export interface SlidesTheme {
	/** As Design > Themes names it, such as Openware or Harbor. */
	readonly name: string;
	readonly colours: SlidesThemeColours;
	/** The heading and body fonts, such as Inter. */
	readonly fonts: { readonly heading: string; readonly body: string };
}

/** The twelve theme colours as #RRGGBB, named as design.create-theme-colours names them. */
export interface SlidesThemeColours {
	readonly dark1: string;
	readonly light1: string;
	readonly dark2: string;
	readonly light2: string;
	readonly accent1: string;
	readonly accent2: string;
	readonly accent3: string;
	readonly accent4: string;
	readonly accent5: string;
	readonly accent6: string;
	readonly hyperlink: string;
	readonly followedHyperlink: string;
}

export interface Slide {
	/** The position of its slide master in presentation.masters, from 1. */
	readonly master: number;
	/** The name of its layout, such as Title and Content. */
	readonly layout: string;
	/** True while it is hidden from the slide show. */
	readonly hidden: boolean;
	/** The name of the section it is in, or null while the presentation has no sections. */
	readonly section: string | null;
	/** Its speaker notes as plain text, paragraphs joined by "\n"; empty when it has none. */
	readonly notes: string;
	/** Its objects back to front, in drawing order: the Selection pane lists them from the bottom. */
	readonly objects: readonly SlideObject[];
}

/** An object on a slide, layout or master: a shape, text box, placeholder, picture, group, table, chart and so on. */
export interface SlideObject {
	/** Its name, as the Selection pane and the slide editor name it, such as Title 1 or Rectangle 3. Names on a slide are unique. */
	readonly name: string;
	readonly kind: SlidesObjectKind;
	/** Its placeholder type as p:ph names it (title, ctrTitle, subTitle, body, obj for a content placeholder, pic, dt, ftr, sldNum and so on), or null for an object that is no placeholder. */
	readonly placeholder: string | null;
	/** Its frame as Size and Position show it, on the slide, whether it is in a group or not; a placeholder without a frame of its own shows its layout's. */
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** True while it is hidden in the Selection pane: the slide does not draw it. */
	readonly hidden: boolean;
	/** The fill it shows, its own or its shape style's. */
	readonly fill: SlidesFill;
	/** The outline it shows, its own or its shape style's. */
	readonly line: SlidesLine;
	/** Its text, or null for an object that cannot hold text, such as a picture. */
	readonly text: SlidesText | null;
	/** A group's objects back to front; empty for other objects. */
	readonly children: readonly SlideObject[];
}

export type SlidesObjectKind =
	| "shape"
	| "text-box"
	| "connector"
	| "picture"
	| "group"
	| "table"
	| "chart"
	| "smartart"
	| "audio"
	| "video"
	| "ink"
	| "equation"
	| "zoom"
	| "other";

/** A colour as drawn, and the theme colour it follows, if any. */
export interface SlidesColour {
	/** The colour drawn, as #RRGGBB, through the slide's theme and colour map. */
	readonly hex: string;
	/** The theme colour it follows, as the colour picker names it, such as Accent 1, Text 1 or Accent 2, Lighter 40%; null for a colour of its own. */
	readonly theme: string | null;
	/** How transparent it is, from 0 to 100 %. */
	readonly transparency: number;
}

export interface SlidesFill {
	/** No fill, a solid colour, a gradient, a picture or texture, a pattern, the slide's background (Slide background fill) or its group's fill. */
	readonly kind: "none" | "solid" | "gradient" | "picture" | "pattern" | "background" | "group";
	/** A solid fill's colour; null for the other kinds. */
	readonly colour: SlidesColour | null;
}

export interface SlidesLine {
	/** No line, a solid colour or a gradient. */
	readonly kind: "none" | "solid" | "gradient";
	/** A solid line's colour; null for the other kinds. */
	readonly colour: SlidesColour | null;
	/** Its width in points; 0 with no line. */
	readonly width: number;
}

export interface SlidesText {
	/** Its paragraphs in order; an empty object's text is one empty paragraph. */
	readonly paragraphs: readonly SlidesParagraph[];
}

export interface SlidesParagraph {
	/** Its runs in order, none for an empty paragraph. A line break (Shift+Enter, a:br) is "\v" in a run's text. */
	readonly runs: readonly SlidesRun[];
	/** Its list level, from 1, as Increase List Level raises it. */
	readonly level: number;
	/** The formatting of its end: what text typed at its end takes, and what the Font boxes show for an empty paragraph, such as an empty title placeholder's 60 pt. */
	readonly end: SlidesTextFormat;
}

/** The formatting text shows, its own or what its paragraph, placeholder, layout, master and theme give it. */
export interface SlidesTextFormat {
	/** The font it is drawn in, as the Font box names it, the theme's fonts resolved, such as Inter. */
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	/** none, or the underline's style as a:rPr's u names it, such as sng for a single line. */
	readonly underline: string;
	/** noStrike, sngStrike or dblStrike, as a:rPr's strike names it. */
	readonly strike: string;
	readonly colour: SlidesColour;
}

export interface SlidesRun extends SlidesTextFormat {
	/** The run's text. A field's run (a:fld), such as the slide number or the date, holds the text it shows now. */
	readonly text: string;
}

export interface SlidesSelection {
	/** The positions of the selected slides in the thumbnail pane, from 1, in order. */
	readonly slides: readonly number[];
	/** The names of the selected objects of the current slide, back to front. While text is edited, the object holding it alone. */
	readonly objects: readonly string[];
	/** The name of the object whose text has the text cursor, or null while no text is being edited. */
	readonly editing: string | null;
	/** The selected text of that object, as offsets from 0 in its text with paragraphs joined by one "\n"; start and end are equal for a cursor alone. Null while no text is being edited. */
	readonly text: SlidesTextRange | null;
	/** Where the last selection was made: slides in the thumbnail pane, editor in the slide editor. Cut, Copy, Duplicate and Delete act there. */
	readonly pane: "slides" | "editor";
}

/** Another person in the presentation, and what they have selected (session.onPeople). */
export interface SlidesOther {
	readonly name: string;
	/** The colour that Openware gave them, as it gave it. */
	readonly colour: string;
	/** The position of the slide that is current for them, from 1; null while that is unknown, or a master. */
	readonly slide: number | null;
	/** The names of the objects they have selected on it; none while they edit an object's text. */
	readonly objects: readonly string[];
	/** The name of the object whose text they edit, a table for one of its cells, or null. */
	readonly editing: string | null;
	/** Their selected text in it, as `selection` gives this person's; start and end are equal for a cursor alone. */
	readonly text: SlidesTextRange | null;
}

export interface SlidesTextRange {
	readonly start: number;
	readonly end: number;
}

/**
 * The options of save(), each optional: with none, save() writes the presentation as File > Save
 * does, under its name in the type it was opened or last saved as. Parts add the options of their
 * dialogs, such as Export to PDF's.
 */
export interface SlidesSaveOptions {
	/**
	 * What to write: pptx, potx or ppsx saves the presentation as Save As does with that Save as
	 * type, and the presentation keeps the name and type from then on; pdf, png, jpeg or gif exports
	 * as File > Export does; thmx saves the current theme as Save Current Theme does.
	 */
	readonly format?: "pptx" | "potx" | "ppsx" | "pdf" | "png" | "jpeg" | "gif" | "thmx";
	/** The file's name without its extension, as the dialog's File name gives it; left out, the presentation's. */
	readonly name?: string;
}

// Each part of the spec adds its fields in its own file, by module augmentation:
//
//   declare module "./slides.ts" {
//   	interface SlideObject {
//   		/** The text margins in points. */
//   		readonly margins: { readonly left: number; ... };
//   	}
//   }
//
// Types a part defines for its fields are exported from its file, and so from this module too.

export type * from "./slides-arrange.ts";
export type * from "./slides-design.ts";
export type * from "./slides-files.ts";
export type * from "./slides-media.ts";
export type * from "./slides-review.ts";
export type * from "./slides-shapes.ts";
export type * from "./slides-show.ts";
export type * from "./slides-tables.ts";
export type * from "./slides-text.ts";
