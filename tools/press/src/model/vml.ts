import type { XmlElement } from "./xml.ts";

/** The namespaces of the elements that VML draws with, for the element around them. */
export const VML_NAMESPACES = {
	"xmlns:v": "urn:schemas-microsoft-com:vml",
	"xmlns:o": "urn:schemas-microsoft-com:office:office",
	"xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
} as const;

/** The points in the units that lengths have. */
const UNITS: Readonly<Record<string, number>> = {
	pt: 1,
	px: 0.75,
	pc: 12,
	in: 72,
	cm: 72 / 2.54,
	mm: 72 / 25.4,
};

/** How many parts VML divides a whole and a degree into where it counts in fixed-point numbers. */
const FIXED_PARTS = 65_536;

/** The colours that VML has names for. */
const NAMED_COLOURS: Readonly<Record<string, string>> = {
	black: "#000000",
	silver: "#C0C0C0",
	gray: "#808080",
	white: "#FFFFFF",
	maroon: "#800000",
	red: "#FF0000",
	purple: "#800080",
	fuchsia: "#FF00FF",
	green: "#008000",
	lime: "#00FF00",
	olive: "#808000",
	yellow: "#FFFF00",
	navy: "#000080",
	blue: "#0000FF",
	teal: "#008080",
	aqua: "#00FFFF",
};

/** The properties that an element's style sets, by their names. */
export function vmlStyle(holder: XmlElement): ReadonlyMap<string, string> {
	const written = (holder.attributes.style ?? "").split(";");
	return new Map(
		written.map((property) => {
			const [name = "", ...value] = property.split(":");
			return [name.trim().toLowerCase(), value.join(":").trim()] as const;
		}),
	);
}

/** A length in points, or undefined where it is none. */
export function vmlLength(value: string | undefined): number | undefined {
	const [, number = "", unit = "pt"] = /^(-?[\d.]+)\s*([a-z]*)$/i.exec(value ?? "") ?? [];
	const length = Number.parseFloat(number) * (UNITS[unit.toLowerCase() || "pt"] ?? Number.NaN);
	return Number.isFinite(length) ? length : undefined;
}

/** A share of a whole, which is written as .5, 50% or 32768f. */
export function vmlShare(value: string | undefined, usual: number): number {
	const share = Number.parseFloat(value ?? "");
	if (value === undefined || !Number.isFinite(share)) return usual;
	if (value.endsWith("%")) return share / 100;
	return value.endsWith("f") ? share / FIXED_PARTS : share;
}

/** An angle in degrees from 0 up to 360, which is written as 315 or -2949120fd. */
export function vmlDegrees(value: string | undefined): number {
	const angle = Number.parseFloat(value ?? "");
	if (!Number.isFinite(angle)) return 0;
	const degrees = value?.endsWith("fd") ? angle / FIXED_PARTS : angle;
	return ((degrees % 360) + 360) % 360;
}

/** A colour as #RRGGBB, which may have its place in the theme written after it, or `usual` where it is none. */
export function vmlColour(value: string | undefined, usual: string): string {
	const [written = ""] = (value ?? "").trim().toLowerCase().split(/\s/);
	const named = Object.hasOwn(NAMED_COLOURS, written) ? NAMED_COLOURS[written] : undefined;
	if (named !== undefined) return named;
	const full = /^#[0-9a-f]{3}$/.test(written) ? written.replace(/[0-9a-f]/g, "$&$&") : written;
	return /^#[0-9a-f]{6}$/.test(full) ? full.toUpperCase() : usual;
}
