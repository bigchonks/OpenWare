/** A part of a JPEG file before its pixels, such as its frame or its Exif data. */
interface JpegSegment {
	/** The second byte of its marker, which tells its kind. */
	readonly marker: number;
	/** Where what it holds starts, after its length. */
	readonly start: number;
}

/** The segments of a JPEG file, which come one after another, each with its length. Throws where the file ends inside one. */
export function* jpegSegments(view: DataView): Generator<JpegSegment> {
	let at = 2;
	while (view.getUint8(at) === 0xff) {
		const marker = view.getUint8(at + 1);
		// Any number of bytes FF may come before a marker.
		if (marker === 0xff) at += 1;
		else {
			yield { marker, start: at + 4 };
			at += 2 + view.getUint16(at + 2);
		}
	}
}
