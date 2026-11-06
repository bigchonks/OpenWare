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
