const PICTURE = /\.(avif|gif|jpe?g|png|svg|webp)$/i;

/**
 * Vite's assetsInlineLimit for a tool. A small picture may become a data: URL. The tool's content
 * policy (headers.ts) blocks any other file loaded from one, such as a dictionary or a font.
 */
export const inlined = (file: string): false | undefined =>
	PICTURE.test(file) ? undefined : false;
