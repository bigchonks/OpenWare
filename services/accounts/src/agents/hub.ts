import {
	type AgentConnection,
	type FromHub,
	HUB_CLOSED,
	type PageDocument,
	type ToHub,
} from "@openware/platform/agent-messages";
import { sha256Hex } from "../crypto.ts";
import { HubFiles } from "./hub-files.ts";

/** The part of a Durable Object's storage that is used here. */
export interface HubStorage {
	get<T>(key: string): Promise<T | undefined>;
	put(key: string, value: unknown): Promise<void>;
	delete(keys: string[]): Promise<unknown>;
	list<T>(options: { prefix: string }): Promise<Map<string, T>>;
	deleteAll(): Promise<void>;
	setAlarm(time: number): Promise<void>;
}

/** A page of the person's that is connected. */
export interface Page {
	id: string;
	send(message: string): void;
	close(code: number, reason: string): void;
}

/** What came of a call, as the AI app reads it. */
export interface CallAnswer {
	ok: boolean;
	text: string;
}

interface Kept extends AgentConnection {
	hash: string;
}

/** A sign-in the person approved, until the AI app trades its code. */
interface Code {
	name: string;
	client: string;
	redirect: string;
	challenge: string;
	expires: number;
}

const CONNECTION = "connection:";
const CODE = "code:";
const PAUSED = "paused";
const CODE_MS = 5 * 60_000;
const MOST_CONNECTIONS = 20;
/** How often the time an AI app was last used is written down. */
const USED_MS = 10 * 60_000;
/** An AI app that asked for nothing this long has to be let in again. */
const UNUSED_MS = 90 * 24 * 60 * 60_000;
const WHO_MS = 1_500;
/** Longer than a page gives an app to answer. */
const CALL_MS = 185_000;

const NO_PAGE =
	"No Openware page is open. Ask the person to open Openware in their browser, signed in to the same account, then try again.";
const NO_ANSWER =
	"The person's Openware page does not answer. Ask them to reload it, then try again.";
const PAUSED_TEXT =
	"The person paused AI apps in Openware, so nothing was done. Do not try again until they say so.";

interface Waiting<T> {
	resolve: (value: T) => void;
	page: string;
}

type Here = Extract<ToHub, { type: "here" }> & { page: string };

const randomSecret = (): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
};

/** The SHA-256 of a verifier as OAuth writes it: base64url without padding (RFC 7636). */
async function challengeOf(verifier: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	return btoa(String.fromCharCode(...new Uint8Array(digest)))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
}

const isDocument = (value: unknown): value is PageDocument => {
	const { id, title, app } = (value ?? {}) as Record<string, unknown>;
	return [id, title, app].every((text) => typeof text === "string");
};

/** A page's message, or undefined when it is none. */
export function readToHub(text: string): ToHub | undefined {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return undefined;
	}
	const { type, id, ...rest } = (value ?? {}) as Record<string, unknown>;
	if (typeof id !== "string") return undefined;
	const good =
		type === "here"
			? typeof rest.seen === "number" && Array.isArray(rest.open) && rest.open.every(isDocument)
			: type === "answer" && typeof rest.ok === "boolean" && typeof rest.text === "string";
	return good ? (value as ToHub) : undefined;
}

/**
 * Where a person's AI apps meet the pages they have open. It keeps which apps the person let in, by
 * the hash of each one's token, and passes calls on. It never sees a document but in a call.
 */
export class Hub {
	readonly files: HubFiles;
	private readonly storage: HubStorage;
	private readonly pages = new Map<string, Page>();
	private readonly asked = new Map<string, Waiting<Here | undefined>>();
	private readonly calls = new Map<string, Waiting<CallAnswer>>();

	constructor(storage: HubStorage) {
		this.storage = storage;
		this.files = new HubFiles(storage);
	}

	// The apps that are let in

