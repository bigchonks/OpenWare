import { TOKEN_PREFIX, themeFor } from "@openware/tool-sdk/theme";
import { parse } from "yaml";
import { cssDeclarations } from "./css.ts";
import { htmlDeclarations } from "./style-html.ts";
import { inlineStyles } from "./style-jsx.ts";
import { checkDeclaration, type StyleSettings, styleSettings } from "./style-values.ts";
import {
	type Context,
	code,
	type Finding,
	finding,
	hasRole,
	lineAt,
	type ToolFile,
} from "./types.ts";

/** Every token name the SDK theme defines, in either mode. */
function themeTokens(): string[] {
	return (["light", "dark"] as const).flatMap((mode) => Object.keys(themeFor(mode).tokens));
}

/** Findings for a stylesheet, or for the `<style>` elements and `style` attributes of index.html. */
function textFindings(context: Context, path: string, settings: StyleSettings): Finding[] {
	const text = context.read(path);
	const declarations = path.endsWith(".html") ? htmlDeclarations(text) : cssDeclarations(text);
	return declarations.flatMap(({ property, value, offset }) =>
		checkDeclaration(property, value, settings).map((problem) =>
			finding(problem.rule, path, problem.message, lineAt(text, offset + problem.offset)),
		),
	);
}

function inlineFindings(context: Context, path: string, settings: StyleSettings): Finding[] {
	const source = context.sources.get(path);
	if (source === undefined) return [];
	return inlineStyles(source).flatMap(({ property, value, line }) =>
		checkDeclaration(property, value, settings).map((problem) =>
			finding(problem.rule, path, problem.message, line),
		),
	);
}

function capabilitiesOf(text: string): unknown {
	try {
		const data: unknown = parse(text);
		return typeof data === "object" && data !== null && "capabilities" in data
			? data.capabilities
			: undefined;
	} catch {
		return undefined;
	}
}

function themeFindings(context: Context, file: ToolFile, capability: string): Finding[] {
	const text = context.read(file.path);
	const capabilities = capabilitiesOf(text);
	if (Array.isArray(capabilities) && capabilities.includes(capability)) return [];
	const key = /^capabilities\s*:/m.exec(text);
	const message = `${code(file.path)} does not declare ${code(capability)}, so the shell sends no theme tokens and every ${code(`var(${TOKEN_PREFIX}*)`)} is empty. Add ${code(capability)} to ${code("capabilities")}. See docs/styling.md.`;
	return [
		finding("style-theme", file.path, message, key === null ? undefined : lineAt(text, key.index)),
	];
}

export function checkStyle(context: Context): Finding[] {
	const rules = context.structure.style;
	if (rules === undefined) return [];
	const settings = styleSettings(rules, TOKEN_PREFIX, themeTokens());
	const roles = new Set(rules.roles);
	return context.files.flatMap((file) => {
		if (hasRole(file, "manifest")) return themeFindings(context, file, rules.themeCapability);
		if (file.role === undefined || !roles.has(file.role.id)) return [];
		return /\.(?:css|html)$/.test(file.path)
			? textFindings(context, file.path, settings)
			: inlineFindings(context, file.path, settings);
	});
}
