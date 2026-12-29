import { answerCall } from "./agent/calls.ts";
import { createOpenware, type Openware } from "./client.ts";
import { OpenwareError } from "./errors.ts";
import { type ConnectMessage, PROTOCOL, PROTOCOL_VERSION } from "./protocol.ts";
import { type Catalog, direction, setLanguage } from "./text.ts";
import { applyTheme } from "./theme.ts";
import { followTouch } from "./touch.ts";
import { createPortTransport } from "./transport.ts";

export interface ConnectOptions {
	/** Apply shell theme tokens to the document root and follow theme changes. Defaults to true. */
	applyTheme?: boolean;
	/** How long to wait for the shell to accept the connection. Defaults to 10 seconds. */
	timeoutMs?: number;
}

/** Connects the tool to the shell that hosts it. Call once, at startup. */
export async function connect(options: ConnectOptions = {}): Promise<Openware> {
	if (window.parent === window) {
		throw new OpenwareError("UNAVAILABLE", "The tool must run inside the shell");
	}
	followTouch(document);
	const channel = new MessageChannel();
	const transport = createPortTransport(channel.port1, { answer: answerCall });
	const message: ConnectMessage = {
		protocol: PROTOCOL,
		version: PROTOCOL_VERSION,
		type: "connect",
		calls: true,
	};
	window.parent.postMessage(message, "*", [channel.port2]);

	const ready = await withTimeout(transport.ready, options.timeoutMs ?? 10_000);
	const openware = createOpenware(transport, ready);
	if (options.applyTheme !== false && ready.theme !== null) {
		applyTheme(ready.theme, document.documentElement);
		openware.ui.onThemeChange((theme) => applyTheme(theme, document.documentElement));
	}
	await show(ready.language);
	openware.ui.onLanguageChange(show);
	return openware;
}

/** The catalog the tool's build holds for a language, beside its page. */
async function catalog(code: string): Promise<Catalog> {
	const response = await fetch(new URL(`locales/${code}.json`, document.baseURI));
	if (!response.ok) throw new Error(`The tool has no catalog for ${code}`);
	return (await response.json()) as Catalog;
}

/** Shows the tool in the shell's language. A tool with no catalog for it stays as it was. */
async function show(code: string): Promise<void> {
	try {
		await setLanguage(code, catalog);
	} catch {
		return;
	}
	document.documentElement.lang = code;
	document.documentElement.dir = direction();
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new OpenwareError("TIMEOUT", "The shell did not accept the connection")),
			timeoutMs,
		);
		promise.then((value) => {
			clearTimeout(timer);
			resolve(value);
		}, reject);
	});
}
