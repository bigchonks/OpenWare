import { beforeAll, describe, expect, it } from "vitest";
import { masterKey, open, seal, sealedSize } from "../src/file-cipher.ts";

type Bytes = Uint8Array<ArrayBuffer>;
const PIECE = 256 * 1024;
const NAME = "users/ada/one";
let key: CryptoKey;

beforeAll(async () => {
	key = await masterKey(new Uint8Array(32).fill(1));
});

const all = async (stream: ReadableStream): Promise<Bytes> =>
	new Uint8Array(await new Response(stream).arrayBuffer());

/** The bytes in chunks of an awkward size, as a network gives them. */
function arriving(bytes: Bytes, chunk = 70_001): ReadableStream<Uint8Array> {
	let at = 0;
	return new ReadableStream({
		pull(controller) {
			if (at >= bytes.length) return controller.close();
			controller.enqueue(bytes.slice(at, at + chunk));
			at += chunk;
		},
	});
}

function contents(size: number): Bytes {
	const bytes = new Uint8Array(size);
	for (let at = 0; at < size; at += 65_536) crypto.getRandomValues(bytes.subarray(at, at + 65_536));
	return bytes;
}

const sealed = (bytes: Bytes, name = NAME) => all(seal(key, name, arriving(bytes), bytes.length));
const opened = async (bytes: Bytes, name = NAME, with_ = key) =>
	all(await open(with_, name, arriving(bytes)));

describe("sealed files", () => {
	it.each([0, 1, PIECE - 1, PIECE, PIECE + 1, 3 * PIECE, 3 * PIECE + 5])(
		"gives back a file of %i bytes, sealed to the size announced",
		async (size) => {
			const file = contents(size);
			const stored = await sealed(file);
			expect(stored.length).toBe(sealedSize(size));
			expect(Buffer.from(await opened(stored)).equals(file)).toBe(true);
		},
	);

	it("holds nothing readable, and nothing alike for the same file twice", async () => {
		const file = new TextEncoder().encode("a private letter ".repeat(50));
		const [first, second] = [await sealed(file), await sealed(file)];
		expect(Buffer.from(first).includes("private")).toBe(false);
		expect(Buffer.from(first.slice(33)).equals(second.slice(33))).toBe(false);
	});

	it("does not open with another key or under another name", async () => {
		const stored = await sealed(contents(100));
		const other = await masterKey(new Uint8Array(32).fill(2));
		await expect(opened(stored, NAME, other)).rejects.toThrow();
		await expect(opened(stored, "users/grace/one")).rejects.toThrow();
	});

	it("does not open a file that was changed, cut off, reordered or added to", async () => {
		const stored = await sealed(contents(2 * PIECE + 10));
		const piece = PIECE + 16;
		const part = (number: number) => stored.slice(33 + number * piece, 33 + (number + 1) * piece);
		const joined = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
		const changed = stored.slice();
		changed[stored.length - 1] = (changed.at(-1) as number) ^ 1;
		for (const wrong of [
			changed,
			stored.slice(0, 33 + piece),
			stored.slice(0, 33 + 2 * piece),
			stored.slice(0, 20),
			new Uint8Array(0),
			joined(stored.slice(0, 33), part(1), part(0), part(2)),
			joined(stored, new Uint8Array(1)),
		])
			await expect(opened(wrong)).rejects.toThrow();
	});

	it("refuses contents that are not of the size announced", async () => {
		for (const size of [4, 6])
			await expect(all(seal(key, NAME, arriving(contents(5)), size))).rejects.toThrow("announced");
	});

	it("stops reading the storage when the reader goes away", async () => {
		const stored = await sealed(contents(5 * PIECE));
		let stopped = false;
		let at = 0;
		const watched = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(stored.slice(at, at + 70_001));
				at += 70_001;
			},
			cancel() {
				stopped = true;
			},
		});
		await (await open(key, NAME, watched)).cancel();
		expect(stopped).toBe(true);
	});

	it("takes only a key of 32 bytes", () => {
		expect(() => masterKey(new Uint8Array(16))).toThrow("32 bytes");
	});
});
