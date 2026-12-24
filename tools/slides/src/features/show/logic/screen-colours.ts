/** What the show has on its screen. */
type Screen = "slide" | "black" | "white" | "end";

/** The colours that the show draws its screen and the text on it with. They are its own, whatever the theme. */
export function screenColours(screen: Screen): { background: string; color: string } {
	const [black, white] = ["#000000", "#FFFFFF"];
	return screen === "white"
		? { background: white, color: black }
		: { background: black, color: white };
}