	private async kept(): Promise<Kept[]> {
		const all = await this.storage.list<Kept>({ prefix: CONNECTION });
		const old = [...all].filter(([, { used }]) => Date.now() - used > UNUSED_MS);
		if (old.length > 0) await this.storage.delete(old.map(([key]) => key));
		return [...all.values()]
			.filter(({ used }) => Date.now() - used <= UNUSED_MS)
			.sort((a, b) => b.created - a.created);
	}

	async connections(): Promise<{ connections: AgentConnection[]; paused: boolean }> {
		const connections = (await this.kept()).map(({ hash: _, ...shown }) => shown);
		return { connections, paused: await this.paused() };
	}

	private async paused(): Promise<boolean> {
		return (await this.storage.get<boolean>(PAUSED)) === true;
	}

	async approve(code: Omit<Code, "expires">): Promise<string> {
		const secret = randomSecret();
		const old = await this.storage.list<Code>({ prefix: CODE });
		const over = [...old].filter(([, { expires }]) => expires < Date.now()).map(([key]) => key);
		if (over.length > 0) await this.storage.delete(over);
		const kept: Code = { ...code, expires: Date.now() + CODE_MS };
		await this.storage.put(`${CODE}${await sha256Hex(secret)}`, kept);
		return secret;
	}

	/** Trades a code for a token of the app's own, once. Null when the code or its proof is wrong. */
	async redeem(given: {
		code: string;
		verifier: string;
		client: string;
		redirect: string;
	}): Promise<string | null> {
		const key = `${CODE}${await sha256Hex(given.code)}`;
		const code = await this.storage.get<Code>(key);
		if (code === undefined) return null;
		await this.storage.delete([key]);
		const good =
			code.expires >= Date.now() &&
			code.client === given.client &&
			code.redirect === given.redirect &&
			code.challenge === (await challengeOf(given.verifier));
		if (!good) return null;
		const token = randomSecret();
		const now = Date.now();
		const id = crypto.randomUUID();
		const made: Kept = {
			...{ id, name: code.name, created: now, used: now },
			hash: await sha256Hex(token),
		};
		await this.storage.put(`${CONNECTION}${id}`, made);
		const extra = (await this.kept()).slice(MOST_CONNECTIONS);
		if (extra.length > 0)
			await this.storage.delete(extra.map((connection) => `${CONNECTION}${connection.id}`));
		await this.tellApps();
		return token;
	}

	async disconnect(id: string): Promise<void> {
		await this.storage.delete([`${CONNECTION}${id}`]);
		await this.tellApps();
	}

	async pause(on: boolean): Promise<void> {
		await this.storage.put(PAUSED, on);
		if (on)
			for (const [id, { page }] of this.calls) {
				this.tell(this.pages.get(page), { type: "cancel", id });
				this.settle(id, { ok: false, text: PAUSED_TEXT });
			}
		await this.tellApps();
	}

	/** Forgets everything, as the account is deleted. */
	async gone(): Promise<void> {
		await this.storage.deleteAll();
		for (const page of this.pages.values()) page.close(HUB_CLOSED.none, "The account is gone");
	}

	/** The app a token belongs to, or undefined. */
	async appOf(token: string): Promise<AgentConnection | undefined> {
		const hash = await sha256Hex(token);
		const found = (await this.kept()).find((connection) => connection.hash === hash);
		if (found !== undefined && Date.now() - found.used > USED_MS)
			await this.storage.put(`${CONNECTION}${found.id}`, { ...found, used: Date.now() });
		return found;
	}

	// The pages

	async join(page: Page, known = false): Promise<void> {
		this.pages.set(page.id, page);
		if (!known) await this.tellApps(page);
	}

	leave(id: string): void {
		this.pages.delete(id);
		for (const [asked, { page, resolve }] of this.asked) {
			if (page !== id) continue;
			this.asked.delete(asked);
			resolve(undefined);
		}
		for (const [call, { page }] of this.calls)
			if (page === id)
				this.settle(call, { ok: false, text: "The page was closed while it worked on this" });
	}

