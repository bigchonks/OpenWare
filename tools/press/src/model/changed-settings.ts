import type { Arguments } from "./command.ts";

/** The settings that say one thing together, which are given together. */
const TOGETHER = [
	["spacing", "spacingBy"],
	["position", "positionBy"],
	["kerning", "kerningFrom"],
	["special", "by"],
	["lineSpacing", "at"],
];

/** The settings that differ from those before, each with what it needs beside it, but for blank ones. */
export function changedSettings(before: object, after: object): Arguments {
	const earlier: Arguments = { ...before };
	const changed = Object.entries(after).filter(([name, value]) => value !== earlier[name]);
	const names = new Set(changed.map(([name]) => name));
	const touched = TOGETHER.filter((pair) => pair.some((name) => names.has(name))).flat();
	const isGiven = (name: string) => names.has(name) || touched.includes(name);
	return Object.fromEntries(
		Object.entries(after).filter(([name, value]) => value !== null && isGiven(name)),
	);
}
