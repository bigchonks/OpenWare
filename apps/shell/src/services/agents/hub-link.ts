import { type FromHub, HUB_CLOSED, type ToHub } from "@openware/platform/agent-messages";
import { PING, PONG } from "@openware/platform/live-messages";
import { apiJson } from "../api.ts";
import { programWindow } from "../desktop-window.ts";

const RETRY_MS = [1_000, 5_000, 15_000, 60_000];
const PING_MS = 40_000;

/** A way to the hub, as a WebSocket has it. */
export interface Line {
	onopen: (() => void) | null;
	onmessage: ((event: { data: string }) => void) | null;
	onclose: ((event: { code: number }) => void) | null;
	send(message: string): void;
	close(): void;
}

function socketLine(): Line {
	const address = new URL("/api/agents/join", location.href);
	address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
	return new WebSocket(address) as Line;
}

/** Asks again and again: a program's window has no WebSocket to the website. */
function polledLine(): Line {
	const page = crypto.randomUUID();
	const sent: string[] = [];
	let over = false;
	const end = (code: number) => {
		if (over) return;
		over = true;
		line.onclose?.({ code });
	};
	async function poll(): Promise<void> {
		const messages = sent.splice(0);
		try {
			const answer = await apiJson<{ messages: string[]; over: boolean }>("POST", "/agents/poll", {
				page,
				messages,
			});
			for (const data of answer.messages) if (!over) line.onmessage?.({ data });
			if (answer.over) end(HUB_CLOSED.none);
		} catch {
			end(1006);
		}
	}
	const line: Line = {
		onopen: null,
		onmessage: null,
		onclose: null,
		send(message) {
			sent.push(message);
			// What came of a call goes at once. The hub then lets go of the request that waits.
			queueMicrotask(() => {
				if (sent.length > 0) void poll();
			});
		},
		close: () => {
			over = true;
		},
	};
	queueMicrotask(async () => {
		line.onopen?.();
		while (!over) await poll();
	});
	return line;
}

export interface HubLinkOptions {
	hear: (message: FromHub) => void;
	/** The connection is gone: no AI app can ask anything now. */
	lost: () => void;
	connect?: () => Line;
}

/** This page's connection to the account's hub, for as long as an AI app is let in. */
export class HubLink {
	private readonly options: HubLinkOptions;
	private line: Line | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private pinging: ReturnType<typeof setInterval> | undefined;
	private failures = 0;
	private wanted = false;

	constructor(options: HubLinkOptions) {
		this.options = options;
	}

	/** Connects, unless it is connected. Without an AI app the hub ends it, until this is called again. */
	open(): void {
		this.wanted = true;
		if (this.line !== undefined) return;
		clearTimeout(this.timer);
		const connect = this.options.connect ?? (programWindow() === null ? socketLine : polledLine);
		const line = connect();
		this.line = line;
		line.onopen = () => {
			clearInterval(this.pinging);
			if (programWindow() === null) this.pinging = setInterval(() => line.send(PING), PING_MS);
		};
		line.onmessage = ({ data }) => {
			if (this.line !== line || data === PONG) return;
			this.failures = 0;
			this.options.hear(JSON.parse(data) as FromHub);
		};
		line.onclose = ({ code }) => {
			if (this.line === line) this.closed(code);
		};
	}

	say(message: ToHub): void {
		this.line?.send(JSON.stringify(message));
	}

	close(): void {
		this.wanted = false;
		const { line } = this;
		this.line = undefined;
		clearTimeout(this.timer);
		clearInterval(this.pinging);
		line?.close();
		if (line !== undefined) this.options.lost();
	}

	private closed(code: number): void {
		this.line = undefined;
		clearInterval(this.pinging);
		this.options.lost();
		if (!this.wanted || code === HUB_CLOSED.none) return;
		const wait = RETRY_MS[this.failures] ?? RETRY_MS.at(-1);
		this.failures += 1;
		this.timer = setTimeout(() => this.open(), wait);
	}
}
