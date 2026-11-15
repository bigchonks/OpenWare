import { test as base } from "@playwright/test";
import { failsOnBase, QUICK_TIMEOUT_MS } from "../quick.ts";
import { NativeApp } from "./app.ts";
import { setWaitTimeout } from "./locator.ts";

export { fixturePath, type LaunchOptions, NativeApp } from "./app.ts";
export { Atspi, type Box, type NodeRef, type State } from "./atspi.ts";
export { DEVICES, type Recording, recordOutput } from "./devices.ts";
export { input, type Modifier, type MouseButton, xdotoolKey } from "./input.ts";
export { ATSPI_ROLES, NativeLocator, type Query, type Role, setWaitTimeout } from "./locator.ts";

export interface NativeFixtures {
	/** The tool, launched fresh with an empty home folder for each test and ended after it. */
	app: NativeApp;
}

/** Playwright's test runner for native tools: no browser, the app on the session's display. */
export const test = base.extend<NativeFixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
	app: async ({}, use, testInfo) => {
		const launched: NativeApp[] = [];
		// Expected to fail, so the worker stays for the next test; the harness reads actual results.
		if (failsOnBase()) testInfo.fail();
		setWaitTimeout();
		const app = await NativeApp.launch();
		launched.push(app);
		// A test that failed on the base gives up on a missing object sooner once the app is up.
		if (failsOnBase()) setWaitTimeout(QUICK_TIMEOUT_MS);
		try {
			await use(app);
		} finally {
			for (const each of launched) await each.kill().catch(() => undefined);
		}
	},
});

export { expect } from "@playwright/test";
