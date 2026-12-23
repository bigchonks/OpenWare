import { greyPalette, honeycombPalette } from "../../../model/palette.ts";
import { SwatchGrid } from "../../../shared/ui/swatch-grid.tsx";
import { t } from "../../../text.ts";
import "./standard-colours.css";

/** The Colours dialog's Standard tab: a honeycomb of colours and a row of greys. */
export function StandardColours(props: { onChoose: (hex: string) => void }) {
	const swatch = (hex: string) => ({ label: hex, hex, run: () => props.onChoose(hex) });
	return (
		<div class="standard-colours">
			<SwatchGrid
				label={t("colours.honeycomb")}
				rows={honeycombPalette().map((row) => row.map(swatch))}
				onChoose={(chosen) => chosen.run()}
			/>
			<SwatchGrid
				label={t("colours.greys")}
				rows={[greyPalette().map(swatch)]}
				onChoose={(chosen) => chosen.run()}
			/>
		</div>
	);
}
