import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStartWatch, START_TIMEOUT_MS } from "./tool-start.ts";

describe("app start watch", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	function watch() {
		return createRoot((dispose) => ({ ...createStartWatch(), dispose }));
	}

	it("is ready once the bridge connects", () => {
		const start = watch();
		expect(start.state()).toBe("starting");
		start.connected();
		vi.advanceTimersByTime(START_TIMEOUT_MS);
		expect(start.state()).toBe("ready");
	});

	it("fails after 15 seconds without a connection", () => {
		const start = watch();
		vi.advanceTimersByTime(START_TIMEOUT_MS - 1);
		expect(start.state()).toBe("starting");
		vi.advanceTimersByTime(1);
		expect(start.state()).toBe("failed");
	});

	it("keeps starting after stop, until the app is shown", () => {
		const start = watch();
		start.stop();
		vi.advanceTimersByTime(START_TIMEOUT_MS * 2);
		expect(start.state()).toBe("starting");
		start.connected();
		expect(start.state()).toBe("ready");
	});

	it("still becomes ready when the app connects late", () => {
		const start = watch();
		vi.advanceTimersByTime(START_TIMEOUT_MS);
		start.connected();
		expect(start.state()).toBe("ready");
	});

	it("stops its timer when the frame goes away", () => {
		const start = watch();
		start.dispose();
		vi.advanceTimersByTime(START_TIMEOUT_MS);
		expect(start.state()).toBe("starting");
	});
});
