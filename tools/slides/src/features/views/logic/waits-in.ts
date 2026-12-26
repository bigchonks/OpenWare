/** The commands that Reading View leaves on: moving through the slides, the views and the file. */
const WHILE_READING = /^(save$|(dialog|file|show|view)\.|slide\.(next|previous|select)$)/;

/** The commands that Slide Master view leaves on: those of the masters, the views and the file. */
const ON_MASTERS = /^(save$|(dialog|file|master|view)\.)/;

/** The commands on the objects of a slide, which only the slide editor shows. */
const IN_SLIDE_EDITOR =
	/^((object|picture|select|shape|table)\.|insert\.pictures$|text\.(edit|select|type)$|review\.add-(hidden-)?slide-title$)/;

/** The commands on the slides' master, which a notes page does not show. */
const ON_MASTER = /^design\.(theme|variant)$/;

/** The views without a slide editor to select, draw or edit objects in. */
const WITHOUT_OBJECTS: ReadonlySet<string> = new Set(["slide-sorter", "notes-page"]);

/** Whether a command has no use in a view, and so waits for another one. */
export function waitsIn(view: string, command: string): boolean {
	if (view === "reading") return !WHILE_READING.test(command);
	if (view === "slide-master") return !ON_MASTERS.test(command);
	if (view === "slide-sorter" && command === "review.check-accessibility") return true;
	if (view === "notes-page" && ON_MASTER.test(command)) return true;
	return WITHOUT_OBJECTS.has(view) && IN_SLIDE_EDITOR.test(command);
}
