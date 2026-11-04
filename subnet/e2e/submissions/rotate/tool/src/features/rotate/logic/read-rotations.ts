import { PDFDocument } from "pdf-lib";

/** Each page's current rotation in degrees, or null when the data is not a readable PDF. */
export async function readRotations(data: ArrayBuffer): Promise<number[] | null> {
	try {
		const document = await PDFDocument.load(new Uint8Array(data));
		return document.getPages().map((page) => page.getRotation().angle);
	} catch {
		return null;
	}
}
