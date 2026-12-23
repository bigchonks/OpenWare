// Part D of the spec, pictures, audio, video, ink and equations (slides.pictures to slides.equations): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.ink
	interface SlidesState {
		/** The Draw menu's pens in order, each named as its menu item is, such as Pen: Black, 0.35 mm; a pen's name follows its colour and thickness. */
		readonly pens: readonly string[];
		/** True while Review > Hide Ink is checked: no ink shows in the slide editor or the show, though every ink object stays on its slide. */
		readonly inkHidden: boolean;
	}

	// slides.pictures, slides.crop, slides.picture-adjust, slides.artistic-effects
	interface SlideObject {
		/** A picture's image and what the Format Picture pane shows for it; null for an object that is no picture, audio and video included. */
		readonly picture: SlidesPicture | null;
	}

	// slides.audio, slides.video
	interface SlideObject {
		/** An audio or video object's playback options and where its playback is now; null for other objects. */
		readonly media: SlidesMedia | null;
	}

	// slides.ink
	interface SlideObject {
		/** An ink object's strokes; null for other objects. */
		readonly ink: SlidesInk | null;
	}

	// slides.equations
	interface SlideObject {
		/** The equations in its text, in order; empty for an object whose text holds none, or that has no text. */
		readonly equations: readonly SlidesEquation[];
	}

	// slides.picture-layout
	interface SlideObject {
		/** For a SmartArt graphic, the images its filled picture shapes show, in the order of its nodes; empty for other objects and for a graphic without pictures. */
		readonly images: readonly SlidesImage[];
	}
}

/** An image a picture or a picture shape shows, as its file stores it. */
export interface SlidesImage {
	/** The format it is stored in: png, jpeg, gif or svg; a BMP or WebP file is stored as png. */
	readonly format: "png" | "jpeg" | "gif" | "svg";
	/** Its width and height in pixels; an SVG's as its width and height give them in CSS pixels. */
	readonly width: number;
	readonly height: number;
}

/** A picture's image and the values the Format Picture pane shows for it. Its object's frame is the crop frame. */
export interface SlidesPicture {
	/** The image it shows now: after Change Picture the new file's, after Compress Pictures the smaller one. */
	readonly image: SlidesImage;
	/** True while it is in crop mode, with Crop checked in the Picture menu. */
	readonly cropping: boolean;
	/** The Crop section's Picture position Width: the whole picture's width in points, cropped parts included. */
	readonly pictureWidth: number;
	/** Picture Corrections' Sharpness, Brightness and Contrast in percent, -100 to 100; 0 for a new picture. */
	readonly sharpness: number;
	readonly brightness: number;
	readonly contrast: number;
	/** Picture Colour's Saturation in percent, 0 to 400; 100 for a new picture. */
	readonly saturation: number;
	/** Picture Colour's Temperature in kelvin, 1500 to 11500; 6500 for a new picture. */
	readonly temperature: number;
	/** Picture Transparency in percent, 0 to 100; 0 for a new picture. */
	readonly transparency: number;
	/** The Effects tab's Artistic Effects section: the effect's name, such as Blur, and its Transparency in percent; null for None, a new picture's. */
	readonly artisticEffect: { readonly name: string; readonly transparency: number } | null;
}

/** An audio or video object's playback, as the Media menu, its play bar and the Trim and Fade Duration dialogs show it. Times are seconds. */
export interface SlidesMedia {
	/** True while it plays: in the slide editor after media.play, or in the show, audio playing on across later slides included. */
	readonly playing: boolean;
	/** The play position, from the start of the trimmed media; it stays at the end when playback ends, unless Rewind after Playing puts it back to 0. */
	readonly position: number;
	/** The Volume submenu's choice: High for new media. */
	readonly volume: "Low" | "Medium" | "High" | "Mute";
	/** The Start submenu's choice: In Click Sequence for new media. */
	readonly start: "In Click Sequence" | "Automatically" | "When Clicked On";
	/** Play Across Slides; always false for a video. */
	readonly playAcrossSlides: boolean;
	/** Loop until Stopped. */
	readonly loop: boolean;
	/** Hide During Show for audio, Hide While Not Playing for a video. */
	readonly hideDuringShow: boolean;
	/** Rewind after Playing. */
	readonly rewind: boolean;
	/** Play Full Screen; always false for audio. */
	readonly fullScreen: boolean;
	/** The trim's Start Time and End Time, from the media's own start: 0 and the media's length when untrimmed. */
	readonly trimStart: number;
	readonly trimEnd: number;
	/** Fade In and Fade Out; 0 for none, new media's. */
	readonly fadeIn: number;
	readonly fadeOut: number;
	/** Its bookmarks in time order, each named Bookmark <n> and at a time from the media's own start. */
	readonly bookmarks: readonly { readonly name: string; readonly time: number }[];
	/** How the running show draws it now: on its slide, full screen while Play Full Screen plays it, or hidden while Hide During Show hides it; none while no show runs or the show is on another slide. */
	readonly inShow: "slide" | "full-screen" | "hidden" | "none";
}

/** A point on the slide, [x, y] in points from its top-left corner. */
export type SlidesPoint = readonly [number, number];

/** An ink object, as the Draw menu's pens draw it. */
export interface SlidesInk {
	/** Its strokes in the order drawn, each the points it passes through, in order; a stroke the point eraser splits becomes two. */
	readonly strokes: readonly (readonly SlidesPoint[])[];
}

/** An equation in an object's text. */
export interface SlidesEquation {
	/** How it shows: professional, built up in two dimensions, or linear, as one line of text. */
	readonly form: "professional" | "linear";
	/** Its linear text, as Linear shows it, such as a^2+b^2=c^2; after Math to LaTeX its LaTeX text, such as \frac{a}{b}; empty for a new empty equation. */
	readonly text: string;
	/** The prompt it shows while it is empty, Type equation here., which is not part of its text; null once it holds anything. */
	readonly prompt: string | null;
}
