import { For } from "solid-js";
import type { FillTile } from "../../model/fill-tile.ts";
import { imageUrl } from "../../model/image-url.ts";
import { pathData } from "../../model/outline-path.ts";
import { cssColour } from "../css-colour.ts";
import { svgMatrix } from "../svg-matrix.ts";

/** What a fill repeats, which the fills of an SVG name by `id`. */
export function TilePaint(props: { id: string; tile: FillTile }) {
	return (
		<pattern
			id={props.id}
			patternUnits="userSpaceOnUse"
			width={props.tile.width}
			height={props.tile.height}
			patternTransform={svgMatrix(props.tile.matrix)}
		>
			<g opacity={1 - props.tile.transparency / 100}>
				<For each={props.tile.parts}>
					{(part) =>
						"path" in part ? (
							<path d={pathData(part.path)} fill={cssColour(part.colour)} />
						) : (
							<image
								href={imageUrl(part.image)}
								width={part.size.width}
								height={part.size.height}
								transform={svgMatrix(part.place)}
								preserveAspectRatio="none"
							/>
						)
					}
				</For>
			</g>
		</pattern>
	);
}
