// Part G of the spec, transitions, animations and the show (slides.transitions to slides.zoom-links): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.show and the features that play in it, slides.transitions and slides.animation-pane
	interface SlidesState {
		/** The running slide show, or null while none runs. */
		readonly show: SlidesShow | null;
		/** What Transitions > Preview, Animations > Preview, Play From or Play All plays in the slide editor now, or null while nothing plays. */
		readonly preview: SlidesPreview | null;
	}

	// slides.custom-shows
	interface SlidesPresentation {
		/** Its custom shows as the Custom Shows dialog lists them; empty while it has none. */
		readonly customShows: readonly SlidesCustomShow[];
	}

	// slides.transitions, slides.transition-timing, slides.animations, slides.animation-pane
	interface Slide {
		/** Its transition and timing, as the Transitions menu and the Timing dialog show them while it is the current slide. */
		readonly transition: SlidesTransition;
		/** Its effects in the slide's order, as the Animation Pane lists them; empty while it has none. */
		readonly effects: readonly SlidesEffect[];
	}

	// slides.zoom-links
	interface SlideObject {
		/** For a zoom (kind zoom), where it goes and how; null for every other object. */
		readonly zoom: SlidesZoom | null;
	}
}

/** A slide's transition and its timing (slides.transitions, slides.transition-timing). */
export interface SlidesTransition {
	/** The transition the Transitions menu checks, as it names it, such as Fade, Push or Honeycomb; None while the slide has none; Existing for one the menu does not list, such as Newsflash from another editor. */
	readonly name: string;
	/** The effect options Effect Options checks, one of each group, such as [Smoothly] for Fade, [From Bottom] for Push or [Circle, Out] for Shape; empty with no transition or one without options. */
	readonly options: readonly string[];
	/** How long it lasts in seconds, as the Timing dialog's Duration shows it, such as 0.7 for Fade. */
	readonly duration: number;
	/** Its sound as the Timing dialog's Sound shows it: No Sound, Stop Previous Sound, one of the tool's sounds such as Applause, or the name of a WAV file chosen with Other Sound. */
	readonly sound: string;
	/** True while Loop until next sound is checked. */
	readonly loop: boolean;
	/** True while On Mouse Click is checked: a click advances the slide in the show. */
	readonly onMouseClick: boolean;
	/** The seconds after which the slide advances on its own, as After shows them, or null while After is not checked. */
	readonly after: number | null;
}

/** One effect of a slide's animation (slides.animations, slides.animation-pane, slides.animation-extras). */
export interface SlidesEffect {
	/** The name of the object it animates. */
	readonly object: string;
	/** Its class, as animation.apply's class names it. */
	readonly class: "entrance" | "emphasis" | "exit" | "path";
	/** The effect as the Animations menu or its More Effects dialog names it, such as Fade, Fly In, Spin, Disappear, Lines or Heart; Custom Path for a drawn path. */
	readonly effect: string;
	/** The options Effect Options checks, such as [From Bottom] for Fly In, with the Sequence after them for an object with text, such as [From Left, As One Object]; empty for an effect without options. */
	readonly options: readonly string[];
	/** When it starts, as Start shows it. */
	readonly start: "On Click" | "With Previous" | "After Previous";
	/** The click step it plays in, from 1, as the Animation Pane numbers each On Click effect; a With Previous or After Previous effect is in the step of the effect before it, 0 before any On Click effect; null for an effect a trigger starts, which is in no step. */
	readonly step: number | null;
	/** How long it lasts in seconds, as Duration shows it, such as 0.5 for Fade. */
	readonly duration: number;
	/** How long it waits after its start before playing, in seconds, as Delay shows it; 0 for none. */
	readonly delay: number;
	/** How often it plays, as Repeat shows it: none, 2, 3, 4, 5, 10, Until Next Click or Until End of Slide. */
	readonly repeat: string;
	/** What the object does when it ends, as After animation shows it: Don't Dim, Hide After Animation, Hide on Next Mouse Click, or the colour it takes as #RRGGBB. */
	readonly afterAnimation: string;
	/** How its text plays, as Animate text shows it: All at once, By word or By letter. */
	readonly animateText: "All at once" | "By word" | "By letter";
	/** What starts it outside the click steps, as Trigger sets it, or null while it plays in the click steps. */
	readonly trigger: SlidesEffectTrigger | null;
}

/** What starts a triggered effect: a click on an object in the show (On Click of) or a media bookmark (On Bookmark). */
export interface SlidesEffectTrigger {
	readonly kind: "object" | "bookmark";
	/** The object's or the bookmark's name, as Trigger's submenus name it. */
	readonly name: string;
}

/** What a zoom object goes to (slides.zoom-links). */
export interface SlidesZoom {
	/** slide for a slide zoom, section for a section zoom, summary for a zoom on a summary slide. */
	readonly kind: "slide" | "section" | "summary";
	/** The position, from 1, of the slide a slide zoom goes to; null for the other kinds. */
	readonly slide: number | null;
	/** The name of the section a section or summary zoom plays; null for a slide zoom. */
	readonly section: string | null;
	/** True while Return to Zoom is on: the show comes back to the zoom's slide after the zoomed slide or section. */
	readonly returnToZoom: boolean;
}

