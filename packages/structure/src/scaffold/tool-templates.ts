import { stringify } from "yaml";
import type { Files } from "./templates.ts";

function packageJson(id: string): string {
	return `{
	"name": "@tools/${id}",
	"version": "0.0.0",
	"private": true,
	"type": "module",
	"license": "AGPL-3.0-only",
	"scripts": {
		"build:wasm": "openware-tool wasm",
		"build": "vite build",
		"typecheck": "tsc",
		"test": "vitest run --passWithNoTests"
	},
	"dependencies": {
		"@openware/tool-sdk": "catalog:",
		"solid-js": "catalog:"
	},
	"devDependencies": {
		"@solidjs/testing-library": "catalog:",
		"@openware/e2e": "catalog:",
		"@openware/tool-build": "catalog:",
		"jsdom": "catalog:",
		"typescript": "catalog:",
		"vite": "catalog:",
		"vitest": "catalog:"
	}
}
`;
}

const TSCONFIG = `{
	"extends": "../../tsconfig.base.json",
	"compilerOptions": {
		"types": ["vite/client"],
		"paths": { "@crates/*": ["./crates/*/pkg/index.d.ts"] }
	},
	"include": ["src", "tests", "vite.config.ts"]
}
`;

const VITE_CONFIG = `import { toolConfig } from "@openware/tool-build";

export default toolConfig(import.meta.dirname);
`;

function indexHtml(name: string): string {
	return `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<meta name="color-scheme" content="dark light" />
		<title>${name}</title>
	</head>
	<body>
		<div id="root"></div>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
`;
}

const MAIN_TSX = `import { connect } from "@openware/tool-sdk";
import { render } from "solid-js/web";
import { t } from "./text.ts";
import "./main.css";

await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(
		() => (
			<main>
				<h1>{t("tool.name")}</h1>
			</main>
		),
		root,
	);
}
`;

/** The function the interface shows every word with (docs/languages.md). */
const TEXT_TS = `import { createText } from "@openware/tool-sdk/text";
import en from "../locales/en.json" with { type: "json" };

/** The tool's text for a key of locales/en.json, in the language the shell is shown in. */
export const t = createText(en);
`;

/** A starter that adds to Openware stylesheet, which every tool inherits (docs/styling.md). */
const MAIN_CSS = `/* Openware stylesheet gives the page, headings, buttons, inputs, notices and focus rings
   (docs/styling.md). Rules here are the tool's own and win over it. */

/* The page: the tool's name across the top. The first feature replaces it with the frame in src/app/:
   a .toolbar, the .workspace and a .side-panel. */
main {
	min-block-size: 100dvh;
}

main > h1 {
	position: sticky;
	inset-block-start: 0;
	z-index: var(--openware-z-header);
	display: flex;
	align-items: center;
	min-block-size: var(--openware-control-height-large);
	padding: var(--openware-space-1) var(--openware-space-4);
	background: var(--openware-surface);
	box-shadow: inset 0 -1px 0 var(--openware-border);
	font-size: var(--openware-font-size-lg);
}
`;

/** Owner-managed files for `openware new tool`, relative to the tool directory. */
export function toolFiles(id: string, name: string): Files {
	return {
		"tool.yaml": `id: ${id}\nname: ${stringify(name).trim()}\ncapabilities: [ui.theme]\n`,
		"package.json": packageJson(id),
		"tsconfig.json": TSCONFIG,
		"vite.config.ts": VITE_CONFIG,
		"index.html": indexHtml(name),
		"src/main.tsx": MAIN_TSX,
		"src/main.css": MAIN_CSS,
		"src/text.ts": TEXT_TS,
		"locales/en.json": `${JSON.stringify({ "tool.name": name }, null, "\t")}\n`,
	};
}
