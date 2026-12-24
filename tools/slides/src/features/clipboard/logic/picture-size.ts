/** The size of a picture in pixels. */
interface PixelSize {
	readonly width: number;
	readonly height: number;
}

/** Where a PNG file's first chunk gives its width and height, and a GIF file its own. */
const PNG_SIZE = 16;
const GIF_SIZE = 6;

/** The JPEG markers that start a frame, which gives the size: all from C0 to CF but the tables among them. */
const FRAME_MARKERS = { first: 0xc0, last: 0xcf };
const TABLE_MARKERS: ReadonlySet<number> = new Set([0xc4, 0xc8, 0xcc]);

function isFrame(marker: number): boolean {
	const { first, last } = FRAME_MARKERS;
	return marker >= first && marker <= last && !TABLE_MARKERS.has(marker);
}

/** The size that a JPEG file's frame gives. Its segments come one after another, each with its length. */
function jpegSize(view: DataView): PixelSize {
	let at = 2;
	while (view.getUint8(at) === 0xff) {
		const marker = view.getUint8(at + 1);
		// Any number of bytes FF may come before a marker.
		if (marker === 0xff) at += 1;
		else if (isFrame(marker))
			return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
		else at += 2 + view.getUint16(at + 2);
	}
	return { width: 0, height: 0 };
}

function sizeIn(view: DataView, extension: string): PixelSize {
	if (extension === ".png") {
		return { width: view.getUint32(PNG_SIZE), height: view.getUint32(PNG_SIZE + 4) };
	}
	if (extension === ".gif") {
		return { width: view.getUint16(GIF_SIZE, true), height: view.getUint16(GIF_SIZE + 2, true) };
	}
	return jpegSize(view);
}

/** The size of the PNG, GIF or JPEG picture that a file holds, told apart by the extension of its kind, or undefined for a damaged one. */
export function pictureSize(bytes: Uint8Array, extension: string): PixelSize | undefined {
	try {
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const size = sizeIn(view, extension);
		return size.width > 0 && size.height > 0 ? size : undefined;
	} catch {
		// The file ends before it gives its size.
		return undefined;
	}
}
