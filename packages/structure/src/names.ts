import type { NameStyle } from "./config.ts";

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const CAMEL = /^[a-z][a-zA-Z0-9]*$/;
const PASCAL = /^[A-Z][a-zA-Z0-9]*$/;

export function isKebab(name: string): boolean {
	return KEBAB.test(name);
}

export function isSnake(name: string): boolean {
	return SNAKE.test(name);
}

export function isCamel(name: string): boolean {
	return CAMEL.test(name);
}

export function isPascal(name: string): boolean {
	return PASCAL.test(name);
}

function words(name: string): string[] {
	return name
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.split(/[\s_-]+/)
		.filter((word) => word !== "")
		.map((word) => word.toLowerCase());
}

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** `mergePages`, `MergePages` and `merge_pages` all become `merge-pages`. */
export function toKebab(name: string): string {
	return words(name).join("-");
}

export function toSnake(name: string): string {
	return words(name).join("_");
}

export function toCamel(name: string): string {
	const [first = "", ...rest] = words(name);
	return first + rest.map(capitalize).join("");
}

export function toPascal(name: string): string {
	return words(name).map(capitalize).join("");
}

export function toStyle(name: string, style: NameStyle): string {
	return style === "PascalCase" ? toPascal(name) : toCamel(name);
}

/** The file name without directories and without any extension: `a/merge-pages.test.ts` -> `merge-pages`. */
export function stem(path: string): string {
	const base = path.split("/").at(-1) ?? path;
	return base.split(".")[0] ?? base;
}

/** `a/b/merge-pages.test.ts` -> `a/b`. */
export function dirOf(path: string): string {
	return path.split("/").slice(0, -1).join("/");
}
