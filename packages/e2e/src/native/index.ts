import { test as base } from "@playwright/test";
import { NativeApp } from "./app.ts";

export { fixturePath, type LaunchOptions, NativeApp } from "./app.ts";
export { Atspi, type Box, type NodeRef, type State } from "./atspi.ts";
export { DEVICES, type Recording, recordOutput } from "./devices.ts";
export { input, type Modifier, type MouseButton, xdotoolKey } from "./input.ts";
export { ATSPI_ROLES, NativeLocator, type Query, type Role } from "./locator.ts";

export interface NativeFixtures {
	/** The tool, launched fresh with an empty home folder for each test and ended after it. */
	app: NativeApp;
}

/** Playwright's test runner for native tools: no browser, the app on the session's display. */
export const test = base.extend<NativeFixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
	app: async ({}, use) => {
		const launched: NativeApp[] = [];
		const app = await NativeApp.launch();
		launched.push(app);
		await use(app);
		for (const each of launched) await each.kill().catch(() => undefined);
	},
});

export { expect } from "@playwright/test";
