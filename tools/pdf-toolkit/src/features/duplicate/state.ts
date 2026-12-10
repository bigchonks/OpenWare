import { type Commands, pageAction } from "../../model/command.ts";
import { arrangePages, selection } from "../../model/document.ts";
import { withCopies } from "./logic/with-copies.ts";

let copies = 0;

/** Putting a copy of each selected page right after it. */
export const commands: Commands = {
	"pages.duplicate": pageAction(() => {
		const chosen = selection();
		arrangePages((current) => withCopies(current, chosen, (page) => `${page.id}~copy${copies++}`));
	}),
};
