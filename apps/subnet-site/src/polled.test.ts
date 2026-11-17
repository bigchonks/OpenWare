import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "./errors.ts";
import { createPolled, type Polled, type PolledOptions, REFRESH_MS } from "./polled.ts";

const TARGET: Connection = {
	baseUrl: "http://coordinator.test",
	token: "",
	service: "coordinator",
};

let dispose = () => {};

function polled<T>(
	fetcher: (connection: Connection) => Promise<T>,
	options?: PolledOptions<T>,
	connection: () => Connection = () => TARGET,
): Polled<T> {
	return createRoot((stop) => {
		dispose = stop;
		return createPolled(connection, fetcher, options);
	});
}

/** Lets the pending load, and nothing later, finish. */
const settle = () => vi.advanceTimersByTimeAsync(0);

function setHidden(hidden: boolean): void {
	Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
	document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	dispose();
	dispose = () => {};
	Reflect.deleteProperty(document, "hidden");
	vi.useRealTimers();
});

describe("createPolled", () => {
	it("loads at once and again on every interval", async () => {
		const fetcher = vi.fn(async () => ({ seq: 1 }));
		const resource = polled(fetcher);
		await settle();
		expect(resource.value()).toEqual({ seq: 1 });
		expect(resource.updatedAt()).not.toBeNull();

		await vi.advanceTimersByTimeAsync(REFRESH_MS);
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it("keeps the value's identity when the answer has not changed", async () => {
		let rows = [{ seq: 1 }];
		const resource = polled(async () => structuredClone(rows));
		await settle();
		const first = resource.value();
		const loadedAt = resource.updatedAt();

		await vi.advanceTimersByTimeAsync(REFRESH_MS);
		expect(resource.value()).toBe(first);
		expect(resource.updatedAt()).not.toBe(loadedAt);

		rows = [{ seq: 1 }, { seq: 2 }];
		await vi.advanceTimersByTimeAsync(REFRESH_MS);
		expect(resource.value()).toEqual(rows);
	});

	it("keeps the last value and reports the error when a refresh fails", async () => {
		const fetcher = vi.fn<() => Promise<string>>().mockResolvedValueOnce("loaded");
		fetcher.mockRejectedValue(new Error("The coordinator is restarting."));
		const resource = polled(fetcher);
		await settle();
		await vi.advanceTimersByTimeAsync(REFRESH_MS);
		expect(resource.value()).toBe("loaded");
		expect(resource.error()).toBe("The coordinator is restarting.");
		expect(resource.loading()).toBe(false);
	});

	it("does not load on the timer while the tab is hidden, and catches up when it shows", async () => {
		const fetcher = vi.fn(async () => "loaded");
		polled(fetcher);
		await settle();
		setHidden(true);
		await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
		expect(fetcher).toHaveBeenCalledTimes(1);

		setHidden(false);
		await settle();
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it("does not reload a tab that shows again within the interval", async () => {
		const fetcher = vi.fn(async () => "loaded");
		polled(fetcher);
		await settle();
		setHidden(true);
		await vi.advanceTimersByTimeAsync(REFRESH_MS / 2);
		setHidden(false);
		await settle();
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it("stops the timer once the value is settled, and still refreshes on request", async () => {
		const fetcher = vi.fn(async () => ({ status: "finalized" }));
		const resource = polled(fetcher, { settled: (round) => round.status === "finalized" });
		await settle();
		expect(resource.polling()).toBe(false);
		await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
		expect(fetcher).toHaveBeenCalledTimes(1);

		await resource.refresh();
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it("polls again after the key moves on from a settled value", async () => {
		const [number, setNumber] = createSignal(1);
		const fetcher = vi.fn(async () => ({ number: number(), final: number() === 1 }));
		const resource = polled(fetcher, { key: number, settled: (round) => round.final });
		await settle();
		expect(resource.polling()).toBe(false);

		setNumber(2);
		expect(resource.value()).toBeNull();
		await settle();
		expect(resource.value()).toEqual({ number: 2, final: false });
		await vi.advanceTimersByTimeAsync(REFRESH_MS);
		expect(fetcher).toHaveBeenCalledTimes(3);
	});

	it("keeps the previous key's value while the next loads, when asked to", async () => {
		const [page, setPage] = createSignal(0);
		const resource = polled(async () => `page ${page()}`, {
			key: page,
			keepValueAcrossKeys: true,
		});
		await settle();
		setPage(1);
		expect(resource.value()).toBe("page 0");
		await settle();
		expect(resource.value()).toBe("page 1");
	});

	it("drops the value when the connection changes, whatever the key", async () => {
		const [target, setTarget] = createSignal(TARGET);
		const resource = polled(
			async (connection) => connection.baseUrl,
			{ keepValueAcrossKeys: true },
			target,
		);
		await settle();
		setTarget({ ...TARGET, baseUrl: "http://other.test" });
		expect(resource.value()).toBeNull();
		await settle();
		expect(resource.value()).toBe("http://other.test");
	});

	it("requests nothing while it is not enabled", async () => {
		const [enabled, setEnabled] = createSignal(false);
		const fetcher = vi.fn(async () => "loaded");
		const resource = polled(fetcher, { enabled });
		await vi.advanceTimersByTimeAsync(REFRESH_MS * 2);
		await resource.refresh();
		expect(fetcher).not.toHaveBeenCalled();
		expect(resource.loading()).toBe(false);

		setEnabled(true);
		await settle();
		expect(resource.value()).toBe("loaded");

		setEnabled(false);
		expect(resource.value()).toBeNull();
		expect(resource.updatedAt()).toBeNull();
	});

	it("drops an answer that arrives after it is switched off", async () => {
		const [enabled, setEnabled] = createSignal(true);
		let answer = (_value: string) => {};
		const resource = polled(() => new Promise<string>((resolve) => (answer = resolve)), {
			enabled,
		});
		await settle();
		expect(resource.loading()).toBe(true);
		setEnabled(false);
		expect(resource.loading()).toBe(false);
		answer("late");
		await settle();
		expect(resource.value()).toBeNull();
	});

	it("stops loading once it is disposed", async () => {
		const fetcher = vi.fn(async () => "loaded");
		polled(fetcher);
		await settle();
		dispose();
		await vi.advanceTimersByTimeAsync(REFRESH_MS * 2);
		setHidden(false);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});
});
