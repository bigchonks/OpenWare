import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { namedEntries } from "./custom-names.ts";
import { readKeptFile, type Scratch, writeKeptFile } from "./kept-file.ts";
import { parseXml } from "./parse-xml.ts";
import { type XmlElement, xmlText } from "./xml.ts";

/** Where the style sets are in the tool's scratch storage. */
const PATH = "style-sets.json";

/** The user's style sets by their names, each as the root of a styles part. */
type CustomStyleSets = ReadonlyMap<string, XmlElement>;

let scratch: Scratch;

const [customStyleSets, setCustomStyleSets] = createSignal<CustomStyleSets>(new Map());

export { customStyleSets };

function isText(value: unknown): value is string {
	return typeof value === "string";
}

/** The style set that a kept text holds, or undefined where that is none. */
function readSet(kept: string): XmlElement | undefined {
	try {
		const root = parseXml(new TextEncoder().encode(kept));
		return root.name === "w:styles" ? root : undefined;
	} catch {
		return undefined;
	}
}

/** Takes up the style sets that this device keeps. */
export async function loadCustomStyleSets(platform: HeadlessPlatform | undefined): Promise<void> {
	scratch = platform?.scratch;
	const kept = namedEntries(await readKeptFile(scratch, PATH), isText);
	const read = [...kept].flatMap(([name, text]) => {
		const root = readSet(text);
		return root === undefined ? [] : [[name, root] as const];
	});
	setCustomStyleSets(new Map(read));
}

/** Has Press list these style sets from now on, on this device in later sessions too. */
async function keepSets(sets: CustomStyleSets): Promise<void> {
	setCustomStyleSets(sets);
	const value = [...sets].map(([name, root]) => [name, xmlText(root)]);
	await writeKeptFile(scratch, PATH, { value, problem: t("problem.style-sets-not-kept") });
}

/** Keeps a style set, in place of the user's one with that name if there is one. */
export function keepStyleSet(name: string, root: XmlElement): Promise<void> {
	return keepSets(new Map([...customStyleSets(), [name, root]]));
}

/** Takes a style set off the user's own ones. Throws a problem where there is none with that name. */
export async function dropStyleSet(name: string): Promise<void> {
	const sets = customStyleSets();
	if (!sets.has(name)) throw new Error(t("problem.no-custom-style-set", { name }));
	await keepSets(new Map([...sets].filter(([each]) => each !== name)));
}
