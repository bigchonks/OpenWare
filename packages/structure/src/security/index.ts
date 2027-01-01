import { buildContext } from "../check/context.ts";
import { pathScope } from "../check/scope.ts";
import {
	type Context,
	compareFindings,
	type Finding,
	hasRole,
	onlyChanged,
	type ToolFile,
} from "../check/types.ts";
import { loadStructure } from "../config.ts";
import { globalFindings } from "./globals.ts";
import { htmlFindings } from "./html.ts";
import { encodedLiteralFindings, escapeFindings, longLineFindings } from "./obfuscation.ts";
import { sinkFindings } from "./sinks.ts";

const TOOL_HTML = /^tools\/[^/]+\/index\.html$/;

export interface SecurityOptions {
	/**
	 * Only scan the tools these paths lie in, and only report findings for files under them
	 * (absolute, or relative to `cwd`).
	 */
	paths?: string[];
	cwd?: string;
	/** The files that changed, when only those are to be scanned: each is judged by itself. */
	changed?: string[];
}

export interface SecurityResult {
	findings: Finding[];
	filesChecked: number;
}

/** Files that no user receives and the AI security review leaves out, so nothing may load them. */
const NOT_SHIPPED = ["unit-test", "e2e-test", "bench", "bench-flow", "bench-source"];

/** Whether a path is a file of the same tool as `file` that the app may ship. */
function ownFiles(context: Context, file: ToolFile): (path: string) => boolean {
	return (path) => {
		const target = context.byPath.get(path);
		if (target === undefined || target.tool !== file.tool || target.role === undefined)
			return false;
		return !hasRole(target, ...NOT_SHIPPED);
	};
}

function fileFindings(context: Context, file: ToolFile): Finding[] | undefined {
	const source = context.sources.get(file.path);
	const isOwnFile = ownFiles(context, file);
	if (source !== undefined) {
		const text = context.read(file.path);
		const buildConfig = hasRole(file, "vite-config");
		return [
			...globalFindings(file.path, source),
			...sinkFindings(file.path, source, { isOwnFile, buildConfig }),
			...encodedLiteralFindings(file.path, source),
			...escapeFindings(file.path, text),
			...longLineFindings(file.path, text),
		];
	}
	if (file.link === true || !TOOL_HTML.test(file.path)) return undefined;
	const text = context.read(file.path);
	return [...htmlFindings(file.path, text, isOwnFile), ...longLineFindings(file.path, text)];
}

/** A window reached two ways on one line, such as `window.WebSocket`, is one finding. */
function withoutRepeats(findings: Finding[]): Finding[] {
	const seen = new Set<string>();
	return findings.filter((item) => {
		const key = `${item.file}\n${item.line}\n${item.rule}\n${item.message}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/**
 * Static security scan of the TypeScript files and index.html of every tool under tools/, or of
 * the tools that `options.paths` name. Files are parsed, never run.
 */
export function checkSecurity(root: string, options: SecurityOptions = {}): SecurityResult {
	const scope = pathScope(root, options.paths, options.cwd);
	const context = buildContext(root, loadStructure(root), scope.tools);
	const changed = options.changed === undefined ? undefined : new Set(options.changed);
	const scanned = onlyChanged({ ...context, changed }).files.flatMap((file) => {
		if (file.tool === "" || scope.tools?.has(file.tool) === false) return [];
		const found = fileFindings(context, file);
		return found === undefined ? [] : [found];
	});
	const findings = withoutRepeats(scanned.flat()).filter((item) => scope.includes(item.file));
	return { findings: findings.sort(compareFindings), filesChecked: scanned.length };
}
