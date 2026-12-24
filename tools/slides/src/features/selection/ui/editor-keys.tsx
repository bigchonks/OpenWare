import { listen } from "../../../model/listen.ts";
import { isAtParagraphStart } from "../../../model/lists.ts";
import { editedCell, editedText, selectedObjects } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";

type Keys = Readonly<Record<string, (session: Session) => void>>;

/** Edits the one selected object's text, all of it selected. Of a table that is its first cell's. */
function editAll(session: Session): void {
	const [object, ...others] = selectedObjects();
	if (others.length > 0 || !(object?.text || object?.table)) return;
	runCommand(session, "text.edit");
	runCommand(session, "select.all");
}

const OBJECT_KEYS: Keys = {
	Tab: (session) => runCommand(session, "select.next"),
	"Shift+Tab": (session) => runCommand(session, "select.previous"),
	Escape: (session) => runCommand(session, "select.none"),
	Enter: editAll,
};

/** The keys while text is edited. Shift+Tab inside a paragraph does nothing, so that it does not take the focus out of the text. */
const TEXT_KEYS: Keys = {
	Tab: (session) => runCommand(session, "text.type", { text: "\t" }),
	"Shift+Tab": (session) => {
		if (isAtParagraphStart()) runCommand(session, "paragraph.decrease-level");
	},
	Escape: (session) => runCommand(session, "select.none"),
};

/** The keys while the text of a table's cell is edited. */
const CELL_KEYS: Keys = {
	...TEXT_KEYS,
	Tab: (session) => runCommand(session, "table.next-cell"),
	"Shift+Tab": (session) => runCommand(session, "table.previous-cell"),
};

/** The keys that work now. */
function keysNow(): Keys {
	if (editedText() === null) return OBJECT_KEYS;
	return editedCell() === undefined ? TEXT_KEYS : CELL_KEYS;
}

/** Whether a key press belongs to a shortcut or to an input method. */
function isTaken({ isComposing, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
	return isComposing || ctrlKey || metaKey || altKey;
}

/** The keys that work in the slide editor alone: Tab, Shift+Tab, Escape and Enter. */
export function EditorKeys(props: { session: Session; region: HTMLElement | undefined }) {
	const press = (event: KeyboardEvent) => {
		const action = keysNow()[event.shiftKey ? `Shift+${event.key}` : event.key];
		if (action === undefined || isTaken(event)) return;
		event.preventDefault();
		action(props.session);
	};
	listen(() => props.region, "keydown", press);
	return null;
}
