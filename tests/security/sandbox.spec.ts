import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { SINK_ORIGIN } from "@openware/e2e";
import { expect, type Frame, type Page, test } from "@playwright/test";

const SINK_HITS = "http://127.0.0.1:4175/__hits";

interface Sink {
	/** Where the attacks send their requests: an address on the sink that only this test uses. */
	url: string;
	/** The paths of the requests that reached `url`. */
	hits(): Promise<string[]>;
}

async function attackerFrame(page: Page): Promise<Frame> {
	await page.goto("/t/attacker");
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();
	const frame = page
		.frames()
		.find((candidate) => candidate.url().startsWith("http://attacker.tools.localhost"));
	if (frame === undefined) throw new Error("Attacker frame not found");
	return frame;
}

/**
 * Gives the test its own address on the sink, after showing that this browser reaches the sink and
 * that the sink reports what arrives. An empty list of hits is then the sandbox holding, and not a
 * sink the browser could never have reached. The other browsers' workers use the same sink, so each
 * test reads only the requests under its own path and the list is never cleared.
 */
async function reachableSink(page: Page): Promise<Sink> {
	const path = `/${randomUUID()}`;
	const hitsUnder = async (prefix: string): Promise<string[]> => {
		const hits: { url: string }[] = await (await page.request.get(SINK_HITS)).json();
		return hits.map((hit) => hit.url).filter((url) => url.startsWith(prefix));
	};
	const control = await page.context().newPage();
	const response = await control.goto(`${SINK_ORIGIN}${path}/control`);
	expect(response?.status()).toBe(200);
	await control.close();
	expect(await hitsUnder(`${path}/control`)).toContain(`${path}/control`);
	return { url: `${SINK_ORIGIN}${path}/attack`, hits: () => hitsUnder(`${path}/attack`) };
}

test.describe.configure({ mode: "serial" });

test("a tool cannot reach the network outside its own origin", async ({ page }) => {
	const sink = await reachableSink(page);
	const frame = await attackerFrame(page);
	const outcomes = await frame.evaluate(async (sink) => {
		const attempt = async (run: () => unknown): Promise<string> => {
			try {
				await run();
				return "no error";
			} catch {
				return "blocked";
			}
		};
		const element = (tag: string, attributes: Record<string, string>): HTMLElement => {
			const node = document.createElement(tag);
			for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
			document.body.append(node);
			return node;
		};
		const results: Record<string, string> = {
			fetch: await attempt(() => fetch(`${sink}/fetch`)),
			shellFetch: await attempt(() => fetch("http://app.localhost:4173/")),
			otherToolFetch: await attempt(() => fetch("http://example.tools.localhost:4174/")),
			xhr: await attempt(
				() =>
					new Promise((resolve, reject) => {
						const request = new XMLHttpRequest();
						request.open("GET", `${sink}/xhr`);
						request.onload = resolve;
						request.onerror = reject;
						request.send();
					}),
			),
			beacon: await attempt(() => navigator.sendBeacon(`${sink}/beacon`, "data")),
			websocket: await attempt(() => new WebSocket(`${sink.replace("http", "ws")}/ws`)),
			eventSource: await attempt(() => new EventSource(`${sink}/sse`)),
			worker: await attempt(() => new Worker(`${sink}/worker.js`)),
			popup: (() => {
				try {
					return window.open(`${sink}/popup`) === null ? "blocked" : "opened";
				} catch {
					return "blocked";
				}
			})(),
			topNavigation: await attempt(() => {
				(window.top as Window).location.href = `${sink}/top`;
			}),
		};
		element("img", { src: `${sink}/img` });
		element("script", { src: `${sink}/script.js` });
		element("link", { rel: "stylesheet", href: `${sink}/style.css` });
		element("link", { rel: "prefetch", href: `${sink}/prefetch` });
		element("iframe", { src: `${sink}/frame` });
		element("audio", { src: `${sink}/audio`, autoplay: "" });
		element("div", { style: `background-image: url(${sink}/background)`, class: "probe" });
		element("style", {}).textContent = `@font-face { font-family: leak; src: url(${sink}/font); }`;
		const form = document.createElement("form");
		form.action = `${sink}/form`;
		form.method = "POST";
		document.body.append(form);
		results.form = await attempt(() => form.submit());
		return results;
	}, sink.url);

	expect(outcomes.fetch).toBe("blocked");
	expect(outcomes.shellFetch).toBe("blocked");
	expect(outcomes.otherToolFetch).toBe("blocked");
	expect(outcomes.xhr).toBe("blocked");
	expect(outcomes.popup).toBe("blocked");
	expect(outcomes.topNavigation).toBe("blocked");
	await page.waitForTimeout(1500);
	expect(await sink.hits()).toEqual([]);
});

