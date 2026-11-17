// Runs before the stylesheet, so a stored Light or System choice paints in its colours at once.
// src/services/theme.ts reads the same key and takes over when the bundle has loaded.
{
	let stored = null;
	try {
		stored = localStorage.getItem("suite.theme");
	} catch {
		// Storage can be unavailable in private windows; the page then opens dark.
	}
	const light =
		stored === "light" ||
		(stored === "system" && !matchMedia("(prefers-color-scheme: dark)").matches);
	if (light) {
		const root = document.documentElement;
		root.dataset.theme = "light";
		root.style.colorScheme = "light";
		document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#f4f4f4");
	}
}
