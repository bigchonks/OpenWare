import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenware } from "./client.ts";
import { isOpenwareError } from "./errors.ts";
import { PROTOCOL_VERSION, type RequestMessage } from "./protocol.ts";
import { themeFor } from "./theme.ts";
import { createPortTransport, type PortTransport } from "./transport.ts";

let open: PortTransport[] = [];

function pair(timeoutMs?: number) {
	const channel = new MessageChannel();
	const transport = createPortTransport(
		channel.port1,
		timeoutMs === undefined ? {} : { timeoutMs },
	);
	open.push(transport);
	return { transport, shell: channel.port2 };
}

afterEach(() => {
	for (const transport of open) transport.close();
	open = [];
	vi.useRealTimers();
});

describe("createPortTransport", () => {
	it("resolves requests with the matching response", async () => {
		const { transport, shell } = pair();
		shell.onmessage = (event: MessageEvent<RequestMessage>) => {
			const { id, method } = event.data;
			shell.postMessage({ type: "response", id, ok: true, result: { method } });
		};
		await expect(transport.request("user.current", null)).resolves.toEqual({
			method: "user.current",
		});
	});

	it("rejects with an OpenwareError on error responses", async () => {
		const { transport, shell } = pair();
		shell.onmessage = (event: MessageEvent<RequestMessage>) => {
			shell.postMessage({
				type: "response",
				id: event.data.id,
				ok: false,
				error: { code: "CAPABILITY_DENIED", message: "no" },
			});
		};
		const error = await transport.request("user.current", null).catch((caught: unknown) => caught);
		expect(isOpenwareError(error) && error.code).toBe("CAPABILITY_DENIED");
	});

	it("times out non-interactive requests", async () => {
		const { transport } = pair(20);
		const error = await transport.request("user.current", null).catch((caught: unknown) => caught);
		expect(isOpenwareError(error) && error.code).toBe("TIMEOUT");
	});

	it("does not time out interactive requests", async () => {
		const { transport } = pair(10);
		const outcome = await Promise.race([
			transport.request("ui.dialog", { title: "t", message: "m" }).then(() => "settled"),
			new Promise((resolve) => setTimeout(() => resolve("waiting"), 50)),
		]);
		expect(outcome).toBe("waiting");
	});

	it("does not time out a cloud save, which lasts as long as the upload", async () => {
		const { transport, shell } = pair(10);
		shell.onmessage = (event: MessageEvent<RequestMessage>) => {
			const { id } = event.data;
			setTimeout(() => {
				shell.postMessage({ type: "response", id, ok: true, result: { id: "file-1" } });
			}, 50);
		};
		const save = { name: "mix.wav", data: new Uint8Array(4) };
		await expect(transport.request("cloud.save", save)).resolves.toEqual({ id: "file-1" });
	});

	it("delivers events and updates the theme", async () => {
		const { transport, shell } = pair();
		const ready = {
			type: "ready" as const,
			version: PROTOCOL_VERSION,
			toolId: "t",
			capabilities: ["ui.theme" as const],
			theme: themeFor("light"),
			language: "en",
		};
		const openware = createOpenware(transport, ready);
		const changed = new Promise((resolve) => openware.ui.onThemeChange(resolve));
		shell.postMessage({ type: "event", name: "ui.theme.changed", data: themeFor("dark") });
		await changed;
		expect(openware.ui.theme().mode).toBe("dark");
	});

	it("ignores malformed messages", async () => {
		const { transport, shell } = pair();
		shell.onmessage = (event: MessageEvent<RequestMessage>) => {
			shell.postMessage("garbage");
			shell.postMessage({ type: "response", id: event.data.id, ok: true, result: 1 });
		};
		await expect(transport.request("user.current", null)).resolves.toBe(1);
	});
});
