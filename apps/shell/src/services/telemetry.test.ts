import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A fresh copy of the module, since its allowances live for the whole page. */
async function freshTelemetry() {
	vi.resetModules();
	return import("./telemetry.ts");
}

describe("usage events", () => {
	const fetchMock = vi.fn<typeof fetch>();
	beforeEach(() => {
		vi.useFakeTimers();
		fetchMock.mockReset();
		fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
		vi.stubGlobal("fetch", fetchMock);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it("go to the analytics service without cookies", async () => {
		const { send } = await freshTelemetry();
		send("example", "file_inspected", { files: 1 });
		expect(fetchMock).toHaveBeenCalledOnce();
		const [url, init] = fetchMock.mock.calls[0] ?? [];
		expect(url).toBe("/api/telemetry");
		expect(init).toMatchObject({ method: "POST", credentials: "omit", keepalive: true });
		expect(JSON.parse(String(init?.body))).toEqual({
			tool: "example",
			name: "file_inspected",
			props: { files: 1 },
		});
	});

	it("carry a desktop window's token, so its program passes them on", async () => {
		const { send } = await freshTelemetry();
		send("example", "file_inspected");
		const sent = () => new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers);
		expect(sent().has("X-Openware-Window")).toBe(false);
		vi.stubGlobal("openwareWindow", Object.freeze({ app: "example", token: "c0ffee" }));
		send("example", "file_inspected");
		expect(sent().get("X-Openware-Window")).toBe("c0ffee");
		expect(sent().get("Content-Type")).toBe("application/json");
	});

	it("are dropped beyond a burst, then let through again at one a second", async () => {
		const { send, SEND_BURST, SEND_REFILL_MS } = await freshTelemetry();
		for (let sent = 0; sent < SEND_BURST * 5; sent += 1) send("example", "moved");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST);

		vi.advanceTimersByTime(SEND_REFILL_MS - 1);
		send("example", "moved");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST);
		vi.advanceTimersByTime(1);
		send("example", "moved");
		send("example", "moved");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST + 1);

		vi.advanceTimersByTime(SEND_REFILL_MS * 3);
		for (let sent = 0; sent < 10; sent += 1) send("example", "moved");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST + 4);
	});

	it("never get more than a full burst back, however long an app was quiet", async () => {
		const { send, SEND_BURST, SEND_REFILL_MS } = await freshTelemetry();
		for (let sent = 0; sent < SEND_BURST; sent += 1) send("example", "moved");
		vi.advanceTimersByTime(SEND_BURST * SEND_REFILL_MS * 10);
		for (let sent = 0; sent < SEND_BURST * 3; sent += 1) send("example", "moved");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST * 2);
	});

	it("count each app on its own", async () => {
		const { send, SEND_BURST } = await freshTelemetry();
		for (let sent = 0; sent < SEND_BURST + 5; sent += 1) send("example", "moved");
		send("viewer", "opened");
		expect(fetchMock).toHaveBeenCalledTimes(SEND_BURST + 1);
	});

	it("stay in the console log even when they are not sent", async () => {
		const { record, send, SEND_BURST } = await freshTelemetry();
		for (let sent = 0; sent < SEND_BURST + 3; sent += 1) {
			record("example", "moved");
			send("example", "moved");
		}
		expect(window.openwareTelemetry?.()).toHaveLength(SEND_BURST + 3);
	});
});