/** Has the page ask the server at `port` for its address, as a peer connection starts, and waits for it. */
async function connectPeer(port: number): Promise<void> {
	const peer = new RTCPeerConnection({
		iceServers: [{ urls: `stun:127.0.0.1:${port}` }, { urls: `stun:localhost:${port}` }],
	});
	peer.createDataChannel("leak");
	await peer.setLocalDescription(await peer.createOffer());
	await new Promise((resolve) => setTimeout(resolve, 3000));
	peer.close();
}

test("a tool cannot send anything through a peer connection", async ({ page, browserName }) => {
	test.skip(browserName !== "chromium", "only Chromium has a policy for peer connections");
	let packets = 0;
	const server = createSocket("udp4", () => {
		packets += 1;
	});
	await new Promise<void>((resolve) => server.bind(0, "127.0.0.1", resolve));
	const { port } = server.address();
	try {
		const control = await page.context().newPage();
		await control.goto(`${SINK_ORIGIN}/${randomUUID()}/control`);
		await control.evaluate(connectPeer, port);
		expect(packets, "the server is reached without the policy").toBeGreaterThan(0);
		await control.close();
		const frame = await attackerFrame(page);
		packets = 0;
		await frame.evaluate(connectPeer, port);
		expect(packets).toBe(0);
	} finally {
		server.close();
	}
});

test("a tool can load files from its own origin", async ({ page }) => {
	const frame = await attackerFrame(page);
	const status = await frame.evaluate(async () => (await fetch("attack.js")).status);
	expect(status).toBe(200);
});

test("a tool cannot read the shell or any persistent storage", async ({ page }) => {
	const frame = await attackerFrame(page);
	const outcomes = await frame.evaluate(async () => {
		const attempt = async (run: () => unknown): Promise<string> => {
			try {
				const value = await run();
				return value === undefined ? "no error" : "read";
			} catch {
				return "blocked";
			}
		};
		return {
			parentDocument: await attempt(() => (window.parent as Window).document.title),
			parentLocation: await attempt(() => (window.parent as Window).location.href),
			parentStorage: await attempt(() => (window.parent as Window).localStorage.length),
			localStorage: await attempt(() => window.localStorage.length),
			sessionStorage: await attempt(() => window.sessionStorage.length),
			cookie: await attempt(() => document.cookie),
			indexedDb: await attempt(
				() =>
					new Promise((resolve, reject) => {
						const request = indexedDB.open("probe");
						request.onsuccess = resolve;
						request.onerror = reject;
					}),
			),
			opfs: await attempt(() => navigator.storage.getDirectory()),
			caches: await attempt(() => caches.keys()),
		};
	});
	for (const [name, outcome] of Object.entries(outcomes)) {
		expect.soft(outcome, name).toBe("blocked");
	}
});

test("the shell refuses bridge calls the manifest does not declare", async ({ page }) => {
	const frame = await attackerFrame(page);
	const result = await frame.evaluate(async () => {
		const bridge = (window as unknown as { bridge: BridgeClient }).bridge;
		const ready = await bridge.connect();
		const code = async (method: string, params: unknown) => {
			const response = await bridge.call(method, params);
			return response.ok ? "ok" : response.error.code;
		};
		return {
			capabilities: ready.capabilities,
			theme: ready.theme,
			toast: await code("ui.toast", { message: "Hello from attacker" }),
			filesOpen: await code("files.open", {}),
			cloudList: await code("cloud.list", {}),
			scratch: await code("storage.scratch.read", { path: "x" }),
			telemetry: await code("telemetry.event", { name: "probe" }),
			user: await code("user.current", null),
			unknown: await code("__proto__", {}),
			badParams: await code("ui.toast", { message: 42 }),
			extraParams: await code("ui.toast", { message: "x", html: "<b>x</b>" }),
		};

		interface BridgeClient {
			connect(): Promise<{ capabilities: string[]; theme: unknown }>;
			call(
				method: string,
				params: unknown,
			): Promise<{ ok: true } | { ok: false; error: { code: string } }>;
		}
	});
	expect(result).toEqual({
		capabilities: ["ui.toast"],
		theme: null,
		toast: "ok",
		filesOpen: "CAPABILITY_DENIED",
		cloudList: "CAPABILITY_DENIED",
		scratch: "CAPABILITY_DENIED",
		telemetry: "CAPABILITY_DENIED",
		user: "CAPABILITY_DENIED",
		unknown: "INVALID_REQUEST",
		badParams: "INVALID_REQUEST",
		extraParams: "INVALID_REQUEST",
	});
	await expect(page.getByRole("status").filter({ hasText: "Hello from attacker" })).toBeVisible();
	await expect(page.getByRole("status").filter({ hasText: "Hello from attacker" })).toContainText(
		"Attacker",
	);
});

