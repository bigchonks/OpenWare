/** The commands that Reading View leaves on: moving through the slides, the views and the file. */
const WHILE_READING = /^(save$|(dialog|file|show|view)\.|slide\.(next|previous|select)$)/;

/** The commands that Slide Master view leaves on besides those on schemes and backgrounds: those of the masters, the views and the file. */
const ON_MASTERS = /^(save$|(dialog|file|master|view)\.)/;

/** The commands on the schemes of a theme, which Outline View leaves off and Slide Master view on. */
const ON_SCHEMES = /^design\.(colours|fonts|effects|create-theme-(colours|fonts))$/;

/** The commands on backgrounds, which slide masters and layouts have too. */
const ON_BACKGROUNDS = /^design\.(background-fill|reset-background)$/;

/** The commands that Slide Master view leaves on. */
const WITH_MASTERS = [ON_MASTERS, ON_SCHEMES, ON_BACKGROUNDS] as const;

/** The commands on the objects of a slide, which only the slide editor shows. */
const IN_SLIDE_EDITOR =
	/^((animation|object|picture|select|shape|table)\.|insert\.pictures$|text\.(edit|select|type)$|transition\.preview$|review\.add-(hidden-)?slide-title$)/;

/** The commands on the slides' master, which a notes page does not show. */
const ON_MASTER = /^design\.(theme|variant)$/;

/** Whether a command waits for another view, by the view that shows. The other views leave every command on. */
const WAITING: ReadonlyMap<string, (command: string) => boolean> = new Map([
	["reading", (command) => !WHILE_READING.test(command)],
	["slide-master", (command) => !WITH_MASTERS.some((each) => each.test(command))],
	["outline", (command) => ON_SCHEMES.test(command)],
	[
		"slide-sorter",
		(command) => command === "review.check-accessibility" || IN_SLIDE_EDITOR.test(command),
	],
	["notes-page", (command) => ON_MASTER.test(command) || IN_SLIDE_EDITOR.test(command)],
]);

/** Whether a command has no use in a view, and so waits for another one. */
export function waitsIn(view: string, command: string): boolean {
	return WAITING.get(view)?.(command) ?? false;
}
