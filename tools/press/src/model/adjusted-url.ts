import { type Accessor, createMemo, createSignal } from "solid-js";
import { adjustPixels, changesPixels, lookKey } from "./adjust-pixels.ts";
import { currentDocument } from "./document.ts";
import { canDraw } from "./draw-picture.ts";
import { imageUrl } from "./image-url.ts";
import type { PictureLook } from "./picture-look.ts";
import { drawnPng } from "./png-file.ts";
import { readPixels } from "./read-pixels.ts";

/** The most pixels along a side of a picture that the window shows with its look, which keeps changing it quick. */
const SHOWN_PIXELS = 1600;

/** The same for one with a transparent colour, which would blend with those beside it as the picture gets smaller. */
const EXACT_PIXELS = 4096;

/** How many times its own size a picture is drawn at, where it is made of lines. */
const LINE_DETAIL = 2;

/** How many adjusted pictures are kept. */
const MOST_KEPT = 64;

/** The address of an adjusted picture, undefined until it is made, and null for one that cannot be. */
type MadeUrl = Accessor<string | null | undefined>;

const made = new Map<string, MadeUrl>();

/** A number for each image file, by which its adjusted pictures are kept. */
const numbers = new WeakMap<Uint8Array, number>();
let lastNumber = 0;

function numberOf(bytes: Uint8Array): number {
	const known = numbers.get(bytes);
	if (known !== undefined) return known;
	lastNumber += 1;
	numbers.set(bytes, lastNumber);
	return lastNumber;
}

/** The making of adjusted pictures, one after another, as each takes much memory. */
let making: Promise<void> = Promise.resolve();

async function makeUrl(
	bytes: Uint8Array,
	look: PictureLook,
	scale: number,
): Promise<string | null> {
	const most = look.clearColour === null ? SHOWN_PIXELS : EXACT_PIXELS;
	const pixels = await readPixels(bytes, { scale, most });
	if (pixels === undefined) return null;
	adjustPixels(pixels, look);
	return URL.createObjectURL(await drawnPng(pixels));
}

/** Forgets the adjusted picture that was asked for first, once there are too many. */
function forgetOldest(): void {
	const [oldest] = made;
	if (made.size <= MOST_KEPT || oldest === undefined) return;
	const [key, url] = oldest;
	const address = url();
	made.delete(key);
	if (typeof address === "string") URL.revokeObjectURL(address);
}

/** The address of the image at a path with its pixels changed by a look, which is made once it is asked for. */
function adjustedUrl(path: string, bytes: Uint8Array, look: PictureLook): MadeUrl {
	const key = `${numberOf(bytes)} ${lookKey(look)}`;
	const known = made.get(key);
	if (known !== undefined) return known;
	const [url, setUrl] = createSignal<string | null>();
	const scale = path.toLowerCase().endsWith(".svg") ? LINE_DETAIL : 1;
	making = making.then(async () => {
		setUrl(await makeUrl(bytes, look, scale).catch(() => null));
	});
	made.set(key, url);
	forgetOldest();
	return url;
}

/** An image of the document, and what changes how it looks. */
export interface LookedPicture {
	readonly path: string;
	readonly look?: PictureLook | undefined;
}

/** What shows a picture now. */
interface ShownUrl {
	readonly path: string;
	readonly url: string | undefined;
}

function shownUrl({ path, look }: LookedPicture, before: ShownUrl | undefined): ShownUrl {
	const plain = { path, url: imageUrl(path) };
	const bytes = currentDocument().pack.parts.get(path);
	const isPlain = look === undefined || !changesPixels(look) || !canDraw();
	if (isPlain || !(bytes instanceof Uint8Array)) return plain;
	const url = adjustedUrl(path, bytes, look)();
	if (url === undefined) return before?.path === path ? before : plain;
	return url === null ? plain : { path, url };
}

/** The address of a picture as its look has it. While that is made, the picture shows as it did before. */
export function createPictureUrl(picture: Accessor<LookedPicture>): Accessor<string | undefined> {
	const shown = createMemo<ShownUrl | undefined>((before) => shownUrl(picture(), before));
	return () => shown()?.url;
}
