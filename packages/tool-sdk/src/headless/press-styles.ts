// Part D of the spec, styles and design (press.styles to press.cover-pages): the fields its criteria
// read, added to the core's interfaces in the block below.
import type { PressColour } from "./press.ts";

declare module "./press.ts" {
	// press.styles, press.styles-pane, press.reveal-formatting
	interface PressState {
		/** What the Style box reads: the character style at the cursor or of the selected text if it has one, such as Strong, or else the paragraph's, such as Heading 1; empty while the selection holds several. */
		readonly styleBox: string;
		/** The names the open Styles pane lists, from the top: Clear All, then each style as Press shows its name, such as Heading 1. Null while the pane is not open. */
		readonly stylesPane: readonly string[] | null;
		/** What the open Reveal Formatting pane shows for the selection; null while it is not open. */
		readonly revealFormatting: PressRevealedFormatting | null;
		/** The four boxes of the open Style Inspector pane for the cursor or the selected text; null while it is not open. */
		readonly styleInspector: PressStyleInspector | null;
	}

	// press.style-separator
	interface PressParagraph {
		/** True while a style separator runs it into the next paragraph, so that both show on one line. */
		readonly runsIn: boolean;
	}

	// press.theme-schemes
	interface PressTheme {
		/** The name of its colour scheme, a:clrScheme's, as Design > Colours checks it: the theme's own name for a built-in theme, Harbor after Design > Colours > Harbor, or a custom scheme's name. */
		readonly colourScheme: string;
		/** The name of its effect scheme, a:fmtScheme's, as Design > Effects checks it, such as Flat or Glow. */
		readonly effects: string;
	}

	// press.style-sets, press.page-colour
	interface PressDocument {
		/** The name of its style set, as Design > Style Sets checks it, such as Openware, a new document's, or a saved set's name; null while none is checked. */
		readonly styleSet: string | null;
		/** The colour or fill of its pages, as Design > Page Colour set it; null for none, when they are white. */
		readonly pageFill: PressPageFill | null;
	}

	// press.watermark, press.page-borders
	interface PressPage {
		/** The watermark drawn behind its text, from the header it shows, its section's own or a linked one; null for none. */
		readonly watermark: PressWatermark | null;
		/** The page border drawn on it, its section's when that shows on this page; null for none. */
		readonly border: PressPageBorder | null;
	}
}

/** The Reveal Formatting pane. */
export interface PressRevealedFormatting {
	/** The entries from the top, as Formatting of selected text lists them; while comparing, only those in which the selection differs from the first one, so empty when none does. */
	readonly entries: readonly PressRevealedEntry[];
	/** No formatting differences while comparing two selections that do not differ; null otherwise. */
	readonly message: string | null;
}

export interface PressRevealedEntry {
	/** The heading it is under. */
	readonly group: "Font" | "Paragraph" | "Section";
	/** What it is about, such as Font, Size, Alignment, Line spacing or Outline level. */
	readonly label: string;
	/** What it reads, such as 20 pt, Centred, Multiple 1.16 or Level 1; while comparing, the first selection's and this one's, such as Bold -> Not Bold. */
	readonly value: string;
	/** Where it comes from while Distinguish style source is checked: a style's name such as Heading 1, Document Defaults or Direct Formatting; null while it is not checked. */
	readonly source: string | null;
}

/** The Style Inspector's boxes, as they read. */
export interface PressStyleInspector {
	/** The paragraph's style, such as Heading 1. */
	readonly paragraphStyle: string;
	/** What is set on the paragraph beyond its style, such as Plus: Centred, or Plus: <none>. */
	readonly paragraphFormatting: string;
	/** The text's character style, such as Strong, or Default Paragraph Font for none. */
	readonly characterStyle: string;
	/** What is set on the text beyond its styles, such as Plus: Underline, or Plus: <none>. */
	readonly characterFormatting: string;
}

/** The pages' colour or fill, one of the kinds design.page-colour and the tabs of Fill Effects give. */
export type PressPageFill =
	| {
			readonly kind: "solid";
			/** The colour as drawn, through the document's theme, and the theme colour it follows. */
			readonly colour: PressColour;
	  }
	| {
			readonly kind: "gradient";
			/** Colour 1 and Colour 2 as #RRGGBB; for one colour the second is the one its Dark to Light slider gives. */
			readonly colour1: string;
			readonly colour2: string;
			/** The shading style as design.page-fill-effects names it, such as diagonal-down. */
			readonly style: string;
			/** The variant, 1 to 4. */
			readonly variant: number;
	  }
	| {
			readonly kind: "texture";
			/** The texture's name, such as Canvas; null for a file chosen with Other Texture. */
			readonly texture: string | null;
	  }
	| {
			readonly kind: "pattern";
			/** The pattern's name, such as Dark upward diagonal. */
			readonly pattern: string;
			/** The pattern's foreground and background colours as #RRGGBB. */
			readonly foreground: string;
			readonly background: string;
	  }
	| { readonly kind: "picture" };

/** A watermark, with the settings of the Printed Watermark dialog. */
export type PressWatermark =
	| {
			readonly kind: "text";
			/** Its words, such as CONFIDENTIAL. */
			readonly text: string;
			/** Its font's name, such as Carlito. */
			readonly font: string;
			/** Its size in points, or Auto. */
			readonly size: number | "Auto";
			/** Its colour as #RRGGBB, before Semitransparent makes it paler. */
			readonly colour: string;
			readonly semitransparent: boolean;
			readonly layout: "Diagonal" | "Horizontal";
	  }
	| {
			readonly kind: "picture";
			/** The picture's size as drawn, in points. */
			readonly width: number;
			readonly height: number;
			readonly washout: boolean;
	  };

/** A page border. */
export interface PressPageBorder {
	/** The sides drawn, in the order top, bottom, left, right. */
	readonly sides: readonly ("top" | "bottom" | "left" | "right")[];
	/** The art it is drawn with as the Art list names it, such as Stars; null for a line. */
	readonly art: string | null;
	/** Its width in points, a line's or the art's. */
	readonly width: number;
}