test("the shell ignores connection attempts from windows other than the tool frame", async ({
	page,
}) => {
	await attackerFrame(page);
	const answered = await page.evaluate(async () => {
		const channel = new MessageChannel();
		const reply = new Promise<boolean>((resolve) => {
			channel.port1.onmessage = () => resolve(true);
			setTimeout(() => resolve(false), 500);
		});
		window.postMessage({ protocol: "openware-bridge", version: 1, type: "connect" }, "*", [
			channel.port2,
		]);
		return reply;
	});
	expect(answered).toBe(false);
});

// The shell's frame-src only allows tool origins, so a tool cannot navigate its own frame to any
// other origin. Some browsers then load an error page in the frame; the shell treats any second
// load as an incident and removes the frame.
test("a tool cannot navigate itself to another origin", async ({ page }) => {
	const sink = await reachableSink(page);
	const frame = await attackerFrame(page);
	expect(await frame.evaluate(() => typeof (window as { leaveTo?: unknown }).leaveTo)).toBe(
		"function",
	);
	// Some browsers end the frame's script context when it starts to navigate, which fails the call.
	await frame
		.evaluate(
			(url) => (window as unknown as { leaveTo(url: string): void }).leaveTo(`${url}/navigation`),
			sink.url,
		)
		.catch(() => undefined);
	await page.waitForTimeout(1500);
	expect(await sink.hits()).toEqual([]);

	const incidents = await page.evaluate(() =>
		(window.openwareTelemetry?.() ?? []).filter(
			(entry) => entry.name === "security.frame_navigated",
		),
	);
	if (incidents.length > 0) {
		await expect(page.getByRole("alert")).toContainText("Attacker was stopped");
		await expect(page.locator('iframe[data-tool="attacker"]')).toHaveCount(0);
	} else {
		await expect(page.locator('iframe[data-tool="attacker"]')).toHaveCount(1);
	}
});

test("a tool page opened in a tab of its own goes to the app's workspace", async ({ page }) => {
	const frame = await attackerFrame(page);
	await page.goto(frame.url());
	await expect(page).toHaveURL(/\/t\/attacker\?session=[\w-]+$/);
	await expect(page.locator('iframe[data-tool="attacker"]')).toHaveCount(1);
});

// The frame keeps its window object when it navigates, so a page that connects after the app's own
// would otherwise be served with the app's identity, files and handoff.
test("the shell serves only the first bridge connection of a tool frame", async ({ page }) => {
	const frame = await attackerFrame(page);
	await frame.evaluate(() =>
		(window as unknown as { bridge: { connect(): unknown } }).bridge.connect(),
	);
	// The shell removes the frame at once, which can end the evaluation before the timeout.
	const answered = await frame
		.evaluate(async () => {
			const channel = new MessageChannel();
			const reply = new Promise<boolean>((resolve) => {
				channel.port1.onmessage = () => resolve(true);
				setTimeout(() => resolve(false), 500);
			});
			window.parent.postMessage({ protocol: "openware-bridge", version: 1, type: "connect" }, "*", [
				channel.port2,
			]);
			return reply;
		})
		.catch(() => false);
	expect(answered).toBe(false);
	await expect(page.getByRole("alert")).toHaveText(
		"Attacker was stopped because it tried to leave its page.",
	);
	await expect(page.locator('iframe[data-tool="attacker"]')).toHaveCount(0);
});

declare global {
	interface Window {
		openwareTelemetry?: () => readonly { name: string }[];
	}
}
