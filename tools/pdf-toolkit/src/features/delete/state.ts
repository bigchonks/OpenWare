import { type Commands, pageAction } from "../../model/command.ts";
import { removeSelected } from "../../model/document.ts";

/** Removing the selected pages, as the Delete pages button and the Delete key do. */
export const commands: Commands = { "pages.delete": pageAction(removeSelected) };