/** A custom show (slides.custom-shows). */
export interface SlidesCustomShow {
	/** Its name, as Slide show name gives it. */
	readonly name: string;
	/** The positions, from 1, of the slides it plays, in its order; a slide can come more than once. */
	readonly slides: readonly number[];
}

/**
 * The running slide show (slides.show and the features that play in it). Its time moves only with
 * show.wait in the headless session.
 */
export interface SlidesShow {
	/** full for the slide alone filling the tool's frame, covering its menu bar, toolbars, panes and status bar; presenter for Presenter View; window for a show browsed by an individual, the slide above a status bar with Previous, Next and the slide number. */
	readonly mode: "full" | "presenter" | "window";
	/** The position in the presentation of the slide on screen, or of the slide shown last while the black, white or end screen shows. */
	readonly slide: number;
	/** What the screen shows: the slide; the black or white screen in its place (B and W); or the end screen after the last slide, black and reading End of slide show, click to exit. */
	readonly screen: "slide" | "black" | "white" | "end";
	/** How many of the slide's click steps have played, from 0. */
	readonly step: number;
	/** How many click steps the slide has: one for each On Click effect; triggered effects are in none. 0 while every object shows from the start. */
	readonly steps: number;
	/** The share of the transition into the slide played so far, from 0 up to 1; null while none plays, as once it has lasted its duration. */
	readonly transition: number | null;
	/** The slide's objects back to front as the show draws them now, its effects applied. */
	readonly objects: readonly SlidesDrawnObject[];
	/** What the Slide Show controls' status reads: Slide <n> of <N>, the slide on screen and the number of slides. */
	readonly status: string;
	/** The ink strokes drawn with the pen and highlighter in this show on every slide, oldest first; erased strokes are gone. */
	readonly ink: readonly SlidesShowStroke[];
	/** True while ink markup shows; false after Show/Hide Ink Markup hides it, when the strokes are still in ink. */
	readonly inkMarkup: boolean;
	/** The laser pointer's dot on the slide, or null while the laser pointer is not chosen. */
	readonly laser: SlidesLaser | null;
	/** Presenter View's panes, or null while the show is not in Presenter View. */
	readonly presenter: SlidesPresenterView | null;
	/** The Recording toolbar while the show is a rehearsal (Rehearse Timings), or null. */
	readonly rehearsal: SlidesRehearsal | null;
}

/** An object as the show or the slide editor's preview draws it now. */
export interface SlidesDrawnObject {
	/** Its name, as the Selection pane names it. */
	readonly name: string;
	/** How opaque it is drawn, from 0, not drawn at all, as before an entrance effect or after an exit, to 1, fully shown. */
	readonly opacity: number;
	/** Where the top-left corner of its frame is drawn now, in points on the slide: its own place unless an effect moves it, as a motion path or Fly In does. */
	readonly left: number;
	readonly top: number;
	/** Each paragraph of its text in order, how opaque it is drawn, from 0 to 1, as for the object: a paragraph waiting for its click step is 0. Empty for an object without text. */
	readonly paragraphs: readonly number[];
}

/** A stroke of show ink, which slides.show-tools draws. */
export interface SlidesShowStroke {
	/** The position, from 1, of the slide it is on. */
	readonly slide: number;
	/** Its colour as #RRGGBB, such as #FF0000 for the pen. */
	readonly colour: string;
	/** The points it passes through, each [x, y] in points from the slide's top-left, from its first to its last. */
	readonly points: readonly (readonly [number, number])[];
}

/** The laser pointer's dot. */
export interface SlidesLaser {
	/** Where it is, [x, y] in points from the slide's top-left. */
	readonly at: readonly [number, number];
	/** Its colour as #RRGGBB, Set Up Show's Laser pointer colour. */
	readonly colour: string;
}

/** What Presenter View shows beside the slide (slides.presenter-view). */
export interface SlidesPresenterView {
	/** The position, from 1, of the slide Next slide shows, the one N goes to; null while it reads End of slide show. */
	readonly next: number | null;
	/** What Speaker notes reads: the notes of the slide on screen, paragraphs joined by "\n"; empty when it has none. */
	readonly notes: string;
	/** What Timer reads: the time since the show started, paused time left out, as h:mm:ss, such as 0:00:05. */
	readonly timer: string;
}

/** The Recording toolbar of a rehearsal (slides.rehearse). */
export interface SlidesRehearsal {
	/** The time of the slide on screen as h:mm:ss, such as 0:00:03, paused time left out. */
	readonly slide: string;
	/** The total time of the rehearsal as h:mm:ss, paused time left out. */
	readonly total: string;
}

/** What the slide editor previews (Transitions > Preview, Animations > Preview, Play From and Play All). */
export interface SlidesPreview {
	/** transition for Transitions > Preview; effects for Animations > Preview, Play From and Play All. */
	readonly kind: "transition" | "effects";
	/** For a transition, the share of it played so far, from 0 up to 1; null for effects. */
	readonly transition: number | null;
	/** The current slide's objects back to front as the slide editor draws them now, the effects played so far applied. */
	readonly objects: readonly SlidesDrawnObject[];
}
