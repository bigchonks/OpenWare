// How a user file is stored: encrypted here, so the storage it goes to holds nothing readable.
//
//   1 byte    the version of this format
//   32 bytes  a random salt
//   pieces    256 KB of the file each, sealed with AES-256-GCM, the last one with what is left
//
// The key of a file comes from the master key, the salt and the name the file is stored under, so a
// file put in another's place does not open. Each piece is sealed with its number and whether it is
// the last, so neither does one with pieces moved, repeated or cut off.

const VERSION = 1;
const SALT = 32;
const HEADER = 1 + SALT;
const PIECE = 256 * 1024;
const TAG = 16;
export const MASTER_KEY_BYTES = 32;

type Bytes = Uint8Array<ArrayBuffer>;

export function masterKey(bytes: Bytes): Promise<CryptoKey> {
	if (bytes.length !== MASTER_KEY_BYTES)
		throw new Error(`The key of the user files must have ${MASTER_KEY_BYTES} bytes`);
	return crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveKey"]);
}

function fileKey(master: CryptoKey, salt: Bytes, name: string): Promise<CryptoKey> {
	const info = new TextEncoder().encode(`openware user file ${name}`);
	return crypto.subtle.deriveKey(
		{ name: "HKDF", hash: "SHA-256", salt, info },
		master,
		{ name: "AES-GCM", length: 256 },
		false,
		["encrypt", "decrypt"],
	);
}

function pieceSettings(number: number, last: boolean) {
	const iv = new Uint8Array(12);
	new DataView(iv.buffer).setUint32(7, number);
	iv[11] = last ? 1 : 0;
	return { name: "AES-GCM", iv, tagLength: 8 * TAG };
}

/** How many bytes a file of `size` bytes takes once sealed. */
export const sealedSize = (size: number): number =>
	HEADER + size + TAG * Math.max(1, Math.ceil(size / PIECE));

/**
 * The source cut into blocks of the size `sizeOf` gives each, of which only the last may be shorter
 * or empty. A block is only good until the next one is asked for.
 */
async function* blocks(source: ReadableStream<Uint8Array>, sizeOf: (index: number) => number) {
	const reader = source.getReader();
	const buffer = new Uint8Array(PIECE + TAG);
	let index = 0;
	let held = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			let rest = value;
			while (rest.length > 0) {
				if (held === sizeOf(index)) {
					yield { bytes: buffer.subarray(0, held), last: false };
					index += 1;
					held = 0;
				}
				const taken = rest.subarray(0, sizeOf(index) - held);
				buffer.set(taken, held);
				held += taken.length;
				rest = rest.subarray(taken.length);
			}
		}
		yield { bytes: buffer.subarray(0, held), last: true };
	} finally {
		await reader.cancel().catch(() => {});
	}
}

/**
 * A stream of what a generator yields, made only as fast as it is read. A generator that has not
 * begun does nothing when it is ended, so `stop` lets go of what it would have read.
 */
export function streamOf(
	chunks: AsyncGenerator<Uint8Array>,
	stop: () => Promise<unknown> = async () => {},
): ReadableStream<Uint8Array> {
	return new ReadableStream<Uint8Array>(
		{
			async pull(controller) {
				const { done, value } = await chunks.next();
				if (done) controller.close();
				else controller.enqueue(value);
			},
			async cancel() {
				await chunks.return(undefined);
				await stop();
			},
		},
		{ highWaterMark: 0 },
	);
}

/** The file as it is stored under `name`. Fails when the source does not have `size` bytes. */
export function seal(
	master: CryptoKey,
	name: string,
	source: ReadableStream<Uint8Array>,
	size: number,
): ReadableStream<Uint8Array> {
	async function* sealed(): AsyncGenerator<Uint8Array> {
		const salt = crypto.getRandomValues(new Uint8Array(SALT));
		const key = await fileKey(master, salt, name);
		yield new Uint8Array([VERSION, ...salt]);
		let number = 0;
		let total = 0;
		for await (const { bytes, last } of blocks(source, () => PIECE)) {
			total += bytes.length;
			if (total > size || (last && total !== size))
				throw new Error(`The contents do not have the ${size} bytes announced`);
			yield new Uint8Array(await crypto.subtle.encrypt(pieceSettings(number, last), key, bytes));
			number += 1;
		}
	}
	return streamOf(sealed(), async () => {
		if (!source.locked) await source.cancel();
	});
}

/**
 * The file that was stored under `name`. Its first piece is checked before this returns, and a
 * piece that is not as it was sealed ends the stream with an error.
 */
export async function open(
	master: CryptoKey,
	name: string,
	source: ReadableStream<Uint8Array>,
): Promise<ReadableStream<Uint8Array>> {
	async function* opened(): AsyncGenerator<Uint8Array> {
		let key: CryptoKey | undefined;
		let number = 0;
		for await (const { bytes, last } of blocks(source, (i) => (i === 0 ? HEADER : PIECE + TAG))) {
			if (key === undefined) {
				if (last || bytes[0] !== VERSION) throw new Error(`${name} is not a sealed file`);
				key = await fileKey(master, bytes.slice(1), name);
				continue;
			}
			yield new Uint8Array(await crypto.subtle.decrypt(pieceSettings(number, last), key, bytes));
			number += 1;
		}
	}
	const pieces = opened();
	const first = await pieces.next();
	async function* all(): AsyncGenerator<Uint8Array> {
		if (!first.done) yield first.value;
		yield* pieces;
	}
	return streamOf(all(), () => pieces.return(undefined));
}
