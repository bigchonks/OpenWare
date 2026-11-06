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
		"build:wasm": "suite-tool wasm",
		"build": "vite build",
		"typecheck": "tsc",
		"test": "vitest run --passWithNoTests"
	},
	"dependencies": {
		"@suite/tool-sdk": "catalog:",
		"solid-js": "catalog:"
	},
	"devDependencies": {
		"@solidjs/testing-library": "catalog:",
		"@suite/e2e": "catalog:",
		"@suite/tool-build": "catalog:",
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

const VITE_CONFIG = `import { toolConfig } from "@suite/tool-build";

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

function mainTsx(name: string): string {
	return `import { connect } from "@suite/tool-sdk";
import { render } from "solid-js/web";
import "./main.css";

await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(
		() => (
			<main>
				<h1>${name}</h1>
			</main>
		),
		root,
	);
}
`;
}

/** A starter that follows docs/styling.md: every colour, font and size comes from a theme token. */
const MAIN_CSS = `*,
*::before,
*::after {
	box-sizing: border-box;
}

:root {
	font-family: var(--suite-font-sans);
	font-size: var(--suite-font-size-md);
	line-height: var(--suite-line-height);
	background: var(--suite-bg);
	color: var(--suite-text);
}

body {
	margin: 0;
}

h1,
h2,
h3 {
	margin: 0;
	font-size: var(--suite-font-size-md);
	line-height: var(--suite-line-height-tight);
}

/* The page: the h1 as a toolbar, then the feature panels side by side where they fit. */
main {
	display: flex;
	flex-wrap: wrap;
	align-content: flex-start;
	gap: var(--suite-space-4);
	min-block-size: 100dvh;
	padding: 0 var(--suite-space-4) var(--suite-space-4);
}

main > h1,
.panel-header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--suite-space-2) var(--suite-space-4);
	min-block-size: var(--suite-space-12);
	padding: var(--suite-space-2) var(--suite-space-4);
	box-shadow: inset 0 -1px 0 var(--suite-border);
}

main > h1 {
	position: sticky;
	inset-block-start: 0;
	z-index: var(--suite-z-header);
	flex: 1 1 100%;
	min-block-size: var(--suite-control-height-large);
	margin-inline: calc(-1 * var(--suite-space-4));
	padding-block: var(--suite-space-1);
	background: var(--suite-surface);
	font-size: var(--suite-font-size-lg);
}

/* Each feature is a panel on surface that starts with a .panel-header: its h2, then its actions. */
main > section {
	display: flex;
	flex: 1 1 26rem;
	flex-direction: column;
	gap: var(--suite-space-4);
	min-inline-size: 0;
	padding: var(--suite-space-4);
	background: var(--suite-surface);
	border: 1px solid var(--suite-border);
	border-radius: var(--suite-radius);
}

main > section > * {
	margin: 0;
}

main > section > .panel-header {
	margin: calc(-1 * var(--suite-space-4)) calc(-1 * var(--suite-space-4)) 0;
}

.panel-header h2 {
	margin-inline-end: auto;
}

:where(input:not([type="checkbox"], [type="radio"], [type="range"])),
select,
textarea {
	min-block-size: var(--suite-control-height);
	padding: 0 var(--suite-space-3);
	border: 1px solid var(--suite-border-strong);
	border-radius: var(--suite-radius);
	background: var(--suite-surface-sunken);
	color: var(--suite-text);
	font: inherit;
}

::placeholder {
	color: var(--suite-text-subtle);
}

.field {
	display: grid;
	gap: var(--suite-space-1);
}

/* Buttons, like the shell's: neutral by default, .primary for the main action, .quiet for minor ones. */
button {
	--button-bg: var(--suite-surface-hover);
	--button-bg-hover: var(--suite-surface-active);
	--button-bg-active: color-mix(in srgb, var(--suite-surface-active), var(--suite-text) 10%);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--suite-space-2);
	min-block-size: var(--suite-control-height);
	padding: 0 var(--suite-space-4);
	border: 0;
	border-radius: var(--suite-radius-full);
	background: var(--button-bg);
	color: var(--suite-text);
	font: inherit;
	font-weight: var(--suite-font-weight-medium);
	white-space: nowrap;
	cursor: pointer;
}

button:hover:enabled {
	background: var(--button-bg-hover);
}

button:active:enabled {
	background: var(--button-bg-active);
}

button.primary {
	--button-bg: var(--suite-accent-fill);
	--button-bg-hover: var(--suite-accent-fill-hover);
	--button-bg-active: var(--suite-accent-fill-active);
	color: var(--suite-accent-fill-text);
}

button.quiet {
	--button-bg: transparent;
	--button-bg-hover: var(--suite-surface-hover);
	--button-bg-active: var(--suite-surface-active);
}

button:disabled {
	color: var(--suite-text-subtle);
	cursor: not-allowed;
}

button.primary:disabled {
	background: var(--suite-surface-hover);
}

/* A short message on a status colour's subtle background. */
.notice {
	padding: var(--suite-space-2) var(--suite-space-3);
	border-radius: var(--suite-radius);
	background: var(--suite-info-subtle);
	color: var(--suite-info);
}

.notice--success {
	background: var(--suite-success-subtle);
	color: var(--suite-success);
}

.notice--danger {
	background: var(--suite-danger-subtle);
	color: var(--suite-danger);
}

:focus-visible {
	outline: 2px solid var(--suite-focus);
	outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
	button {
		transition: background-color var(--suite-duration-fast) var(--suite-easing);
	}
}
`;

/** Owner-managed files for `suite new tool`, relative to the tool directory. */
export function toolFiles(id: string, name: string): Files {
	return {
		"tool.yaml": `id: ${id}\nname: ${stringify(name).trim()}\ncapabilities: [ui.theme]\n`,
		"package.json": packageJson(id),
		"tsconfig.json": TSCONFIG,
		"vite.config.ts": VITE_CONFIG,
		"index.html": indexHtml(name),
		"src/main.tsx": mainTsx(name),
		"src/main.css": MAIN_CSS,
	};
}