	hear(page: string, text: string): void {
		const message = readToHub(text);
		if (message === undefined) {
			this.pages.get(page)?.close(HUB_CLOSED.refused, "Not understood");
			return;
		}
		if (message.type === "answer") {
			if (this.calls.get(message.id)?.page === page)
				this.settle(message.id, { ok: message.ok, text: message.text });
			return;
		}
		const waiting = this.asked.get(message.id);
		if (waiting?.page !== page) return;
		this.asked.delete(message.id);
		waiting.resolve({ ...message, page });
	}

	private tell(page: Page | undefined, message: FromHub): void {
		page?.send(JSON.stringify(message));
	}

	private async tellApps(only?: Page): Promise<void> {
		const { connections, paused } = await this.connections();
		const names = connections.map(({ name }) => name);
		const codes =
			names.length > 0 ? [] : (await this.storage.list<Code>({ prefix: CODE })).values();
		const isAwaited = [...codes].some(({ expires }) => expires > Date.now());
		for (const page of only === undefined ? this.pages.values() : [only])
			if (names.length === 0 && !isAwaited) page.close(HUB_CLOSED.none, "No AI app is connected");
			else this.tell(page, { type: "apps", names, paused });
	}

	private settle(call: string, answer: CallAnswer): void {
		const waiting = this.calls.get(call);
		this.calls.delete(call);
		waiting?.resolve(answer);
	}

	private async who(): Promise<Here[]> {
		const answers = [...this.pages.values()].map(
			(page) =>
				new Promise<Here | undefined>((resolve) => {
					const id = crypto.randomUUID();
					this.asked.set(id, { page: page.id, resolve });
					setTimeout(() => {
						this.asked.delete(id);
						resolve(undefined);
					}, WHO_MS);
					this.tell(page, { type: "who", id });
				}),
		);
		return (await Promise.all(answers)).filter((here) => here !== undefined);
	}

	/** Has the page that holds the document, or the one the person used last, carry out a call. */
	async call(
		app: AgentConnection,
		tool: string,
		args: Record<string, unknown>,
	): Promise<CallAnswer> {
		if (await this.paused()) return { ok: false, text: PAUSED_TEXT };
		if (this.pages.size === 0) return { ok: false, text: NO_PAGE };
		const here = (await this.who()).sort((a, b) => b.seen - a.seen);
		const holds = (page: Here) => page.open.some(({ id }) => id === (args.document ?? args.id));
		const chosen = here.find(holds) ?? here[0];
		if (chosen === undefined) return { ok: false, text: NO_ANSWER };
		const answer = await this.ask(chosen.page, app, tool, args);
		if (tool !== "list_documents" || !answer.ok) return answer;
		const others = here
			.filter((page) => page !== chosen)
			.flatMap(({ open }) => open)
			.filter(({ id }) => !answer.text.includes(id))
			.map(
				({ id, title, app: name }) =>
					`${id}  ${JSON.stringify(title)}  ${name}, open in another page`,
			);
		return { ok: true, text: [answer.text, ...others].join("\n") };
	}

	private ask(
		page: string,
		app: AgentConnection,
		tool: string,
		args: Record<string, unknown>,
	): Promise<CallAnswer> {
		return new Promise((resolve) => {
			const id = crypto.randomUUID();
			const timer = setTimeout(() => {
				this.tell(this.pages.get(page), { type: "cancel", id });
				this.settle(id, { ok: false, text: "The page took too long" });
			}, CALL_MS);
			this.calls.set(id, {
				page,
				resolve: (answer) => {
					clearTimeout(timer);
					resolve(answer);
				},
			});
			const { id: connection, name } = app;
			this.tell(this.pages.get(page), { type: "call", id, app: name, connection, tool, args });
		});
	}
}
