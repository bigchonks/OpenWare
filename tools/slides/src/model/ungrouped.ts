import { createSignal } from "solid-js";
import type { XmlElement } from "./xml.ts";

/** A group that was broken up, for Regroup. */
export interface Ungrouped {
	/** The path of its slide's part. */
	readonly path: string;
	/** The group's element without its objects and its place. */
	readonly shell: XmlElement;
	/** The ids of the objects it held. */
	readonly ids: ReadonlySet<string>;
}

/** The groups of the open presentation that were broken up, the last one at the end. */
const [ungrouped, setUngrouped] = createSignal<readonly Ungrouped[]>([]);

export { setUngrouped, ungrouped };
