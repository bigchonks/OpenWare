import { createSuite, type Suite } from "./client.ts";
import { SuiteError } from "./errors.ts";
import { type ConnectMessage, PROTOCOL, PROTOCOL_VERSION } from "./protocol.ts";
import { applyTheme } from "./theme.ts";
import { createPortTransport } from "./transport.ts";

export interface ConnectOptions {
	/** Apply shell theme tokens to the document root and follow theme changes. Defaults to true. */
	applyTheme?: boolean;
	/** How long to wait for the shell to accept the connection. Defaults to 10 seconds. */
	timeoutMs?: number;
}

/** Connects the tool to the shell that hosts it. Call once, at startup. */
export async function connect(options: ConnectOptions = {}): Promise<Suite> {
	if (window.parent === window) {
		throw new SuiteError("UNAVAILABLE", "The tool must run inside the shell");
	}
	const channel = new MessageChannel();
	const transport = createPortTransport(channel.port1);
	const message: ConnectMessage = {
		protocol: PROTOCOL,
		version: PROTOCOL_VERSION,
		type: "connect",
	};
	window.parent.postMessage(message, "*", [channel.port2]);

	const ready = await withTimeout(transport.ready, options.timeoutMs ?? 10_000);
	const suite = createSuite(transport, ready);
	if (options.applyTheme !== false && ready.theme !== null) {
		applyTheme(ready.theme, document.documentElement);
		suite.ui.onThemeChange((theme) => applyTheme(theme, document.documentElement));
	}
	return suite;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new SuiteError("TIMEOUT", "The shell did not accept the connection")),
			timeoutMs,
		);
		promise.then((value) => {
			clearTimeout(timer);
			resolve(value);
		}, reject);
	});
}
