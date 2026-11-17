import { readFileSync } from "node:fs";
import { themeFor } from "@suite/tool-sdk";
import { beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
	vi.resetModules();
	localStorage.clear();
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
});

// Each test loads the theme module afresh, which can take seconds while `pnpm check` runs every
// package's tests at once.
const LOADS = { timeout: 20_000 };

async function loadTheme() {
	return (await import("./theme.ts")).themeState;
}

test("dark is the default even when the system prefers light", LOADS, async () => {
	const state = await loadTheme();
	expect(state.preference()).toBe("dark");
	expect(state.theme().mode).toBe("dark");
});

test("a stored system choice follows the system", LOADS, async () => {
	localStorage.setItem("suite.theme", "system");
	const state = await loadTheme();
	expect(state.preference()).toBe("system");
	expect(state.theme().mode).toBe("light");
});

// Read through a variable path: Vite rewrites a literal `new URL(..., import.meta.url)` to a served address.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const FIRST_PAINT = read("../../public/theme-init.js");
const DARK_PAGE = themeFor("dark").tokens.bg ?? "";

/**
 * Runs the script index.html loads ahead of the bundle and returns what it left on the page.
 * `canvas` is the colour scheme set on the root itself, which picks the browser's canvas before
 * the stylesheet arrives; the script sets none for dark, the first scheme index.html declares.
 */
function firstPaint(): { mode: string; pageColour: string | null; canvas: string } {
	const root = document.documentElement;
	delete root.dataset.theme;
	root.removeAttribute("style");
	document.head.innerHTML = `<meta name="theme-color" content="${DARK_PAGE}" />`;
	new Function(FIRST_PAINT)();
	return {
		mode: root.dataset.theme ?? "dark",
		pageColour: document.head.querySelector("meta")?.getAttribute("content") ?? null,
		canvas: root.style.colorScheme,
	};
}

test.each([
	{ stored: null, systemDark: false },
	{ stored: "dark", systemDark: false },
	{ stored: "light", systemDark: true },
	{ stored: "system", systemDark: false },
	{ stored: "system", systemDark: true },
	{ stored: "sepia", systemDark: false },
])(
	"the first paint has the theme the shell then applies: $stored, system dark $systemDark",
	LOADS,
	async ({ stored, systemDark }) => {
		if (stored !== null) localStorage.setItem("suite.theme", stored);
		vi.stubGlobal("matchMedia", () => ({ matches: systemDark, addEventListener: () => undefined }));
		const painted = firstPaint();
		const theme = (await loadTheme()).theme();
		expect(painted).toEqual({
			mode: theme.mode,
			pageColour: theme.tokens.bg,
			canvas: theme.mode === "light" ? "light" : "",
		});
		expect(document.documentElement.style.colorScheme).toBe(theme.mode);
	},
);

test("the first paint stays dark when storage cannot be read", () => {
	vi.stubGlobal("localStorage", {
		getItem: () => {
			throw new DOMException("The operation is insecure.", "SecurityError");
		},
	});
	try {
		expect(firstPaint()).toEqual({ mode: "dark", pageColour: DARK_PAGE, canvas: "" });
	} finally {
		vi.unstubAllGlobals();
	}
});
