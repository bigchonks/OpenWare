import { createStore } from "solid-js/store";
import type { Command } from "./command.ts";

/** Shortcuts given to commands in place of their own, by command id; empty for a cleared one. */
const [givenKeys, setGivenKeys] = createStore<Record<string, string[]>>({});

/** A command's shortcuts now: those it was given, else its own. */
export const keysOf = ({ id, keys }: Pick<Command, "id" | "keys">): string[] =>
	(id === undefined ? undefined : givenKeys[id]) ?? (keys ? [keys] : []);

export { givenKeys, setGivenKeys };
