/** The commands that Reading View leaves on: moving through the slides, the views and the file. */
const WHILE_READING = /^(save$|(dialog|file|show|view)\.|slide\.(next|previous|select)$)/;

/** The commands on the objects of a slide, which only the slide editor shows. */
const IN_SLIDE_EDITOR = /^((object|select|shape)\.|text\.(edit|select|type)$)/;

/** The views without a slide editor to select, draw or edit objects in. */
const WITHOUT_OBJECTS: ReadonlySet<string> = new Set(["slide-sorter", "notes-page"]);

/** Whether a command has no use in a view, and so waits for another one. */
export function waitsIn(view: string, command: string): boolean {
	if (view === "reading") return !WHILE_READING.test(command);
	return WITHOUT_OBJECTS.has(view) && IN_SLIDE_EDITOR.test(command);
}
