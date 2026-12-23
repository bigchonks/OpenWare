// Compound files (OLE2), which an encrypted Office file is, read as far as the names of their streams.

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** The sector number that ends a chain, and the one that marks a FAT entry as free. */
const END_OF_CHAIN = 0xfffffffe;
const FREE = 0xffffffff;

/** Whether `bytes` start as a compound file (OLE2, the container of an encrypted Office file) does. */
export function isCompoundFile(bytes: Uint8Array): boolean {
	return SIGNATURE.every((byte, index) => bytes[index] === byte);
}

/** The file allocation table: for each sector, the next one in its chain. */
function allocationTable(data: DataView, sectorSize: number): number[] {
	const table: number[] = [];
	for (let entry = 0; entry < 109; entry++) {
		const sector = data.getUint32(0x4c + entry * 4, true);
		if (sector === FREE) break;
		const start = (sector + 1) * sectorSize;
		for (let at = start; at < start + sectorSize; at += 4) table.push(data.getUint32(at, true));
	}
	return table;
}

/** The sectors of the chain that starts at `first`, in order. */
function chain(table: readonly number[], first: number): number[] {
	const sectors: number[] = [];
	for (let sector = first; sector !== END_OF_CHAIN && sectors.length < table.length; ) {
		sectors.push(sector);
		sector = table[sector] ?? END_OF_CHAIN;
	}
	return sectors;
}

/** The names of a compound file's streams, read from its directory. Throws on a file that is not one. */
export function compoundStreams(bytes: Uint8Array): string[] {
	if (!isCompoundFile(bytes)) throw new Error("Not a compound file: its signature is missing");
	const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const sectorSize = 2 ** data.getUint16(0x1e, true);
	const table = allocationTable(data, sectorSize);
	const names: string[] = [];
	for (const sector of chain(table, data.getUint32(0x30, true))) {
		const start = (sector + 1) * sectorSize;
		for (let entry = start; entry < start + sectorSize; entry += 128) {
			const length = data.getUint16(entry + 0x40, true);
			const stream = bytes[entry + 0x42] === 2;
			if (!stream || length < 2) continue;
			const name = bytes.subarray(entry, entry + length - 2);
			names.push(new TextDecoder("utf-16le").decode(name));
		}
	}
	return names;
}
