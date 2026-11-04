import { buildContext } from "../check/context.ts";
import { compareFindings, type Finding } from "../check/types.ts";
import { loadStructure } from "../config.ts";
import { globalFindings } from "./globals.ts";
import { htmlFindings } from "./html.ts";
import { encodedLiteralFindings, escapeFindings, longLineFindings } from "./obfuscation.ts";
import { sinkFindings } from "./sinks.ts";

const TOOL_HTML = /^tools\/[^/]+\/index\.html$/;

export interface SecurityResult {
	findings: Finding[];
	filesChecked: number;
}

/**
 * Static security scan of every TypeScript file and index.html under tools/. Files are parsed,
 * never run.
 */
export function checkSecurity(root: string): SecurityResult {
	const context = buildContext(root, loadStructure(root));
	const files = context.files.filter((file) => file.tool !== "");
	const scanned = files.flatMap((file) => {
		const source = context.sources.get(file.path);
		if (source !== undefined) {
			const text = context.read(file.path);
			return [
				[
					...globalFindings(file.path, source),
					...sinkFindings(file.path, source),
					...encodedLiteralFindings(file.path, source),
					...escapeFindings(file.path, text),
					...longLineFindings(file.path, text),
				],
			];
		}
		if (!TOOL_HTML.test(file.path)) return [];
		const text = context.read(file.path);
		return [[...htmlFindings(file.path, text), ...longLineFindings(file.path, text)]];
	});
	return { findings: scanned.flat().sort(compareFindings), filesChecked: scanned.length };
}
