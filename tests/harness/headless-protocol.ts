import type { JsonValue, OtherPerson, SessionSave } from "../../packages/tool-sdk/src/types.ts";

/** The command headless-child.ts takes besides a tool's own: it gives the request's session a fresh
 * start, as closing the tool and opening it again does. Its `platform` arg, a PlatformStart, is what
 * the session finds on its platform; without it, a new session on an empty device. */
export const NEW_SESSION = "openware.new-session";

/** The command that ends the request's session in headless-child.ts, freeing what it holds. */
export const END_SESSION = "openware.end-session";

/** The command that gives what the request's session in headless-child.ts has handed its platform: a PlatformRecord. */
export const PLATFORM = "openware.platform";

/**
 * The command that gives the request's session the document as somebody else changed it: its args are
 * an OthersChange. It answers once the session has taken it in.
 */
export const OTHERS = "openware.others";

/** A document other people share with the session: its state and scratch files, the state both were made from, and who the others are and where. */
export interface OthersChange extends PlatformStart {
	base: unknown;
	people: OtherPerson[];
}

/** What a browser tool's session finds on its platform as it starts (HeadlessPlatform in the SDK's headless module). */
export interface PlatformStart {
	/** What session.state.load answers: the state the session was last saved with, or null for a new session. */
	readonly state: JsonValue | null;
	/** The tool's scratch files on this device, by path. */
	readonly scratch: Readonly<Record<string, Uint8Array>>;
}

/** What a browser tool's session has handed its platform: `state` is what session.state.load answers now, and `scratch` the files now. */
export interface PlatformRecord extends PlatformStart {
	/** Every session.state.save call of the session, in order, each with its state and title. */
	readonly saves: readonly SessionSave[];
	/** Where the session last said its person is (session.showPlace), or null. */
	readonly place: JsonValue;
}

/** Binary data the encoding carries, by the name of its type. */
const BINARY = new Set([
	"ArrayBuffer",
	"DataView",
	"Int8Array",
	"Uint8Array",
	"Uint8ClampedArray",
	"Int16Array",
	"Uint16Array",
	"Int32Array",
	"Uint32Array",
	"Float16Array",
	"Float32Array",
	"Float64Array",
	"BigInt64Array",
	"BigUint64Array",
]);

/** Whether a value is an object that holds only its own entries, such as JSON gives. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (value === null || typeof value !== "object") return false;
	const prototype: unknown = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

/**
 * `value` as JSON can carry it, for headless-child.ts and validation.ts to exchange. What JSON
 * lacks travels as {"$": kind, "v": ...}: undefined, NaN, the infinities, -0, bigints, dates, maps,
 * sets and binary data. An object with a "$" key of its own travels inside {"$": "object"}. Other
 * objects keep their own entries, as JSON keeps them; functions and symbols become undefined.
 */
export function encode(value: unknown): unknown {
	if (typeof value === "number" && !Number.isFinite(value)) {
		return { $: "number", v: String(value) };
	}
	if (typeof value === "number" && Object.is(value, -0)) return { $: "number", v: "-0" };
	if (typeof value === "bigint") return { $: "bigint", v: String(value) };
	if (typeof value === "function" || typeof value === "symbol" || value === undefined) {
		return { $: "undefined" };
	}
	return value === null || typeof value !== "object" ? value : encodeObject(value);
}

function encodeObject(value: object): unknown {
	if (Array.isArray(value)) return Array.from(value, encode);
	if (value instanceof Date) return { $: "date", v: encode(value.getTime()) };
	if (value instanceof Map) return { $: "map", v: Array.from(value, (entry) => entry.map(encode)) };
	if (value instanceof Set) return { $: "set", v: Array.from(value, encode) };
	if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
		const view = ArrayBuffer.isView(value) ? value : new Uint8Array(value);
		const bytes = Buffer.from(view.buffer, view.byteOffset, view.byteLength);
		return { $: Object.prototype.toString.call(value).slice(8, -1), v: bytes.toString("base64") };
	}
	const entries = Object.entries(value).map(([key, item]) => [key, encode(item)]);
	const object = Object.fromEntries(entries);
	return Object.hasOwn(value, "$") ? { $: "object", v: object } : object;
}

function binary(kind: string, base64: string): unknown {
	const bytes = Buffer.from(base64, "base64");
	const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	if (kind === "ArrayBuffer") return buffer;
	const type = (globalThis as Record<string, unknown>)[kind] as new (data: ArrayBuffer) => unknown;
	return new type(buffer);
}

function decodeEntries(value: unknown): Record<string, unknown> {
	const entries = Object.entries(value as object).map(([key, item]) => [key, decode(item)]);
	return Object.fromEntries(entries);
}

/** A value that `encode` gave, as it was. Throws on anything `encode` does not give. */
export function decode(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(decode);
	if (!isPlainObject(value)) return value;
	const { $: kind, v } = value;
	if (kind === undefined) return decodeEntries(value);
	if (kind === "undefined") return undefined;
	if (kind === "number") return Number(v);
	if (kind === "bigint") return BigInt(v as string);
	if (kind === "date") return new Date(decode(v) as number);
	if (kind === "map") {
		return new Map((v as unknown[][]).map(([key, item]) => [decode(key), decode(item)]));
	}
	if (kind === "set") return new Set((v as unknown[]).map(decode));
	if (kind === "object") return decodeEntries(v);
	if (typeof kind === "string" && BINARY.has(kind) && typeof v === "string") return binary(kind, v);
	throw new Error(`A message holds a value of an unknown kind: ${String(kind).slice(0, 40)}`);
}
