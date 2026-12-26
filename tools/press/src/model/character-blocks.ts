/**
 * The characters that a symbol is chosen from, by their Unicode block, symbols before letters: each on a
 * line of its own, its code before its Unicode name. They are those that the fonts of the Font box hold,
 * without the ones that draw nothing. The names are the standard's, the same in every language.
 */
export const CHARACTER_BLOCKS = {
	"General Punctuation": `
2010 Hyphen
2011 Non-Breaking Hyphen
2012 Figure Dash
2013 En Dash
2014 Em Dash
2015 Horizontal Bar
2016 Double Vertical Line
2017 Double Low Line
2018 Left Single Quotation Mark
2019 Right Single Quotation Mark
201A Single Low-9 Quotation Mark
201B Single High-Reversed-9 Quotation Mark
201C Left Double Quotation Mark
201D Right Double Quotation Mark
201E Double Low-9 Quotation Mark
201F Double High-Reversed-9 Quotation Mark
2020 Dagger
2021 Double Dagger
2022 Bullet
2023 Triangular Bullet
2024 One Dot Leader
2025 Two Dot Leader
2026 Horizontal Ellipsis
2027 Hyphenation Point
2030 Per Mille Sign
2031 Per Ten Thousand Sign
2032 Prime
2033 Double Prime
2034 Triple Prime
2035 Reversed Prime
2036 Reversed Double Prime
2037 Reversed Triple Prime
2038 Caret
2039 Single Left-Pointing Angle Quotation Mark
203A Single Right-Pointing Angle Quotation Mark
203B Reference Mark
203C Double Exclamation Mark
203D Interrobang
203E Overline
203F Undertie
2040 Character Tie
2041 Caret Insertion Point
2042 Asterism
2043 Hyphen Bullet
2044 Fraction Slash
2045 Left Square Bracket with Quill
2046 Right Square Bracket with Quill
2047 Double Question Mark
2048 Question Exclamation Mark
2049 Exclamation Question Mark
204A Tironian Sign Et
204B Reversed Pilcrow Sign
204C Black Leftwards Bullet
204D Black Rightwards Bullet
204E Low Asterisk
204F Reversed Semicolon
2050 Close Up
2051 Two Asterisks Aligned Vertically
2052 Commercial Minus Sign
2053 Swung Dash
2054 Inverted Undertie
2055 Flower Punctuation Mark
2056 Three Dot Punctuation
2057 Quadruple Prime
2058 Four Dot Punctuation
2059 Five Dot Punctuation
205A Two Dot Punctuation
205B Four Dot Mark
205C Dotted Cross
205D Tricolon
205E Vertical Four Dots
`,
	"Currency Symbols": `
20A0 Euro-Currency Sign
20A1 Colon Sign
20A2 Cruzeiro Sign
20A3 French Franc Sign
20A4 Lira Sign
20A5 Mill Sign
20A6 Naira Sign
20A7 Peseta Sign
20A8 Rupee Sign
20A9 Won Sign
20AA New Sheqel Sign
20AB Dong Sign
20AC Euro Sign
20AD Kip Sign
20AE Tugrik Sign
20AF Drachma Sign
20B0 German Penny Sign
20B1 Peso Sign
20B2 Guarani Sign
20B3 Austral Sign
20B4 Hryvnia Sign
20B5 Cedi Sign
20B6 Livre Tournois Sign
20B7 Spesmilo Sign
20B8 Tenge Sign
20B9 Indian Rupee Sign
20BA Turkish Lira Sign
20BB Nordic Mark Sign
20BC Manat Sign
20BD Ruble Sign
20BE Lari Sign
20BF Bitcoin Sign
20C0 Som Sign
`,
	"Letterlike Symbols": `
2100 Account Of
2101 Addressed to the Subject
2102 Double-Struck Capital C
2103 Degree Celsius
2104 Centre Line Symbol
2105 Care Of
2106 Cada Una
2107 Euler Constant
2108 Scruple
2109 Degree Fahrenheit
210A Script Small G
210B Script Capital H
210C Black-Letter Capital H
210D Double-Struck Capital H
210E Planck Constant
210F Planck Constant over Two Pi
2110 Script Capital I
2111 Black-Letter Capital I
2112 Script Capital L
2113 Script Small L
2114 L B Bar Symbol
2115 Double-Struck Capital N
2116 Numero Sign
2117 Sound Recording Copyright
2118 Weierstrass Elliptic Function
2119 Double-Struck Capital P
211A Double-Struck Capital Q
211B Script Capital R
211C Black-Letter Capital R
211D Double-Struck Capital R
211E Prescription Take
211F Response
2120 Service Mark
2121 Telephone Sign
2122 Trade Mark Sign
2123 Versicle
2124 Double-Struck Capital Z
2125 Ounce Sign
2126 Ohm Sign
2127 Inverted Ohm Sign
2128 Black-Letter Capital Z
2129 Turned Greek Small Letter Iota
212A Kelvin Sign
212B Angstrom Sign
212C Script Capital B
212D Black-Letter Capital C
212E Estimated Symbol
212F Script Small E
2130 Script Capital E
2131 Script Capital F
2132 Turned Capital F
2133 Script Capital M
2134 Script Small O
2135 Alef Symbol
2136 Bet Symbol
2137 Gimel Symbol
2138 Dalet Symbol
2139 Information Source
213A Rotated Capital Q
213B Facsimile Sign
213C Double-Struck Small Pi
213D Double-Struck Small Gamma
213E Double-Struck Capital Gamma
213F Double-Struck Capital Pi
2140 Double-Struck N-Ary Summation
2141 Turned Sans-Serif Capital G
2142 Turned Sans-Serif Capital L
2143 Reversed Sans-Serif Capital L
2144 Turned Sans-Serif Capital Y
2145 Double-Struck Italic Capital D
2146 Double-Struck Italic Small D
2147 Double-Struck Italic Small E
2148 Double-Struck Italic Small I
2149 Double-Struck Italic Small J
214A Property Line
214B Turned Ampersand
214C Per Sign
214D Aktieselskab
214E Turned Small F
214F Symbol for Samaritan Source
`,
	"Number Forms": `
2150 Vulgar Fraction One Seventh
2151 Vulgar Fraction One Ninth
2152 Vulgar Fraction One Tenth
2153 Vulgar Fraction One Third
2154 Vulgar Fraction Two Thirds
2155 Vulgar Fraction One Fifth
2156 Vulgar Fraction Two Fifths
2157 Vulgar Fraction Three Fifths
2158 Vulgar Fraction Four Fifths
2159 Vulgar Fraction One Sixth
215A Vulgar Fraction Five Sixths
215B Vulgar Fraction One Eighth
215C Vulgar Fraction Three Eighths
215D Vulgar Fraction Five Eighths
215E Vulgar Fraction Seven Eighths
215F Fraction Numerator One
2160 Roman Numeral One
2161 Roman Numeral Two
2162 Roman Numeral Three
2163 Roman Numeral Four
2164 Roman Numeral Five
2165 Roman Numeral Six
2166 Roman Numeral Seven
2167 Roman Numeral Eight
2168 Roman Numeral Nine
2169 Roman Numeral Ten
216A Roman Numeral Eleven
216B Roman Numeral Twelve
216C Roman Numeral Fifty
216D Roman Numeral One Hundred
216E Roman Numeral Five Hundred
216F Roman Numeral One Thousand
2170 Small Roman Numeral One
2171 Small Roman Numeral Two
2172 Small Roman Numeral Three
2173 Small Roman Numeral Four
2174 Small Roman Numeral Five
2175 Small Roman Numeral Six
2176 Small Roman Numeral Seven
2177 Small Roman Numeral Eight
2178 Small Roman Numeral Nine
2179 Small Roman Numeral Ten
217A Small Roman Numeral Eleven
217B Small Roman Numeral Twelve
217C Small Roman Numeral Fifty
217D Small Roman Numeral One Hundred
217E Small Roman Numeral Five Hundred
217F Small Roman Numeral One Thousand
2183 Roman Numeral Reversed One Hundred
2184 Latin Small Letter Reversed C
2185 Roman Numeral Six Late Form
2186 Roman Numeral Fifty Early Form
2189 Vulgar Fraction Zero Thirds
`,
	Arrows: `
2190 Leftwards Arrow
2191 Upwards Arrow
2192 Rightwards Arrow
2193 Downwards Arrow
2194 Left Right Arrow
2195 Up Down Arrow
2196 North West Arrow
2197 North East Arrow
2198 South East Arrow
2199 South West Arrow
219A Leftwards Arrow with Stroke
219B Rightwards Arrow with Stroke
219C Leftwards Wave Arrow
219D Rightwards Wave Arrow
219E Leftwards Two Headed Arrow
219F Upwards Two Headed Arrow
21A0 Rightwards Two Headed Arrow
21A1 Downwards Two Headed Arrow
21A2 Leftwards Arrow with Tail
21A3 Rightwards Arrow with Tail
21A4 Leftwards Arrow from Bar
21A5 Upwards Arrow from Bar
21A6 Rightwards Arrow from Bar
21A7 Downwards Arrow from Bar
21A8 Up Down Arrow with Base
21A9 Leftwards Arrow with Hook
21AA Rightwards Arrow with Hook
21AB Leftwards Arrow with Loop
21AC Rightwards Arrow with Loop
21AD Left Right Wave Arrow
21AE Left Right Arrow with Stroke
21AF Downwards Zigzag Arrow
21B0 Upwards Arrow with Tip Leftwards
21B1 Upwards Arrow with Tip Rightwards
21B2 Downwards Arrow with Tip Leftwards
21B3 Downwards Arrow with Tip Rightwards
21B4 Rightwards Arrow with Corner Downwards
21B5 Downwards Arrow with Corner Leftwards
21B6 Anticlockwise Top Semicircle Arrow
21B7 Clockwise Top Semicircle Arrow
21B8 North West Arrow to Long Bar
21B9 Leftwards Arrow to Bar over Rightwards Arrow to Bar
21BA Anticlockwise Open Circle Arrow
21BB Clockwise Open Circle Arrow
21BC Leftwards Harpoon with Barb Upwards
21BD Leftwards Harpoon with Barb Downwards
21BE Upwards Harpoon with Barb Rightwards
21BF Upwards Harpoon with Barb Leftwards
21C0 Rightwards Harpoon with Barb Upwards
21C1 Rightwards Harpoon with Barb Downwards
21C2 Downwards Harpoon with Barb Rightwards
21C3 Downwards Harpoon with Barb Leftwards
21C4 Rightwards Arrow over Leftwards Arrow
21C5 Upwards Arrow Leftwards of Downwards Arrow
21C6 Leftwards Arrow over Rightwards Arrow
21C7 Leftwards Paired Arrows
21C8 Upwards Paired Arrows
21C9 Rightwards Paired Arrows
21CA Downwards Paired Arrows
21CB Leftwards Harpoon over Rightwards Harpoon
21CC Rightwards Harpoon over Leftwards Harpoon
21CD Leftwards Double Arrow with Stroke
21CE Left Right Double Arrow with Stroke
21CF Rightwards Double Arrow with Stroke
21D0 Leftwards Double Arrow
21D1 Upwards Double Arrow
21D2 Rightwards Double Arrow
21D3 Downwards Double Arrow
21D4 Left Right Double Arrow
21D5 Up Down Double Arrow
21D6 North West Double Arrow
21D7 North East Double Arrow
21D8 South East Double Arrow
21D9 South West Double Arrow
21DA Leftwards Triple Arrow
21DB Rightwards Triple Arrow
21DC Leftwards Squiggle Arrow
21DD Rightwards Squiggle Arrow
21DE Upwards Arrow with Double Stroke
21DF Downwards Arrow with Double Stroke
21E0 Leftwards Dashed Arrow
21E1 Upwards Dashed Arrow
21E2 Rightwards Dashed Arrow
21E3 Downwards Dashed Arrow
21E4 Leftwards Arrow to Bar
21E5 Rightwards Arrow to Bar
21E6 Leftwards White Arrow
21E7 Upwards White Arrow
21E8 Rightwards White Arrow
21E9 Downwards White Arrow
21EA Upwards White Arrow from Bar
21F4 Right Arrow with Small Circle
21F5 Downwards Arrow Leftwards of Upwards Arrow
21F6 Three Rightwards Arrows
21F7 Leftwards Arrow with Vertical Stroke
21F8 Rightwards Arrow with Vertical Stroke
21F9 Left Right Arrow with Vertical Stroke
21FA Leftwards Arrow with Double Vertical Stroke
21FB Rightwards Arrow with Double Vertical Stroke
21FC Left Right Arrow with Double Vertical Stroke
21FD Leftwards Open-Headed Arrow
21FE Rightwards Open-Headed Arrow
21FF Left Right Open-Headed Arrow
`,
	"Mathematical Operators": `
2200 For All
2201 Complement
2202 Partial Differential
2203 There Exists
2204 There Does Not Exist
2205 Empty Set
2206 Increment
2207 Nabla
2208 Element Of
2209 Not An Element Of
220A Small Element Of
220B Contains As Member
220C Does Not Contain As Member
220D Small Contains As Member
220E End of Proof
220F N-Ary Product
2210 N-Ary Coproduct
2211 N-Ary Summation
2212 Minus Sign
2213 Minus-Or-Plus Sign
2214 Dot Plus
2215 Division Slash
2216 Set Minus
2217 Asterisk Operator
2218 Ring Operator
2219 Bullet Operator
221A Square Root
221B Cube Root
221C Fourth Root
221D Proportional To
221E Infinity
221F Right Angle
2220 Angle
2221 Measured Angle
2222 Spherical Angle
2223 Divides
2224 Does Not Divide
2225 Parallel To
2226 Not Parallel To
2227 Logical And
2228 Logical Or
2229 Intersection
222A Union
222B Integral
222C Double Integral
222D Triple Integral
222E Contour Integral
222F Surface Integral
2230 Volume Integral
2231 Clockwise Integral
2232 Clockwise Contour Integral
2233 Anticlockwise Contour Integral
2234 Therefore
2235 Because
2236 Ratio
2237 Proportion
2238 Dot Minus
2239 Excess
223A Geometric Proportion
223B Homothetic
223C Tilde Operator
223D Reversed Tilde
223E Inverted Lazy S
223F Sine Wave
2240 Wreath Product
2241 Not Tilde
2242 Minus Tilde
2243 Asymptotically Equal To
2244 Not Asymptotically Equal To
2245 Approximately Equal To
2246 Approximately But Not Actually Equal To
2247 Neither Approximately Nor Actually Equal To
2248 Almost Equal To
2249 Not Almost Equal To
224A Almost Equal or Equal To
224B Triple Tilde
224C All Equal To
224D Equivalent To
224E Geometrically Equivalent To
224F Difference Between
2250 Approaches the Limit
2251 Geometrically Equal To
2252 Approximately Equal to or the Image Of
2253 Image of or Approximately Equal To
2254 Colon Equals
2255 Equals Colon
2256 Ring in Equal To
2257 Ring Equal To
2258 Corresponds To
2259 Estimates
225A Equiangular To
225B Star Equals
225C Delta Equal To
225D Equal to by Definition
225E Measured By
225F Questioned Equal To
2260 Not Equal To
2261 Identical To
2262 Not Identical To
2263 Strictly Equivalent To
2264 Less-Than or Equal To
2265 Greater-Than or Equal To
2266 Less-Than over Equal To
2267 Greater-Than over Equal To
2268 Less-Than But Not Equal To
2269 Greater-Than But Not Equal To
226A Much Less-Than
226B Much Greater-Than
226C Between
226D Not Equivalent To
226E Not Less-Than
226F Not Greater-Than
2270 Neither Less-Than Nor Equal To
2271 Neither Greater-Than Nor Equal To
2272 Less-Than or Equivalent To
2273 Greater-Than or Equivalent To
2274 Neither Less-Than Nor Equivalent To
2275 Neither Greater-Than Nor Equivalent To
2276 Less-Than or Greater-Than
2277 Greater-Than or Less-Than
2278 Neither Less-Than Nor Greater-Than
2279 Neither Greater-Than Nor Less-Than
227A Precedes
227B Succeeds
227C Precedes or Equal To
227D Succeeds or Equal To
227E Precedes or Equivalent To
227F Succeeds or Equivalent To
2280 Does Not Precede
2281 Does Not Succeed
2282 Subset Of
2283 Superset Of
2284 Not A Subset Of
2285 Not A Superset Of
2286 Subset of or Equal To
2287 Superset of or Equal To
2288 Neither A Subset of Nor Equal To
2289 Neither A Superset of Nor Equal To
228A Subset of with Not Equal To
228B Superset of with Not Equal To
228C Multiset
228D Multiset Multiplication
228E Multiset Union
228F Square Image Of
2290 Square Original Of
2291 Square Image of or Equal To
2292 Square Original of or Equal To
2293 Square Cap
2294 Square Cup
2295 Circled Plus
2296 Circled Minus
2297 Circled Times
2298 Circled Division Slash
2299 Circled Dot Operator
229A Circled Ring Operator
229B Circled Asterisk Operator
229C Circled Equals
229D Circled Dash
229E Squared Plus
229F Squared Minus
22A0 Squared Times
22A1 Squared Dot Operator
22A2 Right Tack
22A3 Left Tack
22A4 Down Tack
22A5 Up Tack
22A6 Assertion
22A7 Models
22A8 True
22A9 Forces
22AA Triple Vertical Bar Right Turnstile
22AB Double Vertical Bar Double Right Turnstile
22AC Does Not Prove
22AD Not True
22AE Does Not Force
22AF Negated Double Vertical Bar Double Right Turnstile
22B0 Precedes Under Relation
22B1 Succeeds Under Relation
22B2 Normal Subgroup Of
22B3 Contains As Normal Subgroup
22B4 Normal Subgroup of or Equal To
22B5 Contains As Normal Subgroup or Equal To
22B6 Original Of
22B7 Image Of
22B8 Multimap
22B9 Hermitian Conjugate Matrix
22BA Intercalate
22BB Xor
22BC Nand
22BD Nor
22BE Right Angle with Arc
22BF Right Triangle
22C0 N-Ary Logical And
22C1 N-Ary Logical Or
22C2 N-Ary Intersection
22C3 N-Ary Union
22C4 Diamond Operator
22C5 Dot Operator
22C6 Star Operator
22C7 Division Times
22C8 Bowtie
22C9 Left Normal Factor Semidirect Product
22CA Right Normal Factor Semidirect Product
22CB Left Semidirect Product
22CC Right Semidirect Product
22CD Reversed Tilde Equals
22CE Curly Logical Or
22CF Curly Logical And
22D0 Double Subset
22D1 Double Superset
22D2 Double Intersection
22D3 Double Union
22D4 Pitchfork
22D5 Equal and Parallel To
22D6 Less-Than with Dot
22D7 Greater-Than with Dot
22D8 Very Much Less-Than
22D9 Very Much Greater-Than
22DA Less-Than Equal to or Greater-Than
22DB Greater-Than Equal to or Less-Than
22DC Equal to or Less-Than
22DD Equal to or Greater-Than
22DE Equal to or Precedes
22DF Equal to or Succeeds
22E0 Does Not Precede or Equal
22E1 Does Not Succeed or Equal
22E2 Not Square Image of or Equal To
22E3 Not Square Original of or Equal To
22E4 Square Image of or Not Equal To
22E5 Square Original of or Not Equal To
22E6 Less-Than But Not Equivalent To
22E7 Greater-Than But Not Equivalent To
22E8 Precedes But Not Equivalent To
22E9 Succeeds But Not Equivalent To
22EA Not Normal Subgroup Of
22EB Does Not Contain As Normal Subgroup
22EC Not Normal Subgroup of or Equal To
22ED Does Not Contain As Normal Subgroup or Equal
22EE Vertical Ellipsis
22EF Midline Horizontal Ellipsis
22F0 Up Right Diagonal Ellipsis
22F1 Down Right Diagonal Ellipsis
22F2 Element of with Long Horizontal Stroke
22F3 Element of with Vertical Bar At End of Horizontal Stroke
22F4 Small Element of with Vertical Bar At End of Horizontal Stroke
22F5 Element of with Dot Above
22F6 Element of with Overbar
22F7 Small Element of with Overbar
22F8 Element of with Underbar
22F9 Element of with Two Horizontal Strokes
22FA Contains with Long Horizontal Stroke
22FB Contains with Vertical Bar At End of Horizontal Stroke
22FC Small Contains with Vertical Bar At End of Horizontal Stroke
22FD Contains with Overbar
22FE Small Contains with Overbar
22FF Z Notation Bag Membership
`,
	"Miscellaneous Technical": `
2300 Diameter Sign
2301 Electric Arrow
2302 House
2303 Up Arrowhead
2304 Down Arrowhead
2305 Projective
2306 Perspective
2307 Wavy Line
2308 Left Ceiling
2309 Right Ceiling
230A Left Floor
230B Right Floor
230C Bottom Right Crop
230D Bottom Left Crop
230E Top Right Crop
230F Top Left Crop
2310 Reversed Not Sign
2311 Square Lozenge
2312 Arc
2313 Segment
2314 Sector
2315 Telephone Recorder
2316 Position Indicator
2317 Viewdata Square
2318 Place of Interest Sign
2319 Turned Not Sign
231A Watch
231B Hourglass
231C Top Left Corner
231D Top Right Corner
231E Bottom Left Corner
231F Bottom Right Corner
2320 Top Half Integral
2321 Bottom Half Integral
2322 Frown
2323 Smile
2324 Up Arrowhead Between Two Horizontal Bars
2325 Option Key
2326 Erase to the Right
2327 X in A Rectangle Box
2328 Keyboard
2329 Left-Pointing Angle Bracket
232A Right-Pointing Angle Bracket
232B Erase to the Left
232C Benzene Ring
232D Cylindricity
232E All Around-Profile
232F Symmetry
2330 Total Runout
2331 Dimension Origin
2332 Conical Taper
2333 Slope
2334 Counterbore
2335 Countersink
2336 Apl Functional Symbol I-Beam
2337 Apl Functional Symbol Squish Quad
2338 Apl Functional Symbol Quad Equal
2339 Apl Functional Symbol Quad Divide
233A Apl Functional Symbol Quad Diamond
233B Apl Functional Symbol Quad Jot
233C Apl Functional Symbol Quad Circle
233D Apl Functional Symbol Circle Stile
233E Apl Functional Symbol Circle Jot
233F Apl Functional Symbol Slash Bar
2340 Apl Functional Symbol Backslash Bar
2341 Apl Functional Symbol Quad Slash
2342 Apl Functional Symbol Quad Backslash
2343 Apl Functional Symbol Quad Less-Than
2344 Apl Functional Symbol Quad Greater-Than
2345 Apl Functional Symbol Leftwards Vane
2346 Apl Functional Symbol Rightwards Vane
2347 Apl Functional Symbol Quad Leftwards Arrow
2348 Apl Functional Symbol Quad Rightwards Arrow
2349 Apl Functional Symbol Circle Backslash
234A Apl Functional Symbol Down Tack Underbar
234B Apl Functional Symbol Delta Stile
234C Apl Functional Symbol Quad Down Caret
234D Apl Functional Symbol Quad Delta
234E Apl Functional Symbol Down Tack Jot
234F Apl Functional Symbol Upwards Vane
2350 Apl Functional Symbol Quad Upwards Arrow
2351 Apl Functional Symbol Up Tack Overbar
2352 Apl Functional Symbol Del Stile
2353 Apl Functional Symbol Quad Up Caret
2354 Apl Functional Symbol Quad Del
2355 Apl Functional Symbol Up Tack Jot
2356 Apl Functional Symbol Downwards Vane
2357 Apl Functional Symbol Quad Downwards Arrow
2358 Apl Functional Symbol Quote Underbar
2359 Apl Functional Symbol Delta Underbar
235A Apl Functional Symbol Diamond Underbar
235B Apl Functional Symbol Jot Underbar
235C Apl Functional Symbol Circle Underbar
235D Apl Functional Symbol Up Shoe Jot
235E Apl Functional Symbol Quote Quad
235F Apl Functional Symbol Circle Star
2360 Apl Functional Symbol Quad Colon
2361 Apl Functional Symbol Up Tack Diaeresis
2362 Apl Functional Symbol Del Diaeresis
2363 Apl Functional Symbol Star Diaeresis
2364 Apl Functional Symbol Jot Diaeresis
2365 Apl Functional Symbol Circle Diaeresis
2366 Apl Functional Symbol Down Shoe Stile
2367 Apl Functional Symbol Left Shoe Stile
2368 Apl Functional Symbol Tilde Diaeresis
2369 Apl Functional Symbol Greater-Than Diaeresis
236A Apl Functional Symbol Comma Bar
236B Apl Functional Symbol Del Tilde
236C Apl Functional Symbol Zilde
236D Apl Functional Symbol Stile Tilde
236E Apl Functional Symbol Semicolon Underbar
236F Apl Functional Symbol Quad Not Equal
2370 Apl Functional Symbol Quad Question
2371 Apl Functional Symbol Down Caret Tilde
2372 Apl Functional Symbol Up Caret Tilde
2373 Apl Functional Symbol Iota
2374 Apl Functional Symbol Rho
2375 Apl Functional Symbol Omega
2376 Apl Functional Symbol Alpha Underbar
2377 Apl Functional Symbol Epsilon Underbar
2378 Apl Functional Symbol Iota Underbar
2379 Apl Functional Symbol Omega Underbar
237A Apl Functional Symbol Alpha
237B Not Check Mark
237C Right Angle with Downwards Zigzag Arrow
237D Shouldered Open Box
237E Bell Symbol
237F Vertical Line with Middle Dot
2380 Insertion Symbol
2381 Continuous Underline Symbol
2382 Discontinuous Underline Symbol
2383 Emphasis Symbol
2384 Composition Symbol
2385 White Square with Centre Vertical Line
2386 Enter Symbol
2387 Alternative Key Symbol
2388 Helm Symbol
2389 Circled Horizontal Bar with Notch
238A Circled Triangle Down
238B Broken Circle with Northwest Arrow
238C Undo Symbol
238D Monostable Symbol
238E Hysteresis Symbol
238F Open-Circuit-Output H-Type Symbol
2390 Open-Circuit-Output L-Type Symbol
2391 Passive-Pull-Down-Output Symbol
2392 Passive-Pull-Up-Output Symbol
2393 Direct Current Symbol Form Two
2394 Software-Function Symbol
2395 Apl Functional Symbol Quad
2396 Decimal Separator Key Symbol
2397 Previous Page
2398 Next Page
2399 Print Screen Symbol
239A Clear Screen Symbol
239B Left Parenthesis Upper Hook
239C Left Parenthesis Extension
239D Left Parenthesis Lower Hook
239E Right Parenthesis Upper Hook
239F Right Parenthesis Extension
23A0 Right Parenthesis Lower Hook
23A1 Left Square Bracket Upper Corner
23A2 Left Square Bracket Extension
23A3 Left Square Bracket Lower Corner
23A4 Right Square Bracket Upper Corner
23A5 Right Square Bracket Extension
23A6 Right Square Bracket Lower Corner
23A7 Left Curly Bracket Upper Hook
23A8 Left Curly Bracket Middle Piece
23A9 Left Curly Bracket Lower Hook
23AA Curly Bracket Extension
23AB Right Curly Bracket Upper Hook
23AC Right Curly Bracket Middle Piece
23AD Right Curly Bracket Lower Hook
23AE Integral Extension
23AF Horizontal Line Extension
23B0 Upper Left or Lower Right Curly Bracket Section
23B1 Upper Right or Lower Left Curly Bracket Section
23B2 Summation Top
23B3 Summation Bottom
23B4 Top Square Bracket
23B5 Bottom Square Bracket
23B6 Bottom Square Bracket over Top Square Bracket
23B7 Radical Symbol Bottom
23B8 Left Vertical Box Line
23B9 Right Vertical Box Line
23BA Horizontal Scan Line-1
23BB Horizontal Scan Line-3
23BC Horizontal Scan Line-7
23BD Horizontal Scan Line-9
23BE Dentistry Symbol Light Vertical and Top Right
23BF Dentistry Symbol Light Vertical and Bottom Right
23C0 Dentistry Symbol Light Vertical with Circle
23C1 Dentistry Symbol Light Down and Horizontal with Circle
23C2 Dentistry Symbol Light Up and Horizontal with Circle
23C3 Dentistry Symbol Light Vertical with Triangle
23C4 Dentistry Symbol Light Down and Horizontal with Triangle
23C5 Dentistry Symbol Light Up and Horizontal with Triangle
23C6 Dentistry Symbol Light Vertical and Wave
23C7 Dentistry Symbol Light Down and Horizontal with Wave
23C8 Dentistry Symbol Light Up and Horizontal with Wave
23C9 Dentistry Symbol Light Down and Horizontal
23CA Dentistry Symbol Light Up and Horizontal
23CB Dentistry Symbol Light Vertical and Top Left
23CC Dentistry Symbol Light Vertical and Bottom Left
23CD Square Foot
23CE Return Symbol
23CF Eject Symbol
23D0 Vertical Line Extension
23D1 Metrical Breve
23D2 Metrical Long over Short
23D3 Metrical Short over Long
23D4 Metrical Long over Two Shorts
23D5 Metrical Two Shorts over Long
23D6 Metrical Two Shorts Joined
23D7 Metrical Triseme
23D8 Metrical Tetraseme
23D9 Metrical Pentaseme
23DA Earth Ground
23DB Fuse
23DC Top Parenthesis
23DD Bottom Parenthesis
23DE Top Curly Bracket
23DF Bottom Curly Bracket
23E0 Top Tortoise Shell Bracket
23E1 Bottom Tortoise Shell Bracket
23E2 White Trapezium
23E3 Benzene Ring with Circle
23E4 Straightness
23E5 Flatness
23E6 Ac Current
23E7 Electrical Intersection
23E8 Decimal Exponent Symbol
23E9 Black Right-Pointing Double Triangle
23EA Black Left-Pointing Double Triangle
23EB Black Up-Pointing Double Triangle
23EC Black Down-Pointing Double Triangle
23ED Black Right-Pointing Double Triangle with Vertical Bar
23EE Black Left-Pointing Double Triangle with Vertical Bar
23EF Black Right-Pointing Triangle with Double Vertical Bar
23F0 Alarm Clock
23F1 Stopwatch
23F2 Timer Clock
23F3 Hourglass with Flowing Sand
23F4 Black Medium Left-Pointing Triangle
23F5 Black Medium Right-Pointing Triangle
23F6 Black Medium Up-Pointing Triangle
23F7 Black Medium Down-Pointing Triangle
23F8 Double Vertical Bar
23F9 Black Square for Stop
23FA Black Circle for Record
23FB Power Symbol
23FC Power On-Off Symbol
23FD Power on Symbol
23FE Power Sleep Symbol
23FF Observer Eye Symbol
`,
	"Enclosed Alphanumerics": `
2460 Circled Digit One
2461 Circled Digit Two
2462 Circled Digit Three
2463 Circled Digit Four
2464 Circled Digit Five
2465 Circled Digit Six
2466 Circled Digit Seven
2467 Circled Digit Eight
2468 Circled Digit Nine
2469 Circled Number Ten
246A Circled Number Eleven
246B Circled Number Twelve
246C Circled Number Thirteen
246D Circled Number Fourteen
246E Circled Number Fifteen
246F Circled Number Sixteen
2470 Circled Number Seventeen
2471 Circled Number Eighteen
2472 Circled Number Nineteen
2473 Circled Number Twenty
2474 Parenthesized Digit One
2475 Parenthesized Digit Two
2476 Parenthesized Digit Three
2477 Parenthesized Digit Four
2478 Parenthesized Digit Five
2479 Parenthesized Digit Six
247A Parenthesized Digit Seven
247B Parenthesized Digit Eight
247C Parenthesized Digit Nine
247D Parenthesized Number Ten
247E Parenthesized Number Eleven
247F Parenthesized Number Twelve
2480 Parenthesized Number Thirteen
2481 Parenthesized Number Fourteen
2482 Parenthesized Number Fifteen
2483 Parenthesized Number Sixteen
2484 Parenthesized Number Seventeen
2485 Parenthesized Number Eighteen
2486 Parenthesized Number Nineteen
2487 Parenthesized Number Twenty
2488 Digit One Full Stop
2489 Digit Two Full Stop
248A Digit Three Full Stop
248B Digit Four Full Stop
248C Digit Five Full Stop
248D Digit Six Full Stop
248E Digit Seven Full Stop
248F Digit Eight Full Stop
2490 Digit Nine Full Stop
2491 Number Ten Full Stop
2492 Number Eleven Full Stop
2493 Number Twelve Full Stop
2494 Number Thirteen Full Stop
2495 Number Fourteen Full Stop
2496 Number Fifteen Full Stop
2497 Number Sixteen Full Stop
2498 Number Seventeen Full Stop
2499 Number Eighteen Full Stop
249A Number Nineteen Full Stop
249B Number Twenty Full Stop
249C Parenthesized Latin Small Letter A
249D Parenthesized Latin Small Letter B
249E Parenthesized Latin Small Letter C
249F Parenthesized Latin Small Letter D
24A0 Parenthesized Latin Small Letter E
24A1 Parenthesized Latin Small Letter F
24A2 Parenthesized Latin Small Letter G
24A3 Parenthesized Latin Small Letter H
24A4 Parenthesized Latin Small Letter I
24A5 Parenthesized Latin Small Letter J
24A6 Parenthesized Latin Small Letter K
24A7 Parenthesized Latin Small Letter L
24A8 Parenthesized Latin Small Letter M
24A9 Parenthesized Latin Small Letter N
24AA Parenthesized Latin Small Letter O
24AB Parenthesized Latin Small Letter P
24AC Parenthesized Latin Small Letter Q
24AD Parenthesized Latin Small Letter R
24AE Parenthesized Latin Small Letter S
24AF Parenthesized Latin Small Letter T
24B0 Parenthesized Latin Small Letter U
24B1 Parenthesized Latin Small Letter V
24B2 Parenthesized Latin Small Letter W
24B3 Parenthesized Latin Small Letter X
24B4 Parenthesized Latin Small Letter Y
24B5 Parenthesized Latin Small Letter Z
24B6 Circled Latin Capital Letter A
24B7 Circled Latin Capital Letter B
24B8 Circled Latin Capital Letter C
24B9 Circled Latin Capital Letter D
24BA Circled Latin Capital Letter E
24BB Circled Latin Capital Letter F
24BC Circled Latin Capital Letter G
24BD Circled Latin Capital Letter H
24BE Circled Latin Capital Letter I
24BF Circled Latin Capital Letter J
24C0 Circled Latin Capital Letter K
24C1 Circled Latin Capital Letter L
24C2 Circled Latin Capital Letter M
24C3 Circled Latin Capital Letter N
24C4 Circled Latin Capital Letter O
24C5 Circled Latin Capital Letter P
24C6 Circled Latin Capital Letter Q
24C7 Circled Latin Capital Letter R
24C8 Circled Latin Capital Letter S
24C9 Circled Latin Capital Letter T
24CA Circled Latin Capital Letter U
24CB Circled Latin Capital Letter V
24CC Circled Latin Capital Letter W
24CD Circled Latin Capital Letter X
24CE Circled Latin Capital Letter Y
24CF Circled Latin Capital Letter Z
24D0 Circled Latin Small Letter A
24D1 Circled Latin Small Letter B
24D2 Circled Latin Small Letter C
24D3 Circled Latin Small Letter D
24D4 Circled Latin Small Letter E
24D5 Circled Latin Small Letter F
24D6 Circled Latin Small Letter G
24D7 Circled Latin Small Letter H
24D8 Circled Latin Small Letter I
24D9 Circled Latin Small Letter J
24DA Circled Latin Small Letter K
24DB Circled Latin Small Letter L
24DC Circled Latin Small Letter M
24DD Circled Latin Small Letter N
24DE Circled Latin Small Letter O
24DF Circled Latin Small Letter P
24E0 Circled Latin Small Letter Q
24E1 Circled Latin Small Letter R
24E2 Circled Latin Small Letter S
24E3 Circled Latin Small Letter T
24E4 Circled Latin Small Letter U
24E5 Circled Latin Small Letter V
24E6 Circled Latin Small Letter W
24E7 Circled Latin Small Letter X
24E8 Circled Latin Small Letter Y
24E9 Circled Latin Small Letter Z
24EA Circled Digit Zero
24EB Negative Circled Number Eleven
24EC Negative Circled Number Twelve
24ED Negative Circled Number Thirteen
24EE Negative Circled Number Fourteen
24EF Negative Circled Number Fifteen
24F0 Negative Circled Number Sixteen
24F1 Negative Circled Number Seventeen
24F2 Negative Circled Number Eighteen
24F3 Negative Circled Number Nineteen
24F4 Negative Circled Number Twenty
24F5 Double Circled Digit One
24F6 Double Circled Digit Two
24F7 Double Circled Digit Three
24F8 Double Circled Digit Four
24F9 Double Circled Digit Five
24FA Double Circled Digit Six
24FB Double Circled Digit Seven
24FC Double Circled Digit Eight
24FD Double Circled Digit Nine
24FE Double Circled Number Ten
24FF Negative Circled Digit Zero
`,
	"Box Drawing": `
2500 Box Drawings Light Horizontal
2502 Box Drawings Light Vertical
2506 Box Drawings Light Triple Dash Vertical
2508 Box Drawings Light Quadruple Dash Horizontal
250A Box Drawings Light Quadruple Dash Vertical
250C Box Drawings Light Down and Right
2510 Box Drawings Light Down and Left
2514 Box Drawings Light Up and Right
2518 Box Drawings Light Up and Left
251C Box Drawings Light Vertical and Right
2524 Box Drawings Light Vertical and Left
252C Box Drawings Light Down and Horizontal
2534 Box Drawings Light Up and Horizontal
253C Box Drawings Light Vertical and Horizontal
2550 Box Drawings Double Horizontal
2551 Box Drawings Double Vertical
2552 Box Drawings Down Single and Right Double
2553 Box Drawings Down Double and Right Single
2554 Box Drawings Double Down and Right
2555 Box Drawings Down Single and Left Double
2556 Box Drawings Down Double and Left Single
2557 Box Drawings Double Down and Left
2558 Box Drawings Up Single and Right Double
2559 Box Drawings Up Double and Right Single
255A Box Drawings Double Up and Right
255B Box Drawings Up Single and Left Double
255C Box Drawings Up Double and Left Single
255D Box Drawings Double Up and Left
255E Box Drawings Vertical Single and Right Double
255F Box Drawings Vertical Double and Right Single
2560 Box Drawings Double Vertical and Right
2561 Box Drawings Vertical Single and Left Double
2562 Box Drawings Vertical Double and Left Single
2563 Box Drawings Double Vertical and Left
2564 Box Drawings Down Single and Horizontal Double
2565 Box Drawings Down Double and Horizontal Single
2566 Box Drawings Double Down and Horizontal
2567 Box Drawings Up Single and Horizontal Double
2568 Box Drawings Up Double and Horizontal Single
2569 Box Drawings Double Up and Horizontal
256A Box Drawings Vertical Single and Horizontal Double
256B Box Drawings Vertical Double and Horizontal Single
256C Box Drawings Double Vertical and Horizontal
2571 Box Drawings Light Diagonal Upper Right to Lower Left
2572 Box Drawings Light Diagonal Upper Left to Lower Right
`,
	"Block Elements": `
2580 Upper Half Block
2584 Lower Half Block
2588 Full Block
258C Left Half Block
2590 Right Half Block
2591 Light Shade
2592 Medium Shade
2593 Dark Shade
`,
	"Geometric Shapes": `
25A0 Black Square
25A1 White Square
25A2 White Square with Rounded Corners
25A3 White Square Containing Black Small Square
25A4 Square with Horizontal Fill
25A5 Square with Vertical Fill
25A6 Square with Orthogonal Crosshatch Fill
25A7 Square with Upper Left to Lower Right Fill
25A8 Square with Upper Right to Lower Left Fill
25A9 Square with Diagonal Crosshatch Fill
25AA Black Small Square
25AB White Small Square
25AC Black Rectangle
25AD White Rectangle
25AE Black Vertical Rectangle
25AF White Vertical Rectangle
25B0 Black Parallelogram
25B1 White Parallelogram
25B2 Black Up-Pointing Triangle
25B3 White Up-Pointing Triangle
25B4 Black Up-Pointing Small Triangle
25B5 White Up-Pointing Small Triangle
25B6 Black Right-Pointing Triangle
25B7 White Right-Pointing Triangle
25B8 Black Right-Pointing Small Triangle
25B9 White Right-Pointing Small Triangle
25BA Black Right-Pointing Pointer
25BB White Right-Pointing Pointer
25BC Black Down-Pointing Triangle
25BD White Down-Pointing Triangle
25BE Black Down-Pointing Small Triangle
25BF White Down-Pointing Small Triangle
25C0 Black Left-Pointing Triangle
25C1 White Left-Pointing Triangle
25C2 Black Left-Pointing Small Triangle
25C3 White Left-Pointing Small Triangle
25C4 Black Left-Pointing Pointer
25C5 White Left-Pointing Pointer
25C6 Black Diamond
25C7 White Diamond
25C8 White Diamond Containing Black Small Diamond
25C9 Fisheye
25CA Lozenge
25CB White Circle
25CC Dotted Circle
25CD Circle with Vertical Fill
25CE Bullseye
25CF Black Circle
25D0 Circle with Left Half Black
25D1 Circle with Right Half Black
25D2 Circle with Lower Half Black
25D3 Circle with Upper Half Black
25D4 Circle with Upper Right Quadrant Black
25D5 Circle with All But Upper Left Quadrant Black
25D6 Left Half Black Circle
25D7 Right Half Black Circle
25D8 Inverse Bullet
25D9 Inverse White Circle
25DA Upper Half Inverse White Circle
25DB Lower Half Inverse White Circle
25DC Upper Left Quadrant Circular Arc
25DD Upper Right Quadrant Circular Arc
25DE Lower Right Quadrant Circular Arc
25DF Lower Left Quadrant Circular Arc
25E0 Upper Half Circle
25E1 Lower Half Circle
25E2 Black Lower Right Triangle
25E3 Black Lower Left Triangle
25E4 Black Upper Left Triangle
25E5 Black Upper Right Triangle
25E6 White Bullet
25E7 Square with Left Half Black
25E8 Square with Right Half Black
25E9 Square with Upper Left Diagonal Half Black
25EA Square with Lower Right Diagonal Half Black
25EB White Square with Vertical Bisecting Line
25EC White Up-Pointing Triangle with Dot
25ED Up-Pointing Triangle with Left Half Black
25EE Up-Pointing Triangle with Right Half Black
25EF Large Circle
25F0 White Square with Upper Left Quadrant
25F1 White Square with Lower Left Quadrant
25F2 White Square with Lower Right Quadrant
25F3 White Square with Upper Right Quadrant
25F4 White Circle with Upper Left Quadrant
25F5 White Circle with Lower Left Quadrant
25F6 White Circle with Lower Right Quadrant
25F7 White Circle with Upper Right Quadrant
25F8 Upper Left Triangle
25F9 Upper Right Triangle
25FA Lower Left Triangle
25FB White Medium Square
25FC Black Medium Square
25FD White Medium Small Square
25FE Black Medium Small Square
25FF Lower Right Triangle
`,
	"Miscellaneous Symbols": `
2600 Black Sun with Rays
2601 Cloud
2602 Umbrella
2603 Snowman
2604 Comet
2605 Black Star
2606 White Star
2607 Lightning
2608 Thunderstorm
2609 Sun
260A Ascending Node
260B Descending Node
260C Conjunction
260D Opposition
260E Black Telephone
260F White Telephone
2610 Ballot Box
2611 Ballot Box with Check
2612 Ballot Box with X
2613 Saltire
2614 Umbrella with Rain Drops
2615 Hot Beverage
2616 White Shogi Piece
2617 Black Shogi Piece
2618 Shamrock
2619 Reversed Rotated Floral Heart Bullet
261A Black Left Pointing Index
261B Black Right Pointing Index
261C White Left Pointing Index
261D White Up Pointing Index
261E White Right Pointing Index
261F White Down Pointing Index
2620 Skull and Crossbones
2621 Caution Sign
2622 Radioactive Sign
2623 Biohazard Sign
2624 Caduceus
2625 Ankh
2626 Orthodox Cross
2627 Chi Rho
2628 Cross of Lorraine
2629 Cross of Jerusalem
262A Star and Crescent
262B Farsi Symbol
262C Adi Shakti
262D Hammer and Sickle
262E Peace Symbol
262F Yin Yang
2630 Trigram for Heaven
2631 Trigram for Lake
2632 Trigram for Fire
2633 Trigram for Thunder
2634 Trigram for Wind
2635 Trigram for Water
2636 Trigram for Mountain
2637 Trigram for Earth
2638 Wheel of Dharma
2639 White Frowning Face
263A White Smiling Face
263B Black Smiling Face
263C White Sun with Rays
263D First Quarter Moon
263E Last Quarter Moon
263F Mercury
2640 Female Sign
2641 Earth
2642 Male Sign
2643 Jupiter
2644 Saturn
2645 Uranus
2646 Neptune
2647 Pluto
2648 Aries
2649 Taurus
264A Gemini
264B Cancer
264C Leo
264D Virgo
264E Libra
264F Scorpius
2650 Sagittarius
2651 Capricorn
2652 Aquarius
2653 Pisces
2654 White Chess King
2655 White Chess Queen
2656 White Chess Rook
2657 White Chess Bishop
2658 White Chess Knight
2659 White Chess Pawn
265A Black Chess King
265B Black Chess Queen
265C Black Chess Rook
265D Black Chess Bishop
265E Black Chess Knight
265F Black Chess Pawn
2660 Black Spade Suit
2661 White Heart Suit
2662 White Diamond Suit
2663 Black Club Suit
2664 White Spade Suit
2665 Black Heart Suit
2666 Black Diamond Suit
2667 White Club Suit
2668 Hot Springs
2669 Quarter Note
266A Eighth Note
266B Beamed Eighth Notes
266C Beamed Sixteenth Notes
266D Music Flat Sign
266E Music Natural Sign
266F Music Sharp Sign
2670 West Syriac Cross
2671 East Syriac Cross
2672 Universal Recycling Symbol
2673 Recycling Symbol for Type-1 Plastics
2674 Recycling Symbol for Type-2 Plastics
2675 Recycling Symbol for Type-3 Plastics
2676 Recycling Symbol for Type-4 Plastics
2677 Recycling Symbol for Type-5 Plastics
2678 Recycling Symbol for Type-6 Plastics
2679 Recycling Symbol for Type-7 Plastics
267A Recycling Symbol for Generic Materials
267B Black Universal Recycling Symbol
267C Recycled Paper Symbol
267D Partially-Recycled Paper Symbol
267E Permanent Paper Sign
267F Wheelchair Symbol
2680 Die Face-1
2681 Die Face-2
2682 Die Face-3
2683 Die Face-4
2684 Die Face-5
2685 Die Face-6
2686 White Circle with Dot Right
2687 White Circle with Two Dots
2688 Black Circle with White Dot Right
2689 Black Circle with Two White Dots
268A Monogram for Yang
268B Monogram for Yin
268C Digram for Greater Yang
268D Digram for Lesser Yin
268E Digram for Lesser Yang
268F Digram for Greater Yin
2690 White Flag
2691 Black Flag
2692 Hammer and Pick
2693 Anchor
2694 Crossed Swords
2695 Staff of Aesculapius
2696 Scales
2697 Alembic
2698 Flower
2699 Gear
269A Staff of Hermes
269B Atom Symbol
269C Fleur-De-Lis
269D Outlined White Star
269E Three Lines Converging Right
269F Three Lines Converging Left
26A0 Warning Sign
26A1 High Voltage Sign
26A2 Doubled Female Sign
26A3 Doubled Male Sign
26A4 Interlocked Female and Male Sign
26A5 Male and Female Sign
26A6 Male with Stroke Sign
26A7 Male with Stroke and Male and Female Sign
26A8 Vertical Male with Stroke Sign
26A9 Horizontal Male with Stroke Sign
26AA Medium White Circle
26AB Medium Black Circle
26AC Medium Small White Circle
26AD Marriage Symbol
26AE Divorce Symbol
26AF Unmarried Partnership Symbol
26B0 Coffin
26B1 Funeral Urn
26B2 Neuter
26B3 Ceres
26B4 Pallas
26B5 Juno
26B6 Vesta
26B7 Chiron
26B8 Black Moon Lilith
26B9 Sextile
26BA Semisextile
26BB Quincunx
26BC Sesquiquadrate
26BD Soccer Ball
26BE Baseball
26BF Squared Key
26C0 White Draughts Man
26C1 White Draughts King
26C2 Black Draughts Man
26C3 Black Draughts King
26C4 Snowman Without Snow
26C5 Sun Behind Cloud
26C6 Rain
26C7 Black Snowman
26C8 Thunder Cloud and Rain
26C9 Turned White Shogi Piece
26CA Turned Black Shogi Piece
26CB White Diamond in Square
26CC Crossing Lanes
26CD Disabled Car
26CE Ophiuchus
26CF Pick
26D0 Car Sliding
26D1 Helmet with White Cross
26D2 Circled Crossing Lanes
26D3 Chains
26D4 No Entry
26D5 Alternate One-Way Left Way Traffic
26D6 Black Two-Way Left Way Traffic
26D7 White Two-Way Left Way Traffic
26D8 Black Left Lane Merge
26D9 White Left Lane Merge
26DA Drive Slow Sign
26DB Heavy White Down-Pointing Triangle
26DC Left Closed Entry
26DD Squared Saltire
26DE Falling Diagonal in White Circle in Black Square
26DF Black Truck
26E0 Restricted Left Entry-1
26E1 Restricted Left Entry-2
26E2 Astronomical Symbol for Uranus
26E3 Heavy Circle with Stroke and Two Dots Above
26E4 Pentagram
26E5 Right-Handed Interlaced Pentagram
26E6 Left-Handed Interlaced Pentagram
26E7 Inverted Pentagram
26E8 Black Cross on Shield
26E9 Shinto Shrine
26EA Church
26EB Castle
26EC Historic Site
26ED Gear Without Hub
26EE Gear with Handles
26EF Map Symbol for Lighthouse
26F0 Mountain
26F1 Umbrella on Ground
26F2 Fountain
26F3 Flag in Hole
26F4 Ferry
26F5 Sailboat
26F6 Square Four Corners
26F7 Skier
26F8 Ice Skate
26F9 Person with Ball
26FA Tent
26FB Japanese Bank Symbol
26FC Headstone Graveyard Symbol
26FD Fuel Pump
26FE Cup on Black Square
26FF White Flag with Horizontal Middle Black Stripe
`,
	Dingbats: `
2702 Black Scissors
2709 Envelope
2713 Check Mark
2714 Heavy Check Mark
2717 Ballot X
2718 Heavy Ballot X
2720 Maltese Cross
272A Circled White Star
2736 Six Pointed Black Star
273D Heavy Teardrop-Spoked Asterisk
2752 Upper Right Shadowed White Square
2756 Black Diamond Minus White X
275B Heavy Single Turned Comma Quotation Mark Ornament
275C Heavy Single Comma Quotation Mark Ornament
275D Heavy Double Turned Comma Quotation Mark Ornament
275E Heavy Double Comma Quotation Mark Ornament
275F Heavy Low Single Comma Quotation Mark Ornament
2760 Heavy Low Double Comma Quotation Mark Ornament
2764 Heavy Black Heart
2772 Light Left Tortoise Shell Bracket Ornament
2773 Light Right Tortoise Shell Bracket Ornament
2776 Dingbat Negative Circled Digit One
2777 Dingbat Negative Circled Digit Two
2778 Dingbat Negative Circled Digit Three
2779 Dingbat Negative Circled Digit Four
277A Dingbat Negative Circled Digit Five
277B Dingbat Negative Circled Digit Six
277C Dingbat Negative Circled Digit Seven
277D Dingbat Negative Circled Digit Eight
277E Dingbat Negative Circled Digit Nine
277F Dingbat Negative Circled Number Ten
2780 Dingbat Circled Sans-Serif Digit One
2781 Dingbat Circled Sans-Serif Digit Two
2782 Dingbat Circled Sans-Serif Digit Three
2783 Dingbat Circled Sans-Serif Digit Four
2784 Dingbat Circled Sans-Serif Digit Five
2785 Dingbat Circled Sans-Serif Digit Six
2786 Dingbat Circled Sans-Serif Digit Seven
2787 Dingbat Circled Sans-Serif Digit Eight
2788 Dingbat Circled Sans-Serif Digit Nine
2789 Dingbat Circled Sans-Serif Number Ten
278A Dingbat Negative Circled Sans-Serif Digit One
278B Dingbat Negative Circled Sans-Serif Digit Two
278C Dingbat Negative Circled Sans-Serif Digit Three
278D Dingbat Negative Circled Sans-Serif Digit Four
278E Dingbat Negative Circled Sans-Serif Digit Five
278F Dingbat Negative Circled Sans-Serif Digit Six
2790 Dingbat Negative Circled Sans-Serif Digit Seven
2791 Dingbat Negative Circled Sans-Serif Digit Eight
2792 Dingbat Negative Circled Sans-Serif Digit Nine
2793 Dingbat Negative Circled Sans-Serif Number Ten
279B Drafting Point Rightwards Arrow
27A1 Black Rightwards Arrow
`,
	"Miscellaneous Mathematical Symbols-A": `
27C0 Three Dimensional Angle
27C1 White Triangle Containing Small White Triangle
27C2 Perpendicular
27C3 Open Subset
27C4 Open Superset
27C5 Left S-Shaped Bag Delimiter
27C6 Right S-Shaped Bag Delimiter
27C7 Or with Dot Inside
27C8 Reverse Solidus Preceding Subset
27C9 Superset Preceding Solidus
27CB Mathematical Rising Diagonal
27CC Long Division
27CD Mathematical Falling Diagonal
27D0 White Diamond with Centred Dot
27D1 And with Dot
27D2 Element of Opening Upwards
27D3 Lower Right Corner with Dot
27D4 Upper Left Corner with Dot
27D5 Left Outer Join
27D6 Right Outer Join
27D7 Full Outer Join
27D8 Large Up Tack
27D9 Large Down Tack
27DA Left and Right Double Turnstile
27DB Left and Right Tack
27DC Left Multimap
27DD Long Right Tack
27DE Long Left Tack
27DF Up Tack with Circle Above
27E0 Lozenge Divided by Horizontal Rule
27E1 White Concave-Sided Diamond
27E2 White Concave-Sided Diamond with Leftwards Tick
27E3 White Concave-Sided Diamond with Rightwards Tick
27E4 White Square with Leftwards Tick
27E5 White Square with Rightwards Tick
27E6 Mathematical Left White Square Bracket
27E7 Mathematical Right White Square Bracket
27E8 Mathematical Left Angle Bracket
27E9 Mathematical Right Angle Bracket
27EA Mathematical Left Double Angle Bracket
27EB Mathematical Right Double Angle Bracket
27EC Mathematical Left White Tortoise Shell Bracket
27ED Mathematical Right White Tortoise Shell Bracket
27EE Mathematical Left Flattened Parenthesis
27EF Mathematical Right Flattened Parenthesis
`,
	"Supplemental Arrows-A": `
27F0 Upwards Quadruple Arrow
27F1 Downwards Quadruple Arrow
27F2 Anticlockwise Gapped Circle Arrow
27F3 Clockwise Gapped Circle Arrow
27F4 Right Arrow with Circled Plus
27F5 Long Leftwards Arrow
27F6 Long Rightwards Arrow
27F7 Long Left Right Arrow
27F8 Long Leftwards Double Arrow
27F9 Long Rightwards Double Arrow
27FA Long Left Right Double Arrow
27FB Long Leftwards Arrow from Bar
27FC Long Rightwards Arrow from Bar
27FD Long Leftwards Double Arrow from Bar
27FE Long Rightwards Double Arrow from Bar
27FF Long Rightwards Squiggle Arrow
`,
	"Supplemental Arrows-B": `
2900 Rightwards Two-Headed Arrow with Vertical Stroke
2901 Rightwards Two-Headed Arrow with Double Vertical Stroke
2902 Leftwards Double Arrow with Vertical Stroke
2903 Rightwards Double Arrow with Vertical Stroke
2904 Left Right Double Arrow with Vertical Stroke
2905 Rightwards Two-Headed Arrow from Bar
2906 Leftwards Double Arrow from Bar
2907 Rightwards Double Arrow from Bar
2908 Downwards Arrow with Horizontal Stroke
2909 Upwards Arrow with Horizontal Stroke
290A Upwards Triple Arrow
290B Downwards Triple Arrow
290C Leftwards Double Dash Arrow
290D Rightwards Double Dash Arrow
290E Leftwards Triple Dash Arrow
290F Rightwards Triple Dash Arrow
2910 Rightwards Two-Headed Triple Dash Arrow
2911 Rightwards Arrow with Dotted Stem
2912 Upwards Arrow to Bar
2913 Downwards Arrow to Bar
2914 Rightwards Arrow with Tail with Vertical Stroke
2915 Rightwards Arrow with Tail with Double Vertical Stroke
2916 Rightwards Two-Headed Arrow with Tail
2917 Rightwards Two-Headed Arrow with Tail with Vertical Stroke
2918 Rightwards Two-Headed Arrow with Tail with Double Vertical Stroke
2919 Leftwards Arrow-Tail
291A Rightwards Arrow-Tail
291B Leftwards Double Arrow-Tail
291C Rightwards Double Arrow-Tail
291D Leftwards Arrow to Black Diamond
291E Rightwards Arrow to Black Diamond
291F Leftwards Arrow from Bar to Black Diamond
2920 Rightwards Arrow from Bar to Black Diamond
2921 North West and South East Arrow
2922 North East and South West Arrow
2923 North West Arrow with Hook
2924 North East Arrow with Hook
2925 South East Arrow with Hook
2926 South West Arrow with Hook
2927 North West Arrow and North East Arrow
2928 North East Arrow and South East Arrow
2929 South East Arrow and South West Arrow
292A South West Arrow and North West Arrow
292B Rising Diagonal Crossing Falling Diagonal
292C Falling Diagonal Crossing Rising Diagonal
292D South East Arrow Crossing North East Arrow
292E North East Arrow Crossing South East Arrow
292F Falling Diagonal Crossing North East Arrow
2930 Rising Diagonal Crossing South East Arrow
2931 North East Arrow Crossing North West Arrow
2932 North West Arrow Crossing North East Arrow
2933 Wave Arrow Pointing Directly Right
2934 Arrow Pointing Rightwards Then Curving Upwards
2935 Arrow Pointing Rightwards Then Curving Downwards
2936 Arrow Pointing Downwards Then Curving Leftwards
2937 Arrow Pointing Downwards Then Curving Rightwards
2938 Right-Side Arc Clockwise Arrow
2939 Left-Side Arc Anticlockwise Arrow
293A Top Arc Anticlockwise Arrow
293B Bottom Arc Anticlockwise Arrow
293C Top Arc Clockwise Arrow with Minus
293D Top Arc Anticlockwise Arrow with Plus
293E Lower Right Semicircular Clockwise Arrow
293F Lower Left Semicircular Anticlockwise Arrow
2940 Anticlockwise Closed Circle Arrow
2941 Clockwise Closed Circle Arrow
2942 Rightwards Arrow Above Short Leftwards Arrow
2943 Leftwards Arrow Above Short Rightwards Arrow
2944 Short Rightwards Arrow Above Leftwards Arrow
2945 Rightwards Arrow with Plus Below
2946 Leftwards Arrow with Plus Below
2947 Rightwards Arrow Through X
2948 Left Right Arrow Through Small Circle
2949 Upwards Two-Headed Arrow from Small Circle
294A Left Barb Up Right Barb Down Harpoon
294B Left Barb Down Right Barb Up Harpoon
294C Up Barb Right Down Barb Left Harpoon
294D Up Barb Left Down Barb Right Harpoon
294E Left Barb Up Right Barb Up Harpoon
294F Up Barb Right Down Barb Right Harpoon
2950 Left Barb Down Right Barb Down Harpoon
2951 Up Barb Left Down Barb Left Harpoon
2952 Leftwards Harpoon with Barb Up to Bar
2953 Rightwards Harpoon with Barb Up to Bar
2954 Upwards Harpoon with Barb Right to Bar
2955 Downwards Harpoon with Barb Right to Bar
2956 Leftwards Harpoon with Barb Down to Bar
2957 Rightwards Harpoon with Barb Down to Bar
2958 Upwards Harpoon with Barb Left to Bar
2959 Downwards Harpoon with Barb Left to Bar
295A Leftwards Harpoon with Barb Up from Bar
295B Rightwards Harpoon with Barb Up from Bar
295C Upwards Harpoon with Barb Right from Bar
295D Downwards Harpoon with Barb Right from Bar
295E Leftwards Harpoon with Barb Down from Bar
295F Rightwards Harpoon with Barb Down from Bar
2960 Upwards Harpoon with Barb Left from Bar
2961 Downwards Harpoon with Barb Left from Bar
2962 Leftwards Harpoon with Barb Up Above Leftwards Harpoon with Barb Down
2963 Upwards Harpoon with Barb Left Beside Upwards Harpoon with Barb Right
2964 Rightwards Harpoon with Barb Up Above Rightwards Harpoon with Barb Down
2965 Downwards Harpoon with Barb Left Beside Downwards Harpoon with Barb Right
2966 Leftwards Harpoon with Barb Up Above Rightwards Harpoon with Barb Up
2967 Leftwards Harpoon with Barb Down Above Rightwards Harpoon with Barb Down
2968 Rightwards Harpoon with Barb Up Above Leftwards Harpoon with Barb Up
2969 Rightwards Harpoon with Barb Down Above Leftwards Harpoon with Barb Down
296A Leftwards Harpoon with Barb Up Above Long Dash
296B Leftwards Harpoon with Barb Down Below Long Dash
296C Rightwards Harpoon with Barb Up Above Long Dash
296D Rightwards Harpoon with Barb Down Below Long Dash
296E Upwards Harpoon with Barb Left Beside Downwards Harpoon with Barb Right
296F Downwards Harpoon with Barb Left Beside Upwards Harpoon with Barb Right
2970 Right Double Arrow with Rounded Head
2971 Equals Sign Above Rightwards Arrow
2972 Tilde Operator Above Rightwards Arrow
2973 Leftwards Arrow Above Tilde Operator
2974 Rightwards Arrow Above Tilde Operator
2975 Rightwards Arrow Above Almost Equal To
2976 Less-Than Above Leftwards Arrow
2977 Leftwards Arrow Through Less-Than
2978 Greater-Than Above Rightwards Arrow
2979 Subset Above Rightwards Arrow
297A Leftwards Arrow Through Subset
297B Superset Above Leftwards Arrow
297C Left Fish Tail
297D Right Fish Tail
297E Up Fish Tail
297F Down Fish Tail
`,
	"Miscellaneous Mathematical Symbols-B": `
2980 Triple Vertical Bar Delimiter
2981 Z Notation Spot
2982 Z Notation Type Colon
2983 Left White Curly Bracket
2984 Right White Curly Bracket
2985 Left White Parenthesis
2986 Right White Parenthesis
2987 Z Notation Left Image Bracket
2988 Z Notation Right Image Bracket
2989 Z Notation Left Binding Bracket
298A Z Notation Right Binding Bracket
298B Left Square Bracket with Underbar
298C Right Square Bracket with Underbar
298D Left Square Bracket with Tick in Top Corner
298E Right Square Bracket with Tick in Bottom Corner
298F Left Square Bracket with Tick in Bottom Corner
2990 Right Square Bracket with Tick in Top Corner
2991 Left Angle Bracket with Dot
2992 Right Angle Bracket with Dot
2993 Left Arc Less-Than Bracket
2994 Right Arc Greater-Than Bracket
2995 Double Left Arc Greater-Than Bracket
2996 Double Right Arc Less-Than Bracket
2997 Left Black Tortoise Shell Bracket
2998 Right Black Tortoise Shell Bracket
2999 Dotted Fence
299A Vertical Zigzag Line
299B Measured Angle Opening Left
299C Right Angle Variant with Square
299D Measured Right Angle with Dot
299E Angle with S Inside
299F Acute Angle
29A0 Spherical Angle Opening Left
29A1 Spherical Angle Opening Up
29A2 Turned Angle
29A3 Reversed Angle
29A4 Angle with Underbar
29A5 Reversed Angle with Underbar
29A6 Oblique Angle Opening Up
29A7 Oblique Angle Opening Down
29A8 Measured Angle with Open Arm Ending in Arrow Pointing Up and Right
29A9 Measured Angle with Open Arm Ending in Arrow Pointing Up and Left
29AA Measured Angle with Open Arm Ending in Arrow Pointing Down and Right
29AB Measured Angle with Open Arm Ending in Arrow Pointing Down and Left
29AC Measured Angle with Open Arm Ending in Arrow Pointing Right and Up
29AD Measured Angle with Open Arm Ending in Arrow Pointing Left and Up
29AE Measured Angle with Open Arm Ending in Arrow Pointing Right and Down
29AF Measured Angle with Open Arm Ending in Arrow Pointing Left and Down
29B0 Reversed Empty Set
29B1 Empty Set with Overbar
29B2 Empty Set with Small Circle Above
29B3 Empty Set with Right Arrow Above
29B4 Empty Set with Left Arrow Above
29B5 Circle with Horizontal Bar
29B6 Circled Vertical Bar
29B7 Circled Parallel
29B8 Circled Reverse Solidus
29B9 Circled Perpendicular
29BA Circle Divided by Horizontal Bar and Top Half Divided by Vertical Bar
29BB Circle with Superimposed X
29BC Circled Anticlockwise-Rotated Division Sign
29BD Up Arrow Through Circle
29BE Circled White Bullet
29BF Circled Bullet
29C0 Circled Less-Than
29C1 Circled Greater-Than
29C2 Circle with Small Circle to the Right
29C3 Circle with Two Horizontal Strokes to the Right
29C4 Squared Rising Diagonal Slash
29C5 Squared Falling Diagonal Slash
29C6 Squared Asterisk
29C7 Squared Small Circle
29C8 Squared Square
29C9 Two Joined Squares
29CA Triangle with Dot Above
29CB Triangle with Underbar
29CC S in Triangle
29CD Triangle with Serifs At Bottom
29CE Right Triangle Above Left Triangle
29CF Left Triangle Beside Vertical Bar
29D0 Vertical Bar Beside Right Triangle
29D1 Bowtie with Left Half Black
29D2 Bowtie with Right Half Black
29D3 Black Bowtie
29D4 Times with Left Half Black
29D5 Times with Right Half Black
29D6 White Hourglass
29D7 Black Hourglass
29D8 Left Wiggly Fence
29D9 Right Wiggly Fence
29DA Left Double Wiggly Fence
29DB Right Double Wiggly Fence
29DC Incomplete Infinity
29DD Tie over Infinity
29DE Infinity Negated with Vertical Bar
29DF Double-Ended Multimap
29E0 Square with Contoured Outline
29E1 Increases As
29E2 Shuffle Product
29E3 Equals Sign and Slanted Parallel
29E4 Equals Sign and Slanted Parallel with Tilde Above
29E5 Identical to and Slanted Parallel
29E6 Gleich Stark
29E7 Thermodynamic
29E8 Down-Pointing Triangle with Left Half Black
29E9 Down-Pointing Triangle with Right Half Black
29EA Black Diamond with Down Arrow
29EB Black Lozenge
29EC White Circle with Down Arrow
29ED Black Circle with Down Arrow
29EE Error-Barred White Square
29EF Error-Barred Black Square
29F0 Error-Barred White Diamond
29F1 Error-Barred Black Diamond
29F2 Error-Barred White Circle
29F3 Error-Barred Black Circle
29F4 Rule-Delayed
29F5 Reverse Solidus Operator
29F6 Solidus with Overbar
29F7 Reverse Solidus with Horizontal Stroke
29F8 Big Solidus
29F9 Big Reverse Solidus
29FA Double Plus
29FB Triple Plus
29FC Left-Pointing Curved Angle Bracket
29FD Right-Pointing Curved Angle Bracket
29FE Tiny
29FF Miny
`,
	"Supplemental Mathematical Operators": `
2A00 N-Ary Circled Dot Operator
2A01 N-Ary Circled Plus Operator
2A02 N-Ary Circled Times Operator
2A03 N-Ary Union Operator with Dot
2A04 N-Ary Union Operator with Plus
2A05 N-Ary Square Intersection Operator
2A06 N-Ary Square Union Operator
2A07 Two Logical and Operator
2A08 Two Logical or Operator
2A09 N-Ary Times Operator
2A0A Modulo Two Sum
2A0B Summation with Integral
2A0C Quadruple Integral Operator
2A0D Finite Part Integral
2A0E Integral with Double Stroke
2A0F Integral Average with Slash
2A10 Circulation Function
2A11 Anticlockwise Integration
2A12 Line Integration with Rectangular Path Around Pole
2A13 Line Integration with Semicircular Path Around Pole
2A14 Line Integration Not Including the Pole
2A15 Integral Around A Point Operator
2A16 Quaternion Integral Operator
2A17 Integral with Leftwards Arrow with Hook
2A18 Integral with Times Sign
2A19 Integral with Intersection
2A1A Integral with Union
2A1B Integral with Overbar
2A1C Integral with Underbar
2A1D Join
2A1E Large Left Triangle Operator
2A1F Z Notation Schema Composition
2A20 Z Notation Schema Piping
2A21 Z Notation Schema Projection
2A22 Plus Sign with Small Circle Above
2A23 Plus Sign with Circumflex Accent Above
2A24 Plus Sign with Tilde Above
2A25 Plus Sign with Dot Below
2A26 Plus Sign with Tilde Below
2A27 Plus Sign with Subscript Two
2A28 Plus Sign with Black Triangle
2A29 Minus Sign with Comma Above
2A2A Minus Sign with Dot Below
2A2B Minus Sign with Falling Dots
2A2C Minus Sign with Rising Dots
2A2D Plus Sign in Left Half Circle
2A2E Plus Sign in Right Half Circle
2A2F Vector or Cross Product
2A30 Multiplication Sign with Dot Above
2A31 Multiplication Sign with Underbar
2A32 Semidirect Product with Bottom Closed
2A33 Smash Product
2A34 Multiplication Sign in Left Half Circle
2A35 Multiplication Sign in Right Half Circle
2A36 Circled Multiplication Sign with Circumflex Accent
2A37 Multiplication Sign in Double Circle
2A38 Circled Division Sign
2A39 Plus Sign in Triangle
2A3A Minus Sign in Triangle
2A3B Multiplication Sign in Triangle
2A3C Interior Product
2A3D Righthand Interior Product
2A3E Z Notation Relational Composition
2A3F Amalgamation or Coproduct
2A40 Intersection with Dot
2A41 Union with Minus Sign
2A42 Union with Overbar
2A43 Intersection with Overbar
2A44 Intersection with Logical And
2A45 Union with Logical Or
2A46 Union Above Intersection
2A47 Intersection Above Union
2A48 Union Above Bar Above Intersection
2A49 Intersection Above Bar Above Union
2A4A Union Beside and Joined with Union
2A4B Intersection Beside and Joined with Intersection
2A4C Closed Union with Serifs
2A4D Closed Intersection with Serifs
2A4E Double Square Intersection
2A4F Double Square Union
2A50 Closed Union with Serifs and Smash Product
2A51 Logical and with Dot Above
2A52 Logical or with Dot Above
2A53 Double Logical And
2A54 Double Logical Or
2A55 Two Intersecting Logical And
2A56 Two Intersecting Logical Or
2A57 Sloping Large Or
2A58 Sloping Large And
2A59 Logical or Overlapping Logical And
2A5A Logical and with Middle Stem
2A5B Logical or with Middle Stem
2A5C Logical and with Horizontal Dash
2A5D Logical or with Horizontal Dash
2A5E Logical and with Double Overbar
2A5F Logical and with Underbar
2A60 Logical and with Double Underbar
2A61 Small Vee with Underbar
2A62 Logical or with Double Overbar
2A63 Logical or with Double Underbar
2A64 Z Notation Domain Antirestriction
2A65 Z Notation Range Antirestriction
2A66 Equals Sign with Dot Below
2A67 Identical with Dot Above
2A68 Triple Horizontal Bar with Double Vertical Stroke
2A69 Triple Horizontal Bar with Triple Vertical Stroke
2A6A Tilde Operator with Dot Above
2A6B Tilde Operator with Rising Dots
2A6C Similar Minus Similar
2A6D Congruent with Dot Above
2A6E Equals with Asterisk
2A6F Almost Equal to with Circumflex Accent
2A70 Approximately Equal or Equal To
2A71 Equals Sign Above Plus Sign
2A72 Plus Sign Above Equals Sign
2A73 Equals Sign Above Tilde Operator
2A74 Double Colon Equal
2A75 Two Consecutive Equals Signs
2A76 Three Consecutive Equals Signs
2A77 Equals Sign with Two Dots Above and Two Dots Below
2A78 Equivalent with Four Dots Above
2A79 Less-Than with Circle Inside
2A7A Greater-Than with Circle Inside
2A7B Less-Than with Question Mark Above
2A7C Greater-Than with Question Mark Above
2A7D Less-Than or Slanted Equal To
2A7E Greater-Than or Slanted Equal To
2A7F Less-Than or Slanted Equal to with Dot Inside
2A80 Greater-Than or Slanted Equal to with Dot Inside
2A81 Less-Than or Slanted Equal to with Dot Above
2A82 Greater-Than or Slanted Equal to with Dot Above
2A83 Less-Than or Slanted Equal to with Dot Above Right
2A84 Greater-Than or Slanted Equal to with Dot Above Left
2A85 Less-Than or Approximate
2A86 Greater-Than or Approximate
2A87 Less-Than and Single-Line Not Equal To
2A88 Greater-Than and Single-Line Not Equal To
2A89 Less-Than and Not Approximate
2A8A Greater-Than and Not Approximate
2A8B Less-Than Above Double-Line Equal Above Greater-Than
2A8C Greater-Than Above Double-Line Equal Above Less-Than
2A8D Less-Than Above Similar or Equal
2A8E Greater-Than Above Similar or Equal
2A8F Less-Than Above Similar Above Greater-Than
2A90 Greater-Than Above Similar Above Less-Than
2A91 Less-Than Above Greater-Than Above Double-Line Equal
2A92 Greater-Than Above Less-Than Above Double-Line Equal
2A93 Less-Than Above Slanted Equal Above Greater-Than Above Slanted Equal
2A94 Greater-Than Above Slanted Equal Above Less-Than Above Slanted Equal
2A95 Slanted Equal to or Less-Than
2A96 Slanted Equal to or Greater-Than
2A97 Slanted Equal to or Less-Than with Dot Inside
2A98 Slanted Equal to or Greater-Than with Dot Inside
2A99 Double-Line Equal to or Less-Than
2A9A Double-Line Equal to or Greater-Than
2A9B Double-Line Slanted Equal to or Less-Than
2A9C Double-Line Slanted Equal to or Greater-Than
2A9D Similar or Less-Than
2A9E Similar or Greater-Than
2A9F Similar Above Less-Than Above Equals Sign
2AA0 Similar Above Greater-Than Above Equals Sign
2AA1 Double Nested Less-Than
2AA2 Double Nested Greater-Than
2AA3 Double Nested Less-Than with Underbar
2AA4 Greater-Than Overlapping Less-Than
2AA5 Greater-Than Beside Less-Than
2AA6 Less-Than Closed by Curve
2AA7 Greater-Than Closed by Curve
2AA8 Less-Than Closed by Curve Above Slanted Equal
2AA9 Greater-Than Closed by Curve Above Slanted Equal
2AAA Smaller Than
2AAB Larger Than
2AAC Smaller Than or Equal To
2AAD Larger Than or Equal To
2AAE Equals Sign with Bumpy Above
2AAF Precedes Above Single-Line Equals Sign
2AB0 Succeeds Above Single-Line Equals Sign
2AB1 Precedes Above Single-Line Not Equal To
2AB2 Succeeds Above Single-Line Not Equal To
2AB3 Precedes Above Equals Sign
2AB4 Succeeds Above Equals Sign
2AB5 Precedes Above Not Equal To
2AB6 Succeeds Above Not Equal To
2AB7 Precedes Above Almost Equal To
2AB8 Succeeds Above Almost Equal To
2AB9 Precedes Above Not Almost Equal To
2ABA Succeeds Above Not Almost Equal To
2ABB Double Precedes
2ABC Double Succeeds
2ABD Subset with Dot
2ABE Superset with Dot
2ABF Subset with Plus Sign Below
2AC0 Superset with Plus Sign Below
2AC1 Subset with Multiplication Sign Below
2AC2 Superset with Multiplication Sign Below
2AC3 Subset of or Equal to with Dot Above
2AC4 Superset of or Equal to with Dot Above
2AC5 Subset of Above Equals Sign
2AC6 Superset of Above Equals Sign
2AC7 Subset of Above Tilde Operator
2AC8 Superset of Above Tilde Operator
2AC9 Subset of Above Almost Equal To
2ACA Superset of Above Almost Equal To
2ACB Subset of Above Not Equal To
2ACC Superset of Above Not Equal To
2ACD Square Left Open Box Operator
2ACE Square Right Open Box Operator
2ACF Closed Subset
2AD0 Closed Superset
2AD1 Closed Subset or Equal To
2AD2 Closed Superset or Equal To
2AD3 Subset Above Superset
2AD4 Superset Above Subset
2AD5 Subset Above Subset
2AD6 Superset Above Superset
2AD7 Superset Beside Subset
2AD8 Superset Beside and Joined by Dash with Subset
2AD9 Element of Opening Downwards
2ADA Pitchfork with Tee Top
2ADB Transversal Intersection
2ADC Forking
2ADD Nonforking
2ADE Short Left Tack
2ADF Short Down Tack
2AE0 Short Up Tack
2AE1 Perpendicular with S
2AE2 Vertical Bar Triple Right Turnstile
2AE3 Double Vertical Bar Left Turnstile
2AE4 Vertical Bar Double Left Turnstile
2AE5 Double Vertical Bar Double Left Turnstile
2AE6 Long Dash from Left Member of Double Vertical
2AE7 Short Down Tack with Overbar
2AE8 Short Up Tack with Underbar
2AE9 Short Up Tack Above Short Down Tack
2AEA Double Down Tack
2AEB Double Up Tack
2AEC Double Stroke Not Sign
2AED Reversed Double Stroke Not Sign
2AEE Does Not Divide with Reversed Negation Slash
2AEF Vertical Line with Circle Above
2AF0 Vertical Line with Circle Below
2AF1 Down Tack with Circle Below
2AF2 Parallel with Horizontal Stroke
2AF3 Parallel with Tilde Operator
2AF4 Triple Vertical Bar Binary Relation
2AF5 Triple Vertical Bar with Horizontal Stroke
2AF6 Triple Colon Operator
2AF7 Triple Nested Less-Than
2AF8 Triple Nested Greater-Than
2AF9 Double-Line Slanted Less-Than or Equal To
2AFA Double-Line Slanted Greater-Than or Equal To
2AFB Triple Solidus Binary Relation
2AFC Large Triple Vertical Bar Operator
2AFD Double Solidus Operator
2AFE White Vertical Bar
2AFF N-Ary White Vertical Bar
`,
	"Miscellaneous Symbols and Arrows": `
2B05 Leftwards Black Arrow
2B06 Upwards Black Arrow
2B07 Downwards Black Arrow
2B08 North East Black Arrow
2B09 North West Black Arrow
2B0A South East Black Arrow
2B0B South West Black Arrow
2B12 Square with Top Half Black
2B13 Square with Bottom Half Black
2B14 Square with Upper Right Diagonal Half Black
2B15 Square with Lower Left Diagonal Half Black
2B16 Diamond with Left Half Black
2B17 Diamond with Right Half Black
2B18 Diamond with Top Half Black
2B19 Diamond with Bottom Half Black
2B1A Dotted Square
2B1B Black Large Square
2B1C White Large Square
2B1D Black Very Small Square
2B1E White Very Small Square
2B1F Black Pentagon
2B20 White Pentagon
2B21 White Hexagon
2B22 Black Hexagon
2B23 Horizontal Black Hexagon
2B24 Black Large Circle
2B25 Black Medium Diamond
2B26 White Medium Diamond
2B27 Black Medium Lozenge
2B28 White Medium Lozenge
2B29 Black Small Diamond
2B2A Black Small Lozenge
2B2B White Small Lozenge
2B2C Black Horizontal Ellipse
2B2D White Horizontal Ellipse
2B2E Black Vertical Ellipse
2B2F White Vertical Ellipse
2B30 Left Arrow with Small Circle
2B31 Three Leftwards Arrows
2B32 Left Arrow with Circled Plus
2B33 Long Leftwards Squiggle Arrow
2B34 Leftwards Two-Headed Arrow with Vertical Stroke
2B35 Leftwards Two-Headed Arrow with Double Vertical Stroke
2B36 Leftwards Two-Headed Arrow from Bar
2B37 Leftwards Two-Headed Triple Dash Arrow
2B38 Leftwards Arrow with Dotted Stem
2B39 Leftwards Arrow with Tail with Vertical Stroke
2B3A Leftwards Arrow with Tail with Double Vertical Stroke
2B3B Leftwards Two-Headed Arrow with Tail
2B3C Leftwards Two-Headed Arrow with Tail with Vertical Stroke
2B3D Leftwards Two-Headed Arrow with Tail with Double Vertical Stroke
2B3E Leftwards Arrow Through X
2B3F Wave Arrow Pointing Directly Left
2B40 Equals Sign Above Leftwards Arrow
2B41 Reverse Tilde Operator Above Leftwards Arrow
2B42 Leftwards Arrow Above Reverse Almost Equal To
2B43 Rightwards Arrow Through Greater-Than
2B44 Rightwards Arrow Through Superset
2B45 Leftwards Quadruple Arrow
2B46 Rightwards Quadruple Arrow
2B47 Reverse Tilde Operator Above Rightwards Arrow
2B48 Rightwards Arrow Above Reverse Almost Equal To
2B49 Tilde Operator Above Leftwards Arrow
2B4A Leftwards Arrow Above Almost Equal To
2B4B Leftwards Arrow Above Reverse Tilde Operator
2B4C Rightwards Arrow Above Reverse Tilde Operator
2B50 White Medium Star
2B51 Black Small Star
2B52 White Small Star
2B53 Black Right-Pointing Pentagon
2B54 White Right-Pointing Pentagon
2B98 Three-D Top-Lighted Leftwards Equilateral Arrowhead
2B99 Three-D Right-Lighted Upwards Equilateral Arrowhead
2B9A Three-D Top-Lighted Rightwards Equilateral Arrowhead
2B9B Three-D Left-Lighted Downwards Equilateral Arrowhead
2B9C Black Leftwards Equilateral Arrowhead
2B9D Black Upwards Equilateral Arrowhead
2B9E Black Rightwards Equilateral Arrowhead
2B9F Black Downwards Equilateral Arrowhead
`,
	"Supplemental Punctuation": `
2E00 Right Angle Substitution Marker
2E01 Right Angle Dotted Substitution Marker
2E02 Left Substitution Bracket
2E03 Right Substitution Bracket
2E04 Left Dotted Substitution Bracket
2E05 Right Dotted Substitution Bracket
2E06 Raised Interpolation Marker
2E07 Raised Dotted Interpolation Marker
2E08 Dotted Transposition Marker
2E09 Left Transposition Bracket
2E0A Right Transposition Bracket
2E0B Raised Square
2E0C Left Raised Omission Bracket
2E0D Right Raised Omission Bracket
2E0E Editorial Coronis
2E0F Paragraphos
2E10 Forked Paragraphos
2E11 Reversed Forked Paragraphos
2E12 Hypodiastole
2E13 Dotted Obelos
2E14 Downwards Ancora
2E15 Upwards Ancora
2E16 Dotted Right-Pointing Angle
2E17 Double Oblique Hyphen
2E18 Inverted Interrobang
2E19 Palm Branch
2E1A Hyphen with Diaeresis
2E1B Tilde with Ring Above
2E1C Left Low Paraphrase Bracket
2E1D Right Low Paraphrase Bracket
2E1E Tilde with Dot Above
2E1F Tilde with Dot Below
2E20 Left Vertical Bar with Quill
2E21 Right Vertical Bar with Quill
2E22 Top Left Half Bracket
2E23 Top Right Half Bracket
2E24 Bottom Left Half Bracket
2E25 Bottom Right Half Bracket
2E26 Left Sideways U Bracket
2E27 Right Sideways U Bracket
2E28 Left Double Parenthesis
2E29 Right Double Parenthesis
2E2A Two Dots over One Dot Punctuation
2E2B One Dot over Two Dots Punctuation
2E2C Squared Four Dot Punctuation
2E2D Five Dot Mark
2E2E Reversed Question Mark
2E2F Vertical Tilde
2E30 Ring Point
2E31 Word Separator Middle Dot
2E32 Turned Comma
2E33 Raised Dot
2E34 Raised Comma
2E35 Turned Semicolon
2E36 Dagger with Left Guard
2E37 Dagger with Right Guard
2E38 Turned Dagger
2E39 Top Half Section Sign
2E3A Two-Em Dash
2E3B Three-Em Dash
2E3C Stenographic Full Stop
2E3D Vertical Six Dots
2E3E Wiggly Vertical Line
2E3F Capitulum
2E40 Double Hyphen
2E41 Reversed Comma
2E42 Double Low-Reversed-9 Quotation Mark
2E43 Dash with Left Upturn
2E44 Double Suspension Mark
2E45 Inverted Low Kavyka
2E46 Inverted Low Kavyka with Kavyka Above
2E47 Low Kavyka
2E48 Low Kavyka with Dot
2E49 Double Stacked Comma
2E4A Dotted Solidus
2E4B Triple Dagger
2E4C Medieval Comma
2E4D Paragraphus Mark
2E4E Punctus Elevatus Mark
2E4F Cornish Verse Divider
2E50 Cross Patty with Right Crossbar
2E51 Cross Patty with Left Crossbar
2E52 Tironian Sign Capital Et
2E53 Medieval Exclamation Mark
2E54 Medieval Question Mark
2E55 Left Square Bracket with Stroke
2E56 Right Square Bracket with Stroke
2E57 Left Square Bracket with Double Stroke
2E58 Right Square Bracket with Double Stroke
2E59 Top Half Left Parenthesis
2E5A Top Half Right Parenthesis
2E5B Bottom Half Left Parenthesis
2E5C Bottom Half Right Parenthesis
2E5D Oblique Hyphen
`,
	"Enclosed Alphanumeric Supplement": `
1F10D Circled Zero with Slash
1F10E Circled Anticlockwise Arrow
1F10F Circled Dollar Sign with Overlaid Backslash
1F12F Copyleft Symbol
1F130 Squared Latin Capital Letter A
1F131 Squared Latin Capital Letter B
1F132 Squared Latin Capital Letter C
1F133 Squared Latin Capital Letter D
1F134 Squared Latin Capital Letter E
1F135 Squared Latin Capital Letter F
1F136 Squared Latin Capital Letter G
1F137 Squared Latin Capital Letter H
1F138 Squared Latin Capital Letter I
1F139 Squared Latin Capital Letter J
1F13A Squared Latin Capital Letter K
1F13B Squared Latin Capital Letter L
1F13C Squared Latin Capital Letter M
1F13D Squared Latin Capital Letter N
1F13E Squared Latin Capital Letter O
1F13F Squared Latin Capital Letter P
1F140 Squared Latin Capital Letter Q
1F141 Squared Latin Capital Letter R
1F142 Squared Latin Capital Letter S
1F143 Squared Latin Capital Letter T
1F144 Squared Latin Capital Letter U
1F145 Squared Latin Capital Letter V
1F146 Squared Latin Capital Letter W
1F147 Squared Latin Capital Letter X
1F148 Squared Latin Capital Letter Y
1F149 Squared Latin Capital Letter Z
1F16A Raised Mc Sign
1F16B Raised Md Sign
1F16C Raised Mr Sign
1F16D Circled Cc
1F16E Circled C with Overlaid Backslash
1F16F Circled Human Figure
`,
	"Basic Latin": `
0021 Exclamation Mark
0022 Quotation Mark
0023 Number Sign
0024 Dollar Sign
0025 Percent Sign
0026 Ampersand
0027 Apostrophe
0028 Left Parenthesis
0029 Right Parenthesis
002A Asterisk
002B Plus Sign
002C Comma
002D Hyphen-Minus
002E Full Stop
002F Solidus
0030 Digit Zero
0031 Digit One
0032 Digit Two
0033 Digit Three
0034 Digit Four
0035 Digit Five
0036 Digit Six
0037 Digit Seven
0038 Digit Eight
0039 Digit Nine
003A Colon
003B Semicolon
003C Less-Than Sign
003D Equals Sign
003E Greater-Than Sign
003F Question Mark
0040 Commercial At
0041 Latin Capital Letter A
0042 Latin Capital Letter B
0043 Latin Capital Letter C
0044 Latin Capital Letter D
0045 Latin Capital Letter E
0046 Latin Capital Letter F
0047 Latin Capital Letter G
0048 Latin Capital Letter H
0049 Latin Capital Letter I
004A Latin Capital Letter J
004B Latin Capital Letter K
004C Latin Capital Letter L
004D Latin Capital Letter M
004E Latin Capital Letter N
004F Latin Capital Letter O
0050 Latin Capital Letter P
0051 Latin Capital Letter Q
0052 Latin Capital Letter R
0053 Latin Capital Letter S
0054 Latin Capital Letter T
0055 Latin Capital Letter U
0056 Latin Capital Letter V
0057 Latin Capital Letter W
0058 Latin Capital Letter X
0059 Latin Capital Letter Y
005A Latin Capital Letter Z
005B Left Square Bracket
005C Reverse Solidus
005D Right Square Bracket
005E Circumflex Accent
005F Low Line
0060 Grave Accent
0061 Latin Small Letter A
0062 Latin Small Letter B
0063 Latin Small Letter C
0064 Latin Small Letter D
0065 Latin Small Letter E
0066 Latin Small Letter F
0067 Latin Small Letter G
0068 Latin Small Letter H
0069 Latin Small Letter I
006A Latin Small Letter J
006B Latin Small Letter K
006C Latin Small Letter L
006D Latin Small Letter M
006E Latin Small Letter N
006F Latin Small Letter O
0070 Latin Small Letter P
0071 Latin Small Letter Q
0072 Latin Small Letter R
0073 Latin Small Letter S
0074 Latin Small Letter T
0075 Latin Small Letter U
0076 Latin Small Letter V
0077 Latin Small Letter W
0078 Latin Small Letter X
0079 Latin Small Letter Y
007A Latin Small Letter Z
007B Left Curly Bracket
007C Vertical Line
007D Right Curly Bracket
007E Tilde
`,
	"Latin-1 Supplement": `
00A1 Inverted Exclamation Mark
00A2 Cent Sign
00A3 Pound Sign
00A4 Currency Sign
00A5 Yen Sign
00A6 Broken Bar
00A7 Section Sign
00A8 Diaeresis
00A9 Copyright Sign
00AA Feminine Ordinal Indicator
00AB Left-Pointing Double Angle Quotation Mark
00AC Not Sign
00AE Registered Sign
00AF Macron
00B0 Degree Sign
00B1 Plus-Minus Sign
00B2 Superscript Two
00B3 Superscript Three
00B4 Acute Accent
00B5 Micro Sign
00B6 Pilcrow Sign
00B7 Middle Dot
00B8 Cedilla
00B9 Superscript One
00BA Masculine Ordinal Indicator
00BB Right-Pointing Double Angle Quotation Mark
00BC Vulgar Fraction One Quarter
00BD Vulgar Fraction One Half
00BE Vulgar Fraction Three Quarters
00BF Inverted Question Mark
00C0 Latin Capital Letter A with Grave
00C1 Latin Capital Letter A with Acute
00C2 Latin Capital Letter A with Circumflex
00C3 Latin Capital Letter A with Tilde
00C4 Latin Capital Letter A with Diaeresis
00C5 Latin Capital Letter A with Ring Above
00C6 Latin Capital Letter AE
00C7 Latin Capital Letter C with Cedilla
00C8 Latin Capital Letter E with Grave
00C9 Latin Capital Letter E with Acute
00CA Latin Capital Letter E with Circumflex
00CB Latin Capital Letter E with Diaeresis
00CC Latin Capital Letter I with Grave
00CD Latin Capital Letter I with Acute
00CE Latin Capital Letter I with Circumflex
00CF Latin Capital Letter I with Diaeresis
00D0 Latin Capital Letter Eth
00D1 Latin Capital Letter N with Tilde
00D2 Latin Capital Letter O with Grave
00D3 Latin Capital Letter O with Acute
00D4 Latin Capital Letter O with Circumflex
00D5 Latin Capital Letter O with Tilde
00D6 Latin Capital Letter O with Diaeresis
00D7 Multiplication Sign
00D8 Latin Capital Letter O with Stroke
00D9 Latin Capital Letter U with Grave
00DA Latin Capital Letter U with Acute
00DB Latin Capital Letter U with Circumflex
00DC Latin Capital Letter U with Diaeresis
00DD Latin Capital Letter Y with Acute
00DE Latin Capital Letter Thorn
00DF Latin Small Letter Sharp S
00E0 Latin Small Letter A with Grave
00E1 Latin Small Letter A with Acute
00E2 Latin Small Letter A with Circumflex
00E3 Latin Small Letter A with Tilde
00E4 Latin Small Letter A with Diaeresis
00E5 Latin Small Letter A with Ring Above
00E6 Latin Small Letter AE
00E7 Latin Small Letter C with Cedilla
00E8 Latin Small Letter E with Grave
00E9 Latin Small Letter E with Acute
00EA Latin Small Letter E with Circumflex
00EB Latin Small Letter E with Diaeresis
00EC Latin Small Letter I with Grave
00ED Latin Small Letter I with Acute
00EE Latin Small Letter I with Circumflex
00EF Latin Small Letter I with Diaeresis
00F0 Latin Small Letter Eth
00F1 Latin Small Letter N with Tilde
00F2 Latin Small Letter O with Grave
00F3 Latin Small Letter O with Acute
00F4 Latin Small Letter O with Circumflex
00F5 Latin Small Letter O with Tilde
00F6 Latin Small Letter O with Diaeresis
00F7 Division Sign
00F8 Latin Small Letter O with Stroke
00F9 Latin Small Letter U with Grave
00FA Latin Small Letter U with Acute
00FB Latin Small Letter U with Circumflex
00FC Latin Small Letter U with Diaeresis
00FD Latin Small Letter Y with Acute
00FE Latin Small Letter Thorn
00FF Latin Small Letter Y with Diaeresis
`,
	"Latin Extended-A": `
0100 Latin Capital Letter A with Macron
0101 Latin Small Letter A with Macron
0102 Latin Capital Letter A with Breve
0103 Latin Small Letter A with Breve
0104 Latin Capital Letter A with Ogonek
0105 Latin Small Letter A with Ogonek
0106 Latin Capital Letter C with Acute
0107 Latin Small Letter C with Acute
0108 Latin Capital Letter C with Circumflex
0109 Latin Small Letter C with Circumflex
010A Latin Capital Letter C with Dot Above
010B Latin Small Letter C with Dot Above
010C Latin Capital Letter C with Caron
010D Latin Small Letter C with Caron
010E Latin Capital Letter D with Caron
010F Latin Small Letter D with Caron
0110 Latin Capital Letter D with Stroke
0111 Latin Small Letter D with Stroke
0112 Latin Capital Letter E with Macron
0113 Latin Small Letter E with Macron
0114 Latin Capital Letter E with Breve
0115 Latin Small Letter E with Breve
0116 Latin Capital Letter E with Dot Above
0117 Latin Small Letter E with Dot Above
0118 Latin Capital Letter E with Ogonek
0119 Latin Small Letter E with Ogonek
011A Latin Capital Letter E with Caron
011B Latin Small Letter E with Caron
011C Latin Capital Letter G with Circumflex
011D Latin Small Letter G with Circumflex
011E Latin Capital Letter G with Breve
011F Latin Small Letter G with Breve
0120 Latin Capital Letter G with Dot Above
0121 Latin Small Letter G with Dot Above
0122 Latin Capital Letter G with Cedilla
0123 Latin Small Letter G with Cedilla
0124 Latin Capital Letter H with Circumflex
0125 Latin Small Letter H with Circumflex
0126 Latin Capital Letter H with Stroke
0127 Latin Small Letter H with Stroke
0128 Latin Capital Letter I with Tilde
0129 Latin Small Letter I with Tilde
012A Latin Capital Letter I with Macron
012B Latin Small Letter I with Macron
012C Latin Capital Letter I with Breve
012D Latin Small Letter I with Breve
012E Latin Capital Letter I with Ogonek
012F Latin Small Letter I with Ogonek
0130 Latin Capital Letter I with Dot Above
0131 Latin Small Letter Dotless I
0132 Latin Capital Ligature IJ
0133 Latin Small Ligature IJ
0134 Latin Capital Letter J with Circumflex
0135 Latin Small Letter J with Circumflex
0136 Latin Capital Letter K with Cedilla
0137 Latin Small Letter K with Cedilla
0138 Latin Small Letter Kra
0139 Latin Capital Letter L with Acute
013A Latin Small Letter L with Acute
013B Latin Capital Letter L with Cedilla
013C Latin Small Letter L with Cedilla
013D Latin Capital Letter L with Caron
013E Latin Small Letter L with Caron
013F Latin Capital Letter L with Middle Dot
0140 Latin Small Letter L with Middle Dot
0141 Latin Capital Letter L with Stroke
0142 Latin Small Letter L with Stroke
0143 Latin Capital Letter N with Acute
0144 Latin Small Letter N with Acute
0145 Latin Capital Letter N with Cedilla
0146 Latin Small Letter N with Cedilla
0147 Latin Capital Letter N with Caron
0148 Latin Small Letter N with Caron
0149 Latin Small Letter N Preceded by Apostrophe
014A Latin Capital Letter Eng
014B Latin Small Letter Eng
014C Latin Capital Letter O with Macron
014D Latin Small Letter O with Macron
014E Latin Capital Letter O with Breve
014F Latin Small Letter O with Breve
0150 Latin Capital Letter O with Double Acute
0151 Latin Small Letter O with Double Acute
0152 Latin Capital Ligature OE
0153 Latin Small Ligature OE
0154 Latin Capital Letter R with Acute
0155 Latin Small Letter R with Acute
0156 Latin Capital Letter R with Cedilla
0157 Latin Small Letter R with Cedilla
0158 Latin Capital Letter R with Caron
0159 Latin Small Letter R with Caron
015A Latin Capital Letter S with Acute
015B Latin Small Letter S with Acute
015C Latin Capital Letter S with Circumflex
015D Latin Small Letter S with Circumflex
015E Latin Capital Letter S with Cedilla
015F Latin Small Letter S with Cedilla
0160 Latin Capital Letter S with Caron
0161 Latin Small Letter S with Caron
0162 Latin Capital Letter T with Cedilla
0163 Latin Small Letter T with Cedilla
0164 Latin Capital Letter T with Caron
0165 Latin Small Letter T with Caron
0166 Latin Capital Letter T with Stroke
0167 Latin Small Letter T with Stroke
0168 Latin Capital Letter U with Tilde
0169 Latin Small Letter U with Tilde
016A Latin Capital Letter U with Macron
016B Latin Small Letter U with Macron
016C Latin Capital Letter U with Breve
016D Latin Small Letter U with Breve
016E Latin Capital Letter U with Ring Above
016F Latin Small Letter U with Ring Above
0170 Latin Capital Letter U with Double Acute
0171 Latin Small Letter U with Double Acute
0172 Latin Capital Letter U with Ogonek
0173 Latin Small Letter U with Ogonek
0174 Latin Capital Letter W with Circumflex
0175 Latin Small Letter W with Circumflex
0176 Latin Capital Letter Y with Circumflex
0177 Latin Small Letter Y with Circumflex
0178 Latin Capital Letter Y with Diaeresis
0179 Latin Capital Letter Z with Acute
017A Latin Small Letter Z with Acute
017B Latin Capital Letter Z with Dot Above
017C Latin Small Letter Z with Dot Above
017D Latin Capital Letter Z with Caron
017E Latin Small Letter Z with Caron
017F Latin Small Letter Long S
`,
	"Latin Extended-B": `
0180 Latin Small Letter B with Stroke
0181 Latin Capital Letter B with Hook
0182 Latin Capital Letter B with Topbar
0183 Latin Small Letter B with Topbar
0184 Latin Capital Letter Tone Six
0185 Latin Small Letter Tone Six
0186 Latin Capital Letter Open O
0187 Latin Capital Letter C with Hook
0188 Latin Small Letter C with Hook
0189 Latin Capital Letter African D
018A Latin Capital Letter D with Hook
018B Latin Capital Letter D with Topbar
018C Latin Small Letter D with Topbar
018D Latin Small Letter Turned Delta
018E Latin Capital Letter Reversed E
018F Latin Capital Letter Schwa
0190 Latin Capital Letter Open E
0191 Latin Capital Letter F with Hook
0192 Latin Small Letter F with Hook
0193 Latin Capital Letter G with Hook
0194 Latin Capital Letter Gamma
0195 Latin Small Letter HV
0196 Latin Capital Letter Iota
0197 Latin Capital Letter I with Stroke
0198 Latin Capital Letter K with Hook
0199 Latin Small Letter K with Hook
019A Latin Small Letter L with Bar
019B Latin Small Letter Lambda with Stroke
019C Latin Capital Letter Turned M
019D Latin Capital Letter N with Left Hook
019E Latin Small Letter N with Long Right Leg
019F Latin Capital Letter O with Middle Tilde
01A0 Latin Capital Letter O with Horn
01A1 Latin Small Letter O with Horn
01A2 Latin Capital Letter Gha
01A3 Latin Small Letter Gha
01A4 Latin Capital Letter P with Hook
01A5 Latin Small Letter P with Hook
01A6 Latin Letter Yr
01A7 Latin Capital Letter Tone Two
01A8 Latin Small Letter Tone Two
01A9 Latin Capital Letter Esh
01AA Latin Letter Reversed Esh Loop
01AB Latin Small Letter T with Palatal Hook
01AC Latin Capital Letter T with Hook
01AD Latin Small Letter T with Hook
01AE Latin Capital Letter T with Retroflex Hook
01AF Latin Capital Letter U with Horn
01B0 Latin Small Letter U with Horn
01B1 Latin Capital Letter Upsilon
01B2 Latin Capital Letter V with Hook
01B3 Latin Capital Letter Y with Hook
01B4 Latin Small Letter Y with Hook
01B5 Latin Capital Letter Z with Stroke
01B6 Latin Small Letter Z with Stroke
01B7 Latin Capital Letter Ezh
01B8 Latin Capital Letter Ezh Reversed
01B9 Latin Small Letter Ezh Reversed
01BA Latin Small Letter Ezh with Tail
01BB Latin Letter Two with Stroke
01BC Latin Capital Letter Tone Five
01BD Latin Small Letter Tone Five
01BE Latin Letter Inverted Glottal Stop with Stroke
01BF Latin Letter Wynn
01C0 Latin Letter Dental Click
01C1 Latin Letter Lateral Click
01C2 Latin Letter Alveolar Click
01C3 Latin Letter Retroflex Click
01C4 Latin Capital Letter DZ with Caron
01C5 Latin Capital Letter D with Small Letter Z with Caron
01C6 Latin Small Letter DZ with Caron
01C7 Latin Capital Letter LJ
01C8 Latin Capital Letter L with Small Letter J
01C9 Latin Small Letter LJ
01CA Latin Capital Letter NJ
01CB Latin Capital Letter N with Small Letter J
01CC Latin Small Letter NJ
01CD Latin Capital Letter A with Caron
01CE Latin Small Letter A with Caron
01CF Latin Capital Letter I with Caron
01D0 Latin Small Letter I with Caron
01D1 Latin Capital Letter O with Caron
01D2 Latin Small Letter O with Caron
01D3 Latin Capital Letter U with Caron
01D4 Latin Small Letter U with Caron
01D5 Latin Capital Letter U with Diaeresis and Macron
01D6 Latin Small Letter U with Diaeresis and Macron
01D7 Latin Capital Letter U with Diaeresis and Acute
01D8 Latin Small Letter U with Diaeresis and Acute
01D9 Latin Capital Letter U with Diaeresis and Caron
01DA Latin Small Letter U with Diaeresis and Caron
01DB Latin Capital Letter U with Diaeresis and Grave
01DC Latin Small Letter U with Diaeresis and Grave
01DD Latin Small Letter Turned E
01DE Latin Capital Letter A with Diaeresis and Macron
01DF Latin Small Letter A with Diaeresis and Macron
01E0 Latin Capital Letter A with Dot Above and Macron
01E1 Latin Small Letter A with Dot Above and Macron
01E2 Latin Capital Letter AE with Macron
01E3 Latin Small Letter AE with Macron
01E4 Latin Capital Letter G with Stroke
01E5 Latin Small Letter G with Stroke
01E6 Latin Capital Letter G with Caron
01E7 Latin Small Letter G with Caron
01E8 Latin Capital Letter K with Caron
01E9 Latin Small Letter K with Caron
01EA Latin Capital Letter O with Ogonek
01EB Latin Small Letter O with Ogonek
01EC Latin Capital Letter O with Ogonek and Macron
01ED Latin Small Letter O with Ogonek and Macron
01EE Latin Capital Letter Ezh with Caron
01EF Latin Small Letter Ezh with Caron
01F0 Latin Small Letter J with Caron
01F1 Latin Capital Letter DZ
01F2 Latin Capital Letter D with Small Letter Z
01F3 Latin Small Letter DZ
01F4 Latin Capital Letter G with Acute
01F5 Latin Small Letter G with Acute
01F6 Latin Capital Letter Hwair
01F7 Latin Capital Letter Wynn
01F8 Latin Capital Letter N with Grave
01F9 Latin Small Letter N with Grave
01FA Latin Capital Letter A with Ring Above and Acute
01FB Latin Small Letter A with Ring Above and Acute
01FC Latin Capital Letter AE with Acute
01FD Latin Small Letter AE with Acute
01FE Latin Capital Letter O with Stroke and Acute
01FF Latin Small Letter O with Stroke and Acute
0200 Latin Capital Letter A with Double Grave
0201 Latin Small Letter A with Double Grave
0202 Latin Capital Letter A with Inverted Breve
0203 Latin Small Letter A with Inverted Breve
0204 Latin Capital Letter E with Double Grave
0205 Latin Small Letter E with Double Grave
0206 Latin Capital Letter E with Inverted Breve
0207 Latin Small Letter E with Inverted Breve
0208 Latin Capital Letter I with Double Grave
0209 Latin Small Letter I with Double Grave
020A Latin Capital Letter I with Inverted Breve
020B Latin Small Letter I with Inverted Breve
020C Latin Capital Letter O with Double Grave
020D Latin Small Letter O with Double Grave
020E Latin Capital Letter O with Inverted Breve
020F Latin Small Letter O with Inverted Breve
0210 Latin Capital Letter R with Double Grave
0211 Latin Small Letter R with Double Grave
0212 Latin Capital Letter R with Inverted Breve
0213 Latin Small Letter R with Inverted Breve
0214 Latin Capital Letter U with Double Grave
0215 Latin Small Letter U with Double Grave
0216 Latin Capital Letter U with Inverted Breve
0217 Latin Small Letter U with Inverted Breve
0218 Latin Capital Letter S with Comma Below
0219 Latin Small Letter S with Comma Below
021A Latin Capital Letter T with Comma Below
021B Latin Small Letter T with Comma Below
021C Latin Capital Letter Yogh
021D Latin Small Letter Yogh
021E Latin Capital Letter H with Caron
021F Latin Small Letter H with Caron
0220 Latin Capital Letter N with Long Right Leg
0221 Latin Small Letter D with Curl
0222 Latin Capital Letter OU
0223 Latin Small Letter OU
0224 Latin Capital Letter Z with Hook
0225 Latin Small Letter Z with Hook
0226 Latin Capital Letter A with Dot Above
0227 Latin Small Letter A with Dot Above
0228 Latin Capital Letter E with Cedilla
0229 Latin Small Letter E with Cedilla
022A Latin Capital Letter O with Diaeresis and Macron
022B Latin Small Letter O with Diaeresis and Macron
022C Latin Capital Letter O with Tilde and Macron
022D Latin Small Letter O with Tilde and Macron
022E Latin Capital Letter O with Dot Above
022F Latin Small Letter O with Dot Above
0230 Latin Capital Letter O with Dot Above and Macron
0231 Latin Small Letter O with Dot Above and Macron
0232 Latin Capital Letter Y with Macron
0233 Latin Small Letter Y with Macron
0234 Latin Small Letter L with Curl
0235 Latin Small Letter N with Curl
0236 Latin Small Letter T with Curl
0237 Latin Small Letter Dotless J
0238 Latin Small Letter DB Digraph
0239 Latin Small Letter QP Digraph
023A Latin Capital Letter A with Stroke
023B Latin Capital Letter C with Stroke
023C Latin Small Letter C with Stroke
023D Latin Capital Letter L with Bar
023E Latin Capital Letter T with Diagonal Stroke
023F Latin Small Letter S with Swash Tail
0240 Latin Small Letter Z with Swash Tail
0241 Latin Capital Letter Glottal Stop
0242 Latin Small Letter Glottal Stop
0243 Latin Capital Letter B with Stroke
0244 Latin Capital Letter U Bar
0245 Latin Capital Letter Turned V
0246 Latin Capital Letter E with Stroke
0247 Latin Small Letter E with Stroke
0248 Latin Capital Letter J with Stroke
0249 Latin Small Letter J with Stroke
024A Latin Capital Letter Small Q with Hook Tail
024B Latin Small Letter Q with Hook Tail
024C Latin Capital Letter R with Stroke
024D Latin Small Letter R with Stroke
024E Latin Capital Letter Y with Stroke
024F Latin Small Letter Y with Stroke
`,
	"IPA Extensions": `
0250 Latin Small Letter Turned A
0251 Latin Small Letter Alpha
0252 Latin Small Letter Turned Alpha
0253 Latin Small Letter B with Hook
0254 Latin Small Letter Open O
0255 Latin Small Letter C with Curl
0256 Latin Small Letter D with Tail
0257 Latin Small Letter D with Hook
0258 Latin Small Letter Reversed E
0259 Latin Small Letter Schwa
025A Latin Small Letter Schwa with Hook
025B Latin Small Letter Open E
025C Latin Small Letter Reversed Open E
025D Latin Small Letter Reversed Open E with Hook
025E Latin Small Letter Closed Reversed Open E
025F Latin Small Letter Dotless J with Stroke
0260 Latin Small Letter G with Hook
0261 Latin Small Letter Script G
0262 Latin Letter Small Capital G
0263 Latin Small Letter Gamma
0264 Latin Small Letter Rams Horn
0265 Latin Small Letter Turned H
0266 Latin Small Letter H with Hook
0267 Latin Small Letter Heng with Hook
0268 Latin Small Letter I with Stroke
0269 Latin Small Letter Iota
026A Latin Letter Small Capital I
026B Latin Small Letter L with Middle Tilde
026C Latin Small Letter L with Belt
026D Latin Small Letter L with Retroflex Hook
026E Latin Small Letter Lezh
026F Latin Small Letter Turned M
0270 Latin Small Letter Turned M with Long Leg
0271 Latin Small Letter M with Hook
0272 Latin Small Letter N with Left Hook
0273 Latin Small Letter N with Retroflex Hook
0274 Latin Letter Small Capital N
0275 Latin Small Letter Barred O
0276 Latin Letter Small Capital OE
0277 Latin Small Letter Closed Omega
0278 Latin Small Letter Phi
0279 Latin Small Letter Turned R
027A Latin Small Letter Turned R with Long Leg
027B Latin Small Letter Turned R with Hook
027C Latin Small Letter R with Long Leg
027D Latin Small Letter R with Tail
027E Latin Small Letter R with Fishhook
027F Latin Small Letter Reversed R with Fishhook
0280 Latin Letter Small Capital R
0281 Latin Letter Small Capital Inverted R
0282 Latin Small Letter S with Hook
0283 Latin Small Letter Esh
0284 Latin Small Letter Dotless J with Stroke and Hook
0285 Latin Small Letter Squat Reversed Esh
0286 Latin Small Letter Esh with Curl
0287 Latin Small Letter Turned T
0288 Latin Small Letter T with Retroflex Hook
0289 Latin Small Letter U Bar
028A Latin Small Letter Upsilon
028B Latin Small Letter V with Hook
028C Latin Small Letter Turned V
028D Latin Small Letter Turned W
028E Latin Small Letter Turned Y
028F Latin Letter Small Capital Y
0290 Latin Small Letter Z with Retroflex Hook
0291 Latin Small Letter Z with Curl
0292 Latin Small Letter Ezh
0293 Latin Small Letter Ezh with Curl
0294 Latin Letter Glottal Stop
0295 Latin Letter Pharyngeal Voiced Fricative
0296 Latin Letter Inverted Glottal Stop
0297 Latin Letter Stretched C
0298 Latin Letter Bilabial Click
0299 Latin Letter Small Capital B
029A Latin Small Letter Closed Open E
029B Latin Letter Small Capital G with Hook
029C Latin Letter Small Capital H
029D Latin Small Letter J with Crossed-Tail
029E Latin Small Letter Turned K
029F Latin Letter Small Capital L
02A0 Latin Small Letter Q with Hook
02A1 Latin Letter Glottal Stop with Stroke
02A2 Latin Letter Reversed Glottal Stop with Stroke
02A3 Latin Small Letter DZ Digraph
02A4 Latin Small Letter Dezh Digraph
02A5 Latin Small Letter DZ Digraph with Curl
02A6 Latin Small Letter TS Digraph
02A7 Latin Small Letter Tesh Digraph
02A8 Latin Small Letter TC Digraph with Curl
02A9 Latin Small Letter Feng Digraph
02AA Latin Small Letter LS Digraph
02AB Latin Small Letter LZ Digraph
02AC Latin Letter Bilabial Percussive
02AD Latin Letter Bidental Percussive
02AE Latin Small Letter Turned H with Fishhook
02AF Latin Small Letter Turned H with Fishhook and Tail
`,
	"Spacing Modifier Letters": `
02B0 Modifier Letter Small H
02B1 Modifier Letter Small H with Hook
02B2 Modifier Letter Small J
02B3 Modifier Letter Small R
02B4 Modifier Letter Small Turned R
02B5 Modifier Letter Small Turned R with Hook
02B6 Modifier Letter Small Capital Inverted R
02B7 Modifier Letter Small W
02B8 Modifier Letter Small Y
02B9 Modifier Letter Prime
02BA Modifier Letter Double Prime
02BB Modifier Letter Turned Comma
02BC Modifier Letter Apostrophe
02BD Modifier Letter Reversed Comma
02BE Modifier Letter Right Half Ring
02BF Modifier Letter Left Half Ring
02C0 Modifier Letter Glottal Stop
02C1 Modifier Letter Reversed Glottal Stop
02C2 Modifier Letter Left Arrowhead
02C3 Modifier Letter Right Arrowhead
02C4 Modifier Letter Up Arrowhead
02C5 Modifier Letter Down Arrowhead
02C6 Modifier Letter Circumflex Accent
02C7 Caron
02C8 Modifier Letter Vertical Line
02C9 Modifier Letter Macron
02CA Modifier Letter Acute Accent
02CB Modifier Letter Grave Accent
02CC Modifier Letter Low Vertical Line
02CD Modifier Letter Low Macron
02CE Modifier Letter Low Grave Accent
02CF Modifier Letter Low Acute Accent
02D0 Modifier Letter Triangular Colon
02D1 Modifier Letter Half Triangular Colon
02D2 Modifier Letter Centred Right Half Ring
02D3 Modifier Letter Centred Left Half Ring
02D4 Modifier Letter Up Tack
02D5 Modifier Letter Down Tack
02D6 Modifier Letter Plus Sign
02D7 Modifier Letter Minus Sign
02D8 Breve
02D9 Dot Above
02DA Ring Above
02DB Ogonek
02DC Small Tilde
02DD Double Acute Accent
02DE Modifier Letter Rhotic Hook
02DF Modifier Letter Cross Accent
02E0 Modifier Letter Small Gamma
02E1 Modifier Letter Small L
02E2 Modifier Letter Small S
02E3 Modifier Letter Small X
02E4 Modifier Letter Small Reversed Glottal Stop
02E5 Modifier Letter Extra-High Tone Bar
02E6 Modifier Letter High Tone Bar
02E7 Modifier Letter Mid Tone Bar
02E8 Modifier Letter Low Tone Bar
02E9 Modifier Letter Extra-Low Tone Bar
02EA Modifier Letter Yin Departing Tone Mark
02EB Modifier Letter Yang Departing Tone Mark
02EC Modifier Letter Voicing
02ED Modifier Letter Unaspirated
02EE Modifier Letter Double Apostrophe
02EF Modifier Letter Low Down Arrowhead
02F0 Modifier Letter Low Up Arrowhead
02F1 Modifier Letter Low Left Arrowhead
02F2 Modifier Letter Low Right Arrowhead
02F3 Modifier Letter Low Ring
02F4 Modifier Letter Middle Grave Accent
02F5 Modifier Letter Middle Double Grave Accent
02F6 Modifier Letter Middle Double Acute Accent
02F7 Modifier Letter Low Tilde
02F8 Modifier Letter Raised Colon
02F9 Modifier Letter Begin High Tone
02FA Modifier Letter End High Tone
02FB Modifier Letter Begin Low Tone
02FC Modifier Letter End Low Tone
02FD Modifier Letter Shelf
02FE Modifier Letter Open Shelf
02FF Modifier Letter Low Left Arrow
`,
	"Greek and Coptic": `
0370 Greek Capital Letter Heta
0371 Greek Small Letter Heta
0372 Greek Capital Letter Archaic Sampi
0373 Greek Small Letter Archaic Sampi
0374 Greek Numeral Sign
0375 Greek Lower Numeral Sign
0376 Greek Capital Letter Pamphylian Digamma
0377 Greek Small Letter Pamphylian Digamma
037A Greek Ypogegrammeni
037B Greek Small Reversed Lunate Sigma Symbol
037C Greek Small Dotted Lunate Sigma Symbol
037D Greek Small Reversed Dotted Lunate Sigma Symbol
037E Greek Question Mark
037F Greek Capital Letter Yot
0384 Greek Tonos
0385 Greek Dialytika Tonos
0386 Greek Capital Letter Alpha with Tonos
0387 Greek Ano Teleia
0388 Greek Capital Letter Epsilon with Tonos
0389 Greek Capital Letter Eta with Tonos
038A Greek Capital Letter Iota with Tonos
038C Greek Capital Letter Omicron with Tonos
038E Greek Capital Letter Upsilon with Tonos
038F Greek Capital Letter Omega with Tonos
0390 Greek Small Letter Iota with Dialytika and Tonos
0391 Greek Capital Letter Alpha
0392 Greek Capital Letter Beta
0393 Greek Capital Letter Gamma
0394 Greek Capital Letter Delta
0395 Greek Capital Letter Epsilon
0396 Greek Capital Letter Zeta
0397 Greek Capital Letter Eta
0398 Greek Capital Letter Theta
0399 Greek Capital Letter Iota
039A Greek Capital Letter Kappa
039B Greek Capital Letter Lamda
039C Greek Capital Letter Mu
039D Greek Capital Letter Nu
039E Greek Capital Letter Xi
039F Greek Capital Letter Omicron
03A0 Greek Capital Letter Pi
03A1 Greek Capital Letter Rho
03A3 Greek Capital Letter Sigma
03A4 Greek Capital Letter Tau
03A5 Greek Capital Letter Upsilon
03A6 Greek Capital Letter Phi
03A7 Greek Capital Letter Chi
03A8 Greek Capital Letter Psi
03A9 Greek Capital Letter Omega
03AA Greek Capital Letter Iota with Dialytika
03AB Greek Capital Letter Upsilon with Dialytika
03AC Greek Small Letter Alpha with Tonos
03AD Greek Small Letter Epsilon with Tonos
03AE Greek Small Letter Eta with Tonos
03AF Greek Small Letter Iota with Tonos
03B0 Greek Small Letter Upsilon with Dialytika and Tonos
03B1 Greek Small Letter Alpha
03B2 Greek Small Letter Beta
03B3 Greek Small Letter Gamma
03B4 Greek Small Letter Delta
03B5 Greek Small Letter Epsilon
03B6 Greek Small Letter Zeta
03B7 Greek Small Letter Eta
03B8 Greek Small Letter Theta
03B9 Greek Small Letter Iota
03BA Greek Small Letter Kappa
03BB Greek Small Letter Lamda
03BC Greek Small Letter Mu
03BD Greek Small Letter Nu
03BE Greek Small Letter Xi
03BF Greek Small Letter Omicron
03C0 Greek Small Letter Pi
03C1 Greek Small Letter Rho
03C2 Greek Small Letter Final Sigma
03C3 Greek Small Letter Sigma
03C4 Greek Small Letter Tau
03C5 Greek Small Letter Upsilon
03C6 Greek Small Letter Phi
03C7 Greek Small Letter Chi
03C8 Greek Small Letter Psi
03C9 Greek Small Letter Omega
03CA Greek Small Letter Iota with Dialytika
03CB Greek Small Letter Upsilon with Dialytika
03CC Greek Small Letter Omicron with Tonos
03CD Greek Small Letter Upsilon with Tonos
03CE Greek Small Letter Omega with Tonos
03CF Greek Capital Kai Symbol
03D0 Greek Beta Symbol
03D1 Greek Theta Symbol
03D2 Greek Upsilon with Hook Symbol
03D3 Greek Upsilon with Acute and Hook Symbol
03D4 Greek Upsilon with Diaeresis and Hook Symbol
03D5 Greek Phi Symbol
03D6 Greek Pi Symbol
03D7 Greek Kai Symbol
03D8 Greek Letter Archaic Koppa
03D9 Greek Small Letter Archaic Koppa
03DA Greek Letter Stigma
03DB Greek Small Letter Stigma
03DC Greek Letter Digamma
03DD Greek Small Letter Digamma
03DE Greek Letter Koppa
03DF Greek Small Letter Koppa
03E0 Greek Letter Sampi
03E1 Greek Small Letter Sampi
03E2 Coptic Capital Letter Shei
03E3 Coptic Small Letter Shei
03E4 Coptic Capital Letter Fei
03E5 Coptic Small Letter Fei
03E6 Coptic Capital Letter Khei
03E7 Coptic Small Letter Khei
03E8 Coptic Capital Letter Hori
03E9 Coptic Small Letter Hori
03EA Coptic Capital Letter Gangia
03EB Coptic Small Letter Gangia
03EC Coptic Capital Letter Shima
03ED Coptic Small Letter Shima
03EE Coptic Capital Letter Dei
03EF Coptic Small Letter Dei
03F0 Greek Kappa Symbol
03F1 Greek Rho Symbol
03F2 Greek Lunate Sigma Symbol
03F3 Greek Letter Yot
03F4 Greek Capital Theta Symbol
03F5 Greek Lunate Epsilon Symbol
03F6 Greek Reversed Lunate Epsilon Symbol
03F7 Greek Capital Letter Sho
03F8 Greek Small Letter Sho
03F9 Greek Capital Lunate Sigma Symbol
03FA Greek Capital Letter San
03FB Greek Small Letter San
03FC Greek Rho with Stroke Symbol
03FD Greek Capital Reversed Lunate Sigma Symbol
03FE Greek Capital Dotted Lunate Sigma Symbol
03FF Greek Capital Reversed Dotted Lunate Sigma Symbol
`,
	Cyrillic: `
0400 Cyrillic Capital Letter Ie with Grave
0401 Cyrillic Capital Letter Io
0402 Cyrillic Capital Letter Dje
0403 Cyrillic Capital Letter Gje
0404 Cyrillic Capital Letter Ukrainian Ie
0405 Cyrillic Capital Letter Dze
0406 Cyrillic Capital Letter Byelorussian-Ukrainian I
0407 Cyrillic Capital Letter Yi
0408 Cyrillic Capital Letter Je
0409 Cyrillic Capital Letter Lje
040A Cyrillic Capital Letter Nje
040B Cyrillic Capital Letter Tshe
040C Cyrillic Capital Letter Kje
040D Cyrillic Capital Letter I with Grave
040E Cyrillic Capital Letter Short U
040F Cyrillic Capital Letter Dzhe
0410 Cyrillic Capital Letter A
0411 Cyrillic Capital Letter Be
0412 Cyrillic Capital Letter Ve
0413 Cyrillic Capital Letter Ghe
0414 Cyrillic Capital Letter De
0415 Cyrillic Capital Letter Ie
0416 Cyrillic Capital Letter Zhe
0417 Cyrillic Capital Letter Ze
0418 Cyrillic Capital Letter I
0419 Cyrillic Capital Letter Short I
041A Cyrillic Capital Letter Ka
041B Cyrillic Capital Letter El
041C Cyrillic Capital Letter Em
041D Cyrillic Capital Letter En
041E Cyrillic Capital Letter O
041F Cyrillic Capital Letter Pe
0420 Cyrillic Capital Letter Er
0421 Cyrillic Capital Letter Es
0422 Cyrillic Capital Letter Te
0423 Cyrillic Capital Letter U
0424 Cyrillic Capital Letter Ef
0425 Cyrillic Capital Letter Ha
0426 Cyrillic Capital Letter Tse
0427 Cyrillic Capital Letter Che
0428 Cyrillic Capital Letter Sha
0429 Cyrillic Capital Letter Shcha
042A Cyrillic Capital Letter Hard Sign
042B Cyrillic Capital Letter Yeru
042C Cyrillic Capital Letter Soft Sign
042D Cyrillic Capital Letter E
042E Cyrillic Capital Letter Yu
042F Cyrillic Capital Letter Ya
0430 Cyrillic Small Letter A
0431 Cyrillic Small Letter Be
0432 Cyrillic Small Letter Ve
0433 Cyrillic Small Letter Ghe
0434 Cyrillic Small Letter De
0435 Cyrillic Small Letter Ie
0436 Cyrillic Small Letter Zhe
0437 Cyrillic Small Letter Ze
0438 Cyrillic Small Letter I
0439 Cyrillic Small Letter Short I
043A Cyrillic Small Letter Ka
043B Cyrillic Small Letter El
043C Cyrillic Small Letter Em
043D Cyrillic Small Letter En
043E Cyrillic Small Letter O
043F Cyrillic Small Letter Pe
0440 Cyrillic Small Letter Er
0441 Cyrillic Small Letter Es
0442 Cyrillic Small Letter Te
0443 Cyrillic Small Letter U
0444 Cyrillic Small Letter Ef
0445 Cyrillic Small Letter Ha
0446 Cyrillic Small Letter Tse
0447 Cyrillic Small Letter Che
0448 Cyrillic Small Letter Sha
0449 Cyrillic Small Letter Shcha
044A Cyrillic Small Letter Hard Sign
044B Cyrillic Small Letter Yeru
044C Cyrillic Small Letter Soft Sign
044D Cyrillic Small Letter E
044E Cyrillic Small Letter Yu
044F Cyrillic Small Letter Ya
0450 Cyrillic Small Letter Ie with Grave
0451 Cyrillic Small Letter Io
0452 Cyrillic Small Letter Dje
0453 Cyrillic Small Letter Gje
0454 Cyrillic Small Letter Ukrainian Ie
0455 Cyrillic Small Letter Dze
0456 Cyrillic Small Letter Byelorussian-Ukrainian I
0457 Cyrillic Small Letter Yi
0458 Cyrillic Small Letter Je
0459 Cyrillic Small Letter Lje
045A Cyrillic Small Letter Nje
045B Cyrillic Small Letter Tshe
045C Cyrillic Small Letter Kje
045D Cyrillic Small Letter I with Grave
045E Cyrillic Small Letter Short U
045F Cyrillic Small Letter Dzhe
0460 Cyrillic Capital Letter Omega
0461 Cyrillic Small Letter Omega
0462 Cyrillic Capital Letter Yat
0463 Cyrillic Small Letter Yat
0464 Cyrillic Capital Letter Iotified E
0465 Cyrillic Small Letter Iotified E
0466 Cyrillic Capital Letter Little Yus
0467 Cyrillic Small Letter Little Yus
0468 Cyrillic Capital Letter Iotified Little Yus
0469 Cyrillic Small Letter Iotified Little Yus
046A Cyrillic Capital Letter Big Yus
046B Cyrillic Small Letter Big Yus
046C Cyrillic Capital Letter Iotified Big Yus
046D Cyrillic Small Letter Iotified Big Yus
046E Cyrillic Capital Letter Ksi
046F Cyrillic Small Letter Ksi
0470 Cyrillic Capital Letter Psi
0471 Cyrillic Small Letter Psi
0472 Cyrillic Capital Letter Fita
0473 Cyrillic Small Letter Fita
0474 Cyrillic Capital Letter Izhitsa
0475 Cyrillic Small Letter Izhitsa
0476 Cyrillic Capital Letter Izhitsa with Double Grave Accent
0477 Cyrillic Small Letter Izhitsa with Double Grave Accent
0478 Cyrillic Capital Letter Uk
0479 Cyrillic Small Letter Uk
047A Cyrillic Capital Letter Round Omega
047B Cyrillic Small Letter Round Omega
047C Cyrillic Capital Letter Omega with Titlo
047D Cyrillic Small Letter Omega with Titlo
047E Cyrillic Capital Letter Ot
047F Cyrillic Small Letter Ot
0480 Cyrillic Capital Letter Koppa
0481 Cyrillic Small Letter Koppa
0482 Cyrillic Thousands Sign
048A Cyrillic Capital Letter Short I with Tail
048B Cyrillic Small Letter Short I with Tail
048C Cyrillic Capital Letter Semisoft Sign
048D Cyrillic Small Letter Semisoft Sign
048E Cyrillic Capital Letter Er with Tick
048F Cyrillic Small Letter Er with Tick
0490 Cyrillic Capital Letter Ghe with Upturn
0491 Cyrillic Small Letter Ghe with Upturn
0492 Cyrillic Capital Letter Ghe with Stroke
0493 Cyrillic Small Letter Ghe with Stroke
0494 Cyrillic Capital Letter Ghe with Middle Hook
0495 Cyrillic Small Letter Ghe with Middle Hook
0496 Cyrillic Capital Letter Zhe with Descender
0497 Cyrillic Small Letter Zhe with Descender
0498 Cyrillic Capital Letter Ze with Descender
0499 Cyrillic Small Letter Ze with Descender
049A Cyrillic Capital Letter Ka with Descender
049B Cyrillic Small Letter Ka with Descender
049C Cyrillic Capital Letter Ka with Vertical Stroke
049D Cyrillic Small Letter Ka with Vertical Stroke
049E Cyrillic Capital Letter Ka with Stroke
049F Cyrillic Small Letter Ka with Stroke
04A0 Cyrillic Capital Letter Bashkir Ka
04A1 Cyrillic Small Letter Bashkir Ka
04A2 Cyrillic Capital Letter En with Descender
04A3 Cyrillic Small Letter En with Descender
04A4 Cyrillic Capital Ligature En Ghe
04A5 Cyrillic Small Ligature En Ghe
04A6 Cyrillic Capital Letter Pe with Middle Hook
04A7 Cyrillic Small Letter Pe with Middle Hook
04A8 Cyrillic Capital Letter Abkhasian Ha
04A9 Cyrillic Small Letter Abkhasian Ha
04AA Cyrillic Capital Letter Es with Descender
04AB Cyrillic Small Letter Es with Descender
04AC Cyrillic Capital Letter Te with Descender
04AD Cyrillic Small Letter Te with Descender
04AE Cyrillic Capital Letter Straight U
04AF Cyrillic Small Letter Straight U
04B0 Cyrillic Capital Letter Straight U with Stroke
04B1 Cyrillic Small Letter Straight U with Stroke
04B2 Cyrillic Capital Letter Ha with Descender
04B3 Cyrillic Small Letter Ha with Descender
04B4 Cyrillic Capital Ligature Te Tse
04B5 Cyrillic Small Ligature Te Tse
04B6 Cyrillic Capital Letter Che with Descender
04B7 Cyrillic Small Letter Che with Descender
04B8 Cyrillic Capital Letter Che with Vertical Stroke
04B9 Cyrillic Small Letter Che with Vertical Stroke
04BA Cyrillic Capital Letter Shha
04BB Cyrillic Small Letter Shha
04BC Cyrillic Capital Letter Abkhasian Che
04BD Cyrillic Small Letter Abkhasian Che
04BE Cyrillic Capital Letter Abkhasian Che with Descender
04BF Cyrillic Small Letter Abkhasian Che with Descender
04C0 Cyrillic Letter Palochka
04C1 Cyrillic Capital Letter Zhe with Breve
04C2 Cyrillic Small Letter Zhe with Breve
04C3 Cyrillic Capital Letter Ka with Hook
04C4 Cyrillic Small Letter Ka with Hook
04C5 Cyrillic Capital Letter El with Tail
04C6 Cyrillic Small Letter El with Tail
04C7 Cyrillic Capital Letter En with Hook
04C8 Cyrillic Small Letter En with Hook
04C9 Cyrillic Capital Letter En with Tail
04CA Cyrillic Small Letter En with Tail
04CB Cyrillic Capital Letter Khakassian Che
04CC Cyrillic Small Letter Khakassian Che
04CD Cyrillic Capital Letter Em with Tail
04CE Cyrillic Small Letter Em with Tail
04CF Cyrillic Small Letter Palochka
04D0 Cyrillic Capital Letter A with Breve
04D1 Cyrillic Small Letter A with Breve
04D2 Cyrillic Capital Letter A with Diaeresis
04D3 Cyrillic Small Letter A with Diaeresis
04D4 Cyrillic Capital Ligature A Ie
04D5 Cyrillic Small Ligature A Ie
04D6 Cyrillic Capital Letter Ie with Breve
04D7 Cyrillic Small Letter Ie with Breve
04D8 Cyrillic Capital Letter Schwa
04D9 Cyrillic Small Letter Schwa
04DA Cyrillic Capital Letter Schwa with Diaeresis
04DB Cyrillic Small Letter Schwa with Diaeresis
04DC Cyrillic Capital Letter Zhe with Diaeresis
04DD Cyrillic Small Letter Zhe with Diaeresis
04DE Cyrillic Capital Letter Ze with Diaeresis
04DF Cyrillic Small Letter Ze with Diaeresis
04E0 Cyrillic Capital Letter Abkhasian Dze
04E1 Cyrillic Small Letter Abkhasian Dze
04E2 Cyrillic Capital Letter I with Macron
04E3 Cyrillic Small Letter I with Macron
04E4 Cyrillic Capital Letter I with Diaeresis
04E5 Cyrillic Small Letter I with Diaeresis
04E6 Cyrillic Capital Letter O with Diaeresis
04E7 Cyrillic Small Letter O with Diaeresis
04E8 Cyrillic Capital Letter Barred O
04E9 Cyrillic Small Letter Barred O
04EA Cyrillic Capital Letter Barred O with Diaeresis
04EB Cyrillic Small Letter Barred O with Diaeresis
04EC Cyrillic Capital Letter E with Diaeresis
04ED Cyrillic Small Letter E with Diaeresis
04EE Cyrillic Capital Letter U with Macron
04EF Cyrillic Small Letter U with Macron
04F0 Cyrillic Capital Letter U with Diaeresis
04F1 Cyrillic Small Letter U with Diaeresis
04F2 Cyrillic Capital Letter U with Double Acute
04F3 Cyrillic Small Letter U with Double Acute
04F4 Cyrillic Capital Letter Che with Diaeresis
04F5 Cyrillic Small Letter Che with Diaeresis
04F6 Cyrillic Capital Letter Ghe with Descender
04F7 Cyrillic Small Letter Ghe with Descender
04F8 Cyrillic Capital Letter Yeru with Diaeresis
04F9 Cyrillic Small Letter Yeru with Diaeresis
04FA Cyrillic Capital Letter Ghe with Stroke and Hook
04FB Cyrillic Small Letter Ghe with Stroke and Hook
04FC Cyrillic Capital Letter Ha with Hook
04FD Cyrillic Small Letter Ha with Hook
04FE Cyrillic Capital Letter Ha with Stroke
04FF Cyrillic Small Letter Ha with Stroke
`,
	"Cyrillic Supplement": `
0500 Cyrillic Capital Letter Komi De
0501 Cyrillic Small Letter Komi De
0502 Cyrillic Capital Letter Komi Dje
0503 Cyrillic Small Letter Komi Dje
0504 Cyrillic Capital Letter Komi Zje
0505 Cyrillic Small Letter Komi Zje
0506 Cyrillic Capital Letter Komi Dzje
0507 Cyrillic Small Letter Komi Dzje
0508 Cyrillic Capital Letter Komi Lje
0509 Cyrillic Small Letter Komi Lje
050A Cyrillic Capital Letter Komi Nje
050B Cyrillic Small Letter Komi Nje
050C Cyrillic Capital Letter Komi Sje
050D Cyrillic Small Letter Komi Sje
050E Cyrillic Capital Letter Komi Tje
050F Cyrillic Small Letter Komi Tje
0510 Cyrillic Capital Letter Reversed Ze
0511 Cyrillic Small Letter Reversed Ze
0512 Cyrillic Capital Letter El with Hook
0513 Cyrillic Small Letter El with Hook
0514 Cyrillic Capital Letter Lha
0515 Cyrillic Small Letter Lha
0516 Cyrillic Capital Letter Rha
0517 Cyrillic Small Letter Rha
0518 Cyrillic Capital Letter Yae
0519 Cyrillic Small Letter Yae
051A Cyrillic Capital Letter Qa
051B Cyrillic Small Letter Qa
051C Cyrillic Capital Letter We
051D Cyrillic Small Letter We
051E Cyrillic Capital Letter Aleut Ka
051F Cyrillic Small Letter Aleut Ka
0520 Cyrillic Capital Letter El with Middle Hook
0521 Cyrillic Small Letter El with Middle Hook
0522 Cyrillic Capital Letter En with Middle Hook
0523 Cyrillic Small Letter En with Middle Hook
0524 Cyrillic Capital Letter Pe with Descender
0525 Cyrillic Small Letter Pe with Descender
0526 Cyrillic Capital Letter Shha with Descender
0527 Cyrillic Small Letter Shha with Descender
0528 Cyrillic Capital Letter En with Left Hook
0529 Cyrillic Small Letter En with Left Hook
052A Cyrillic Capital Letter Dzzhe
052B Cyrillic Small Letter Dzzhe
052C Cyrillic Capital Letter Dche
052D Cyrillic Small Letter Dche
052E Cyrillic Capital Letter El with Descender
052F Cyrillic Small Letter El with Descender
`,
	Hebrew: `
05BE Hebrew Punctuation Maqaf
05C0 Hebrew Punctuation Paseq
05C3 Hebrew Punctuation Sof Pasuq
05C6 Hebrew Punctuation Nun Hafukha
05D0 Hebrew Letter Alef
05D1 Hebrew Letter Bet
05D2 Hebrew Letter Gimel
05D3 Hebrew Letter Dalet
05D4 Hebrew Letter He
05D5 Hebrew Letter Vav
05D6 Hebrew Letter Zayin
05D7 Hebrew Letter Het
05D8 Hebrew Letter Tet
05D9 Hebrew Letter Yod
05DA Hebrew Letter Final Kaf
05DB Hebrew Letter Kaf
05DC Hebrew Letter Lamed
05DD Hebrew Letter Final Mem
05DE Hebrew Letter Mem
05DF Hebrew Letter Final Nun
05E0 Hebrew Letter Nun
05E1 Hebrew Letter Samekh
05E2 Hebrew Letter Ayin
05E3 Hebrew Letter Final Pe
05E4 Hebrew Letter Pe
05E5 Hebrew Letter Final Tsadi
05E6 Hebrew Letter Tsadi
05E7 Hebrew Letter Qof
05E8 Hebrew Letter Resh
05E9 Hebrew Letter Shin
05EA Hebrew Letter Tav
05F0 Hebrew Ligature Yiddish Double Vav
05F1 Hebrew Ligature Yiddish Vav Yod
05F2 Hebrew Ligature Yiddish Double Yod
05F3 Hebrew Punctuation Geresh
05F4 Hebrew Punctuation Gershayim
`,
	Devanagari: `
0904 Devanagari Letter Short A
0905 Devanagari Letter A
0906 Devanagari Letter Aa
0907 Devanagari Letter I
0908 Devanagari Letter Ii
0909 Devanagari Letter U
090A Devanagari Letter Uu
090B Devanagari Letter Vocalic R
090C Devanagari Letter Vocalic L
090D Devanagari Letter Candra E
090E Devanagari Letter Short E
090F Devanagari Letter E
0910 Devanagari Letter Ai
0911 Devanagari Letter Candra O
0912 Devanagari Letter Short O
0913 Devanagari Letter O
0914 Devanagari Letter Au
0915 Devanagari Letter Ka
0916 Devanagari Letter Kha
0917 Devanagari Letter Ga
0918 Devanagari Letter Gha
0919 Devanagari Letter Nga
091A Devanagari Letter Ca
091B Devanagari Letter Cha
091C Devanagari Letter Ja
091D Devanagari Letter Jha
091E Devanagari Letter Nya
091F Devanagari Letter Tta
0920 Devanagari Letter Ttha
0921 Devanagari Letter Dda
0922 Devanagari Letter Ddha
0923 Devanagari Letter Nna
0924 Devanagari Letter Ta
0925 Devanagari Letter Tha
0926 Devanagari Letter Da
0927 Devanagari Letter Dha
0928 Devanagari Letter Na
0929 Devanagari Letter Nnna
092A Devanagari Letter Pa
092B Devanagari Letter Pha
092C Devanagari Letter Ba
092D Devanagari Letter Bha
092E Devanagari Letter Ma
092F Devanagari Letter Ya
0930 Devanagari Letter Ra
0931 Devanagari Letter Rra
0932 Devanagari Letter La
0933 Devanagari Letter Lla
0934 Devanagari Letter Llla
0935 Devanagari Letter Va
0936 Devanagari Letter Sha
0937 Devanagari Letter Ssa
0938 Devanagari Letter Sa
0939 Devanagari Letter Ha
093D Devanagari Sign Avagraha
0950 Devanagari Om
0958 Devanagari Letter Qa
0959 Devanagari Letter Khha
095A Devanagari Letter Ghha
095B Devanagari Letter Za
095C Devanagari Letter Dddha
095D Devanagari Letter Rha
095E Devanagari Letter Fa
095F Devanagari Letter Yya
0960 Devanagari Letter Vocalic Rr
0961 Devanagari Letter Vocalic Ll
0964 Devanagari Danda
0965 Devanagari Double Danda
0966 Devanagari Digit Zero
0967 Devanagari Digit One
0968 Devanagari Digit Two
0969 Devanagari Digit Three
096A Devanagari Digit Four
096B Devanagari Digit Five
096C Devanagari Digit Six
096D Devanagari Digit Seven
096E Devanagari Digit Eight
096F Devanagari Digit Nine
0970 Devanagari Abbreviation Sign
0971 Devanagari Sign High Spacing Dot
0972 Devanagari Letter Candra A
0973 Devanagari Letter Oe
0974 Devanagari Letter Ooe
0975 Devanagari Letter Aw
0976 Devanagari Letter Ue
0977 Devanagari Letter Uue
0978 Devanagari Letter Marwari Dda
0979 Devanagari Letter Zha
097A Devanagari Letter Heavy Ya
097B Devanagari Letter Gga
097C Devanagari Letter Jja
097D Devanagari Letter Glottal Stop
097E Devanagari Letter Ddda
097F Devanagari Letter Bba
`,
	"Cyrillic Extended-C": `
1C80 Cyrillic Small Letter Rounded Ve
1C81 Cyrillic Small Letter Long-Legged De
1C82 Cyrillic Small Letter Narrow O
1C83 Cyrillic Small Letter Wide Es
1C84 Cyrillic Small Letter Tall Te
1C85 Cyrillic Small Letter Three-Legged Te
1C86 Cyrillic Small Letter Tall Hard Sign
1C87 Cyrillic Small Letter Tall Yat
1C88 Cyrillic Small Letter Unblended Uk
`,
	"Phonetic Extensions": `
1D00 Latin Letter Small Capital A
1D01 Latin Letter Small Capital AE
1D02 Latin Small Letter Turned AE
1D03 Latin Letter Small Capital Barred B
1D04 Latin Letter Small Capital C
1D05 Latin Letter Small Capital D
1D06 Latin Letter Small Capital Eth
1D07 Latin Letter Small Capital E
1D08 Latin Small Letter Turned Open E
1D09 Latin Small Letter Turned I
1D0A Latin Letter Small Capital J
1D0B Latin Letter Small Capital K
1D0C Latin Letter Small Capital L with Stroke
1D0D Latin Letter Small Capital M
1D0E Latin Letter Small Capital Reversed N
1D0F Latin Letter Small Capital O
1D10 Latin Letter Small Capital Open O
1D11 Latin Small Letter Sideways O
1D12 Latin Small Letter Sideways Open O
1D13 Latin Small Letter Sideways O with Stroke
1D14 Latin Small Letter Turned OE
1D15 Latin Letter Small Capital OU
1D16 Latin Small Letter Top Half O
1D17 Latin Small Letter Bottom Half O
1D18 Latin Letter Small Capital P
1D19 Latin Letter Small Capital Reversed R
1D1A Latin Letter Small Capital Turned R
1D1B Latin Letter Small Capital T
1D1C Latin Letter Small Capital U
1D1D Latin Small Letter Sideways U
1D1E Latin Small Letter Sideways Diaeresized U
1D1F Latin Small Letter Sideways Turned M
1D20 Latin Letter Small Capital V
1D21 Latin Letter Small Capital W
1D22 Latin Letter Small Capital Z
1D23 Latin Letter Small Capital Ezh
1D24 Latin Letter Voiced Laryngeal Spirant
1D25 Latin Letter Ain
1D26 Greek Letter Small Capital Gamma
1D27 Greek Letter Small Capital Lamda
1D28 Greek Letter Small Capital Pi
1D29 Greek Letter Small Capital Rho
1D2A Greek Letter Small Capital Psi
1D2B Cyrillic Letter Small Capital El
1D2C Modifier Letter Capital A
1D2D Modifier Letter Capital AE
1D2E Modifier Letter Capital B
1D2F Modifier Letter Capital Barred B
1D30 Modifier Letter Capital D
1D31 Modifier Letter Capital E
1D32 Modifier Letter Capital Reversed E
1D33 Modifier Letter Capital G
1D34 Modifier Letter Capital H
1D35 Modifier Letter Capital I
1D36 Modifier Letter Capital J
1D37 Modifier Letter Capital K
1D38 Modifier Letter Capital L
1D39 Modifier Letter Capital M
1D3A Modifier Letter Capital N
1D3B Modifier Letter Capital Reversed N
1D3C Modifier Letter Capital O
1D3D Modifier Letter Capital OU
1D3E Modifier Letter Capital P
1D3F Modifier Letter Capital R
1D40 Modifier Letter Capital T
1D41 Modifier Letter Capital U
1D42 Modifier Letter Capital W
1D43 Modifier Letter Small A
1D44 Modifier Letter Small Turned A
1D45 Modifier Letter Small Alpha
1D46 Modifier Letter Small Turned AE
1D47 Modifier Letter Small B
1D48 Modifier Letter Small D
1D49 Modifier Letter Small E
1D4A Modifier Letter Small Schwa
1D4B Modifier Letter Small Open E
1D4C Modifier Letter Small Turned Open E
1D4D Modifier Letter Small G
1D4E Modifier Letter Small Turned I
1D4F Modifier Letter Small K
1D50 Modifier Letter Small M
1D51 Modifier Letter Small Eng
1D52 Modifier Letter Small O
1D53 Modifier Letter Small Open O
1D54 Modifier Letter Small Top Half O
1D55 Modifier Letter Small Bottom Half O
1D56 Modifier Letter Small P
1D57 Modifier Letter Small T
1D58 Modifier Letter Small U
1D59 Modifier Letter Small Sideways U
1D5A Modifier Letter Small Turned M
1D5B Modifier Letter Small V
1D5C Modifier Letter Small Ain
1D5D Modifier Letter Small Beta
1D5E Modifier Letter Small Greek Gamma
1D5F Modifier Letter Small Delta
1D60 Modifier Letter Small Greek Phi
1D61 Modifier Letter Small Chi
1D62 Latin Subscript Small Letter I
1D63 Latin Subscript Small Letter R
1D64 Latin Subscript Small Letter U
1D65 Latin Subscript Small Letter V
1D66 Greek Subscript Small Letter Beta
1D67 Greek Subscript Small Letter Gamma
1D68 Greek Subscript Small Letter Rho
1D69 Greek Subscript Small Letter Phi
1D6A Greek Subscript Small Letter Chi
1D6B Latin Small Letter Ue
1D6C Latin Small Letter B with Middle Tilde
1D6D Latin Small Letter D with Middle Tilde
1D6E Latin Small Letter F with Middle Tilde
1D6F Latin Small Letter M with Middle Tilde
1D70 Latin Small Letter N with Middle Tilde
1D71 Latin Small Letter P with Middle Tilde
1D72 Latin Small Letter R with Middle Tilde
1D73 Latin Small Letter R with Fishhook and Middle Tilde
1D74 Latin Small Letter S with Middle Tilde
1D75 Latin Small Letter T with Middle Tilde
1D76 Latin Small Letter Z with Middle Tilde
1D77 Latin Small Letter Turned G
1D78 Modifier Letter Cyrillic En
1D79 Latin Small Letter Insular G
1D7A Latin Small Letter Th with Strikethrough
1D7B Latin Small Capital Letter I with Stroke
1D7C Latin Small Letter Iota with Stroke
1D7D Latin Small Letter P with Stroke
1D7E Latin Small Capital Letter U with Stroke
1D7F Latin Small Letter Upsilon with Stroke
`,
	"Phonetic Extensions Supplement": `
1D80 Latin Small Letter B with Palatal Hook
1D81 Latin Small Letter D with Palatal Hook
1D82 Latin Small Letter F with Palatal Hook
1D83 Latin Small Letter G with Palatal Hook
1D84 Latin Small Letter K with Palatal Hook
1D85 Latin Small Letter L with Palatal Hook
1D86 Latin Small Letter M with Palatal Hook
1D87 Latin Small Letter N with Palatal Hook
1D88 Latin Small Letter P with Palatal Hook
1D89 Latin Small Letter R with Palatal Hook
1D8A Latin Small Letter S with Palatal Hook
1D8B Latin Small Letter Esh with Palatal Hook
1D8C Latin Small Letter V with Palatal Hook
1D8D Latin Small Letter X with Palatal Hook
1D8E Latin Small Letter Z with Palatal Hook
1D8F Latin Small Letter A with Retroflex Hook
1D90 Latin Small Letter Alpha with Retroflex Hook
1D91 Latin Small Letter D with Hook and Tail
1D92 Latin Small Letter E with Retroflex Hook
1D93 Latin Small Letter Open E with Retroflex Hook
1D94 Latin Small Letter Reversed Open E with Retroflex Hook
1D95 Latin Small Letter Schwa with Retroflex Hook
1D96 Latin Small Letter I with Retroflex Hook
1D97 Latin Small Letter Open O with Retroflex Hook
1D98 Latin Small Letter Esh with Retroflex Hook
1D99 Latin Small Letter U with Retroflex Hook
1D9A Latin Small Letter Ezh with Retroflex Hook
1D9B Modifier Letter Small Turned Alpha
1D9C Modifier Letter Small C
1D9D Modifier Letter Small C with Curl
1D9E Modifier Letter Small Eth
1D9F Modifier Letter Small Reversed Open E
1DA0 Modifier Letter Small F
1DA1 Modifier Letter Small Dotless J with Stroke
1DA2 Modifier Letter Small Script G
1DA3 Modifier Letter Small Turned H
1DA4 Modifier Letter Small I with Stroke
1DA5 Modifier Letter Small Iota
1DA6 Modifier Letter Small Capital I
1DA7 Modifier Letter Small Capital I with Stroke
1DA8 Modifier Letter Small J with Crossed-Tail
1DA9 Modifier Letter Small L with Retroflex Hook
1DAA Modifier Letter Small L with Palatal Hook
1DAB Modifier Letter Small Capital L
1DAC Modifier Letter Small M with Hook
1DAD Modifier Letter Small Turned M with Long Leg
1DAE Modifier Letter Small N with Left Hook
1DAF Modifier Letter Small N with Retroflex Hook
1DB0 Modifier Letter Small Capital N
1DB1 Modifier Letter Small Barred O
1DB2 Modifier Letter Small Phi
1DB3 Modifier Letter Small S with Hook
1DB4 Modifier Letter Small Esh
1DB5 Modifier Letter Small T with Palatal Hook
1DB6 Modifier Letter Small U Bar
1DB7 Modifier Letter Small Upsilon
1DB8 Modifier Letter Small Capital U
1DB9 Modifier Letter Small V with Hook
1DBA Modifier Letter Small Turned V
1DBB Modifier Letter Small Z
1DBC Modifier Letter Small Z with Retroflex Hook
1DBD Modifier Letter Small Z with Curl
1DBE Modifier Letter Small Ezh
1DBF Modifier Letter Small Theta
`,
	"Latin Extended Additional": `
1E00 Latin Capital Letter A with Ring Below
1E01 Latin Small Letter A with Ring Below
1E02 Latin Capital Letter B with Dot Above
1E03 Latin Small Letter B with Dot Above
1E04 Latin Capital Letter B with Dot Below
1E05 Latin Small Letter B with Dot Below
1E06 Latin Capital Letter B with Line Below
1E07 Latin Small Letter B with Line Below
1E08 Latin Capital Letter C with Cedilla and Acute
1E09 Latin Small Letter C with Cedilla and Acute
1E0A Latin Capital Letter D with Dot Above
1E0B Latin Small Letter D with Dot Above
1E0C Latin Capital Letter D with Dot Below
1E0D Latin Small Letter D with Dot Below
1E0E Latin Capital Letter D with Line Below
1E0F Latin Small Letter D with Line Below
1E10 Latin Capital Letter D with Cedilla
1E11 Latin Small Letter D with Cedilla
1E12 Latin Capital Letter D with Circumflex Below
1E13 Latin Small Letter D with Circumflex Below
1E14 Latin Capital Letter E with Macron and Grave
1E15 Latin Small Letter E with Macron and Grave
1E16 Latin Capital Letter E with Macron and Acute
1E17 Latin Small Letter E with Macron and Acute
1E18 Latin Capital Letter E with Circumflex Below
1E19 Latin Small Letter E with Circumflex Below
1E1A Latin Capital Letter E with Tilde Below
1E1B Latin Small Letter E with Tilde Below
1E1C Latin Capital Letter E with Cedilla and Breve
1E1D Latin Small Letter E with Cedilla and Breve
1E1E Latin Capital Letter F with Dot Above
1E1F Latin Small Letter F with Dot Above
1E20 Latin Capital Letter G with Macron
1E21 Latin Small Letter G with Macron
1E22 Latin Capital Letter H with Dot Above
1E23 Latin Small Letter H with Dot Above
1E24 Latin Capital Letter H with Dot Below
1E25 Latin Small Letter H with Dot Below
1E26 Latin Capital Letter H with Diaeresis
1E27 Latin Small Letter H with Diaeresis
1E28 Latin Capital Letter H with Cedilla
1E29 Latin Small Letter H with Cedilla
1E2A Latin Capital Letter H with Breve Below
1E2B Latin Small Letter H with Breve Below
1E2C Latin Capital Letter I with Tilde Below
1E2D Latin Small Letter I with Tilde Below
1E2E Latin Capital Letter I with Diaeresis and Acute
1E2F Latin Small Letter I with Diaeresis and Acute
1E30 Latin Capital Letter K with Acute
1E31 Latin Small Letter K with Acute
1E32 Latin Capital Letter K with Dot Below
1E33 Latin Small Letter K with Dot Below
1E34 Latin Capital Letter K with Line Below
1E35 Latin Small Letter K with Line Below
1E36 Latin Capital Letter L with Dot Below
1E37 Latin Small Letter L with Dot Below
1E38 Latin Capital Letter L with Dot Below and Macron
1E39 Latin Small Letter L with Dot Below and Macron
1E3A Latin Capital Letter L with Line Below
1E3B Latin Small Letter L with Line Below
1E3C Latin Capital Letter L with Circumflex Below
1E3D Latin Small Letter L with Circumflex Below
1E3E Latin Capital Letter M with Acute
1E3F Latin Small Letter M with Acute
1E40 Latin Capital Letter M with Dot Above
1E41 Latin Small Letter M with Dot Above
1E42 Latin Capital Letter M with Dot Below
1E43 Latin Small Letter M with Dot Below
1E44 Latin Capital Letter N with Dot Above
1E45 Latin Small Letter N with Dot Above
1E46 Latin Capital Letter N with Dot Below
1E47 Latin Small Letter N with Dot Below
1E48 Latin Capital Letter N with Line Below
1E49 Latin Small Letter N with Line Below
1E4A Latin Capital Letter N with Circumflex Below
1E4B Latin Small Letter N with Circumflex Below
1E4C Latin Capital Letter O with Tilde and Acute
1E4D Latin Small Letter O with Tilde and Acute
1E4E Latin Capital Letter O with Tilde and Diaeresis
1E4F Latin Small Letter O with Tilde and Diaeresis
1E50 Latin Capital Letter O with Macron and Grave
1E51 Latin Small Letter O with Macron and Grave
1E52 Latin Capital Letter O with Macron and Acute
1E53 Latin Small Letter O with Macron and Acute
1E54 Latin Capital Letter P with Acute
1E55 Latin Small Letter P with Acute
1E56 Latin Capital Letter P with Dot Above
1E57 Latin Small Letter P with Dot Above
1E58 Latin Capital Letter R with Dot Above
1E59 Latin Small Letter R with Dot Above
1E5A Latin Capital Letter R with Dot Below
1E5B Latin Small Letter R with Dot Below
1E5C Latin Capital Letter R with Dot Below and Macron
1E5D Latin Small Letter R with Dot Below and Macron
1E5E Latin Capital Letter R with Line Below
1E5F Latin Small Letter R with Line Below
1E60 Latin Capital Letter S with Dot Above
1E61 Latin Small Letter S with Dot Above
1E62 Latin Capital Letter S with Dot Below
1E63 Latin Small Letter S with Dot Below
1E64 Latin Capital Letter S with Acute and Dot Above
1E65 Latin Small Letter S with Acute and Dot Above
1E66 Latin Capital Letter S with Caron and Dot Above
1E67 Latin Small Letter S with Caron and Dot Above
1E68 Latin Capital Letter S with Dot Below and Dot Above
1E69 Latin Small Letter S with Dot Below and Dot Above
1E6A Latin Capital Letter T with Dot Above
1E6B Latin Small Letter T with Dot Above
1E6C Latin Capital Letter T with Dot Below
1E6D Latin Small Letter T with Dot Below
1E6E Latin Capital Letter T with Line Below
1E6F Latin Small Letter T with Line Below
1E70 Latin Capital Letter T with Circumflex Below
1E71 Latin Small Letter T with Circumflex Below
1E72 Latin Capital Letter U with Diaeresis Below
1E73 Latin Small Letter U with Diaeresis Below
1E74 Latin Capital Letter U with Tilde Below
1E75 Latin Small Letter U with Tilde Below
1E76 Latin Capital Letter U with Circumflex Below
1E77 Latin Small Letter U with Circumflex Below
1E78 Latin Capital Letter U with Tilde and Acute
1E79 Latin Small Letter U with Tilde and Acute
1E7A Latin Capital Letter U with Macron and Diaeresis
1E7B Latin Small Letter U with Macron and Diaeresis
1E7C Latin Capital Letter V with Tilde
1E7D Latin Small Letter V with Tilde
1E7E Latin Capital Letter V with Dot Below
1E7F Latin Small Letter V with Dot Below
1E80 Latin Capital Letter W with Grave
1E81 Latin Small Letter W with Grave
1E82 Latin Capital Letter W with Acute
1E83 Latin Small Letter W with Acute
1E84 Latin Capital Letter W with Diaeresis
1E85 Latin Small Letter W with Diaeresis
1E86 Latin Capital Letter W with Dot Above
1E87 Latin Small Letter W with Dot Above
1E88 Latin Capital Letter W with Dot Below
1E89 Latin Small Letter W with Dot Below
1E8A Latin Capital Letter X with Dot Above
1E8B Latin Small Letter X with Dot Above
1E8C Latin Capital Letter X with Diaeresis
1E8D Latin Small Letter X with Diaeresis
1E8E Latin Capital Letter Y with Dot Above
1E8F Latin Small Letter Y with Dot Above
1E90 Latin Capital Letter Z with Circumflex
1E91 Latin Small Letter Z with Circumflex
1E92 Latin Capital Letter Z with Dot Below
1E93 Latin Small Letter Z with Dot Below
1E94 Latin Capital Letter Z with Line Below
1E95 Latin Small Letter Z with Line Below
1E96 Latin Small Letter H with Line Below
1E97 Latin Small Letter T with Diaeresis
1E98 Latin Small Letter W with Ring Above
1E99 Latin Small Letter Y with Ring Above
1E9A Latin Small Letter A with Right Half Ring
1E9B Latin Small Letter Long S with Dot Above
1E9C Latin Small Letter Long S with Diagonal Stroke
1E9D Latin Small Letter Long S with High Stroke
1E9E Latin Capital Letter Sharp S
1E9F Latin Small Letter Delta
1EA0 Latin Capital Letter A with Dot Below
1EA1 Latin Small Letter A with Dot Below
1EA2 Latin Capital Letter A with Hook Above
1EA3 Latin Small Letter A with Hook Above
1EA4 Latin Capital Letter A with Circumflex and Acute
1EA5 Latin Small Letter A with Circumflex and Acute
1EA6 Latin Capital Letter A with Circumflex and Grave
1EA7 Latin Small Letter A with Circumflex and Grave
1EA8 Latin Capital Letter A with Circumflex and Hook Above
1EA9 Latin Small Letter A with Circumflex and Hook Above
1EAA Latin Capital Letter A with Circumflex and Tilde
1EAB Latin Small Letter A with Circumflex and Tilde
1EAC Latin Capital Letter A with Circumflex and Dot Below
1EAD Latin Small Letter A with Circumflex and Dot Below
1EAE Latin Capital Letter A with Breve and Acute
1EAF Latin Small Letter A with Breve and Acute
1EB0 Latin Capital Letter A with Breve and Grave
1EB1 Latin Small Letter A with Breve and Grave
1EB2 Latin Capital Letter A with Breve and Hook Above
1EB3 Latin Small Letter A with Breve and Hook Above
1EB4 Latin Capital Letter A with Breve and Tilde
1EB5 Latin Small Letter A with Breve and Tilde
1EB6 Latin Capital Letter A with Breve and Dot Below
1EB7 Latin Small Letter A with Breve and Dot Below
1EB8 Latin Capital Letter E with Dot Below
1EB9 Latin Small Letter E with Dot Below
1EBA Latin Capital Letter E with Hook Above
1EBB Latin Small Letter E with Hook Above
1EBC Latin Capital Letter E with Tilde
1EBD Latin Small Letter E with Tilde
1EBE Latin Capital Letter E with Circumflex and Acute
1EBF Latin Small Letter E with Circumflex and Acute
1EC0 Latin Capital Letter E with Circumflex and Grave
1EC1 Latin Small Letter E with Circumflex and Grave
1EC2 Latin Capital Letter E with Circumflex and Hook Above
1EC3 Latin Small Letter E with Circumflex and Hook Above
1EC4 Latin Capital Letter E with Circumflex and Tilde
1EC5 Latin Small Letter E with Circumflex and Tilde
1EC6 Latin Capital Letter E with Circumflex and Dot Below
1EC7 Latin Small Letter E with Circumflex and Dot Below
1EC8 Latin Capital Letter I with Hook Above
1EC9 Latin Small Letter I with Hook Above
1ECA Latin Capital Letter I with Dot Below
1ECB Latin Small Letter I with Dot Below
1ECC Latin Capital Letter O with Dot Below
1ECD Latin Small Letter O with Dot Below
1ECE Latin Capital Letter O with Hook Above
1ECF Latin Small Letter O with Hook Above
1ED0 Latin Capital Letter O with Circumflex and Acute
1ED1 Latin Small Letter O with Circumflex and Acute
1ED2 Latin Capital Letter O with Circumflex and Grave
1ED3 Latin Small Letter O with Circumflex and Grave
1ED4 Latin Capital Letter O with Circumflex and Hook Above
1ED5 Latin Small Letter O with Circumflex and Hook Above
1ED6 Latin Capital Letter O with Circumflex and Tilde
1ED7 Latin Small Letter O with Circumflex and Tilde
1ED8 Latin Capital Letter O with Circumflex and Dot Below
1ED9 Latin Small Letter O with Circumflex and Dot Below
1EDA Latin Capital Letter O with Horn and Acute
1EDB Latin Small Letter O with Horn and Acute
1EDC Latin Capital Letter O with Horn and Grave
1EDD Latin Small Letter O with Horn and Grave
1EDE Latin Capital Letter O with Horn and Hook Above
1EDF Latin Small Letter O with Horn and Hook Above
1EE0 Latin Capital Letter O with Horn and Tilde
1EE1 Latin Small Letter O with Horn and Tilde
1EE2 Latin Capital Letter O with Horn and Dot Below
1EE3 Latin Small Letter O with Horn and Dot Below
1EE4 Latin Capital Letter U with Dot Below
1EE5 Latin Small Letter U with Dot Below
1EE6 Latin Capital Letter U with Hook Above
1EE7 Latin Small Letter U with Hook Above
1EE8 Latin Capital Letter U with Horn and Acute
1EE9 Latin Small Letter U with Horn and Acute
1EEA Latin Capital Letter U with Horn and Grave
1EEB Latin Small Letter U with Horn and Grave
1EEC Latin Capital Letter U with Horn and Hook Above
1EED Latin Small Letter U with Horn and Hook Above
1EEE Latin Capital Letter U with Horn and Tilde
1EEF Latin Small Letter U with Horn and Tilde
1EF0 Latin Capital Letter U with Horn and Dot Below
1EF1 Latin Small Letter U with Horn and Dot Below
1EF2 Latin Capital Letter Y with Grave
1EF3 Latin Small Letter Y with Grave
1EF4 Latin Capital Letter Y with Dot Below
1EF5 Latin Small Letter Y with Dot Below
1EF6 Latin Capital Letter Y with Hook Above
1EF7 Latin Small Letter Y with Hook Above
1EF8 Latin Capital Letter Y with Tilde
1EF9 Latin Small Letter Y with Tilde
1EFA Latin Capital Letter Middle-Welsh Ll
1EFB Latin Small Letter Middle-Welsh Ll
1EFC Latin Capital Letter Middle-Welsh V
1EFD Latin Small Letter Middle-Welsh V
1EFE Latin Capital Letter Y with Loop
1EFF Latin Small Letter Y with Loop
`,
	"Greek Extended": `
1F00 Greek Small Letter Alpha with Psili
1F01 Greek Small Letter Alpha with Dasia
1F02 Greek Small Letter Alpha with Psili and Varia
1F03 Greek Small Letter Alpha with Dasia and Varia
1F04 Greek Small Letter Alpha with Psili and Oxia
1F05 Greek Small Letter Alpha with Dasia and Oxia
1F06 Greek Small Letter Alpha with Psili and Perispomeni
1F07 Greek Small Letter Alpha with Dasia and Perispomeni
1F08 Greek Capital Letter Alpha with Psili
1F09 Greek Capital Letter Alpha with Dasia
1F0A Greek Capital Letter Alpha with Psili and Varia
1F0B Greek Capital Letter Alpha with Dasia and Varia
1F0C Greek Capital Letter Alpha with Psili and Oxia
1F0D Greek Capital Letter Alpha with Dasia and Oxia
1F0E Greek Capital Letter Alpha with Psili and Perispomeni
1F0F Greek Capital Letter Alpha with Dasia and Perispomeni
1F10 Greek Small Letter Epsilon with Psili
1F11 Greek Small Letter Epsilon with Dasia
1F12 Greek Small Letter Epsilon with Psili and Varia
1F13 Greek Small Letter Epsilon with Dasia and Varia
1F14 Greek Small Letter Epsilon with Psili and Oxia
1F15 Greek Small Letter Epsilon with Dasia and Oxia
1F18 Greek Capital Letter Epsilon with Psili
1F19 Greek Capital Letter Epsilon with Dasia
1F1A Greek Capital Letter Epsilon with Psili and Varia
1F1B Greek Capital Letter Epsilon with Dasia and Varia
1F1C Greek Capital Letter Epsilon with Psili and Oxia
1F1D Greek Capital Letter Epsilon with Dasia and Oxia
1F20 Greek Small Letter Eta with Psili
1F21 Greek Small Letter Eta with Dasia
1F22 Greek Small Letter Eta with Psili and Varia
1F23 Greek Small Letter Eta with Dasia and Varia
1F24 Greek Small Letter Eta with Psili and Oxia
1F25 Greek Small Letter Eta with Dasia and Oxia
1F26 Greek Small Letter Eta with Psili and Perispomeni
1F27 Greek Small Letter Eta with Dasia and Perispomeni
1F28 Greek Capital Letter Eta with Psili
1F29 Greek Capital Letter Eta with Dasia
1F2A Greek Capital Letter Eta with Psili and Varia
1F2B Greek Capital Letter Eta with Dasia and Varia
1F2C Greek Capital Letter Eta with Psili and Oxia
1F2D Greek Capital Letter Eta with Dasia and Oxia
1F2E Greek Capital Letter Eta with Psili and Perispomeni
1F2F Greek Capital Letter Eta with Dasia and Perispomeni
1F30 Greek Small Letter Iota with Psili
1F31 Greek Small Letter Iota with Dasia
1F32 Greek Small Letter Iota with Psili and Varia
1F33 Greek Small Letter Iota with Dasia and Varia
1F34 Greek Small Letter Iota with Psili and Oxia
1F35 Greek Small Letter Iota with Dasia and Oxia
1F36 Greek Small Letter Iota with Psili and Perispomeni
1F37 Greek Small Letter Iota with Dasia and Perispomeni
1F38 Greek Capital Letter Iota with Psili
1F39 Greek Capital Letter Iota with Dasia
1F3A Greek Capital Letter Iota with Psili and Varia
1F3B Greek Capital Letter Iota with Dasia and Varia
1F3C Greek Capital Letter Iota with Psili and Oxia
1F3D Greek Capital Letter Iota with Dasia and Oxia
1F3E Greek Capital Letter Iota with Psili and Perispomeni
1F3F Greek Capital Letter Iota with Dasia and Perispomeni
1F40 Greek Small Letter Omicron with Psili
1F41 Greek Small Letter Omicron with Dasia
1F42 Greek Small Letter Omicron with Psili and Varia
1F43 Greek Small Letter Omicron with Dasia and Varia
1F44 Greek Small Letter Omicron with Psili and Oxia
1F45 Greek Small Letter Omicron with Dasia and Oxia
1F48 Greek Capital Letter Omicron with Psili
1F49 Greek Capital Letter Omicron with Dasia
1F4A Greek Capital Letter Omicron with Psili and Varia
1F4B Greek Capital Letter Omicron with Dasia and Varia
1F4C Greek Capital Letter Omicron with Psili and Oxia
1F4D Greek Capital Letter Omicron with Dasia and Oxia
1F50 Greek Small Letter Upsilon with Psili
1F51 Greek Small Letter Upsilon with Dasia
1F52 Greek Small Letter Upsilon with Psili and Varia
1F53 Greek Small Letter Upsilon with Dasia and Varia
1F54 Greek Small Letter Upsilon with Psili and Oxia
1F55 Greek Small Letter Upsilon with Dasia and Oxia
1F56 Greek Small Letter Upsilon with Psili and Perispomeni
1F57 Greek Small Letter Upsilon with Dasia and Perispomeni
1F59 Greek Capital Letter Upsilon with Dasia
1F5B Greek Capital Letter Upsilon with Dasia and Varia
1F5D Greek Capital Letter Upsilon with Dasia and Oxia
1F5F Greek Capital Letter Upsilon with Dasia and Perispomeni
1F60 Greek Small Letter Omega with Psili
1F61 Greek Small Letter Omega with Dasia
1F62 Greek Small Letter Omega with Psili and Varia
1F63 Greek Small Letter Omega with Dasia and Varia
1F64 Greek Small Letter Omega with Psili and Oxia
1F65 Greek Small Letter Omega with Dasia and Oxia
1F66 Greek Small Letter Omega with Psili and Perispomeni
1F67 Greek Small Letter Omega with Dasia and Perispomeni
1F68 Greek Capital Letter Omega with Psili
1F69 Greek Capital Letter Omega with Dasia
1F6A Greek Capital Letter Omega with Psili and Varia
1F6B Greek Capital Letter Omega with Dasia and Varia
1F6C Greek Capital Letter Omega with Psili and Oxia
1F6D Greek Capital Letter Omega with Dasia and Oxia
1F6E Greek Capital Letter Omega with Psili and Perispomeni
1F6F Greek Capital Letter Omega with Dasia and Perispomeni
1F70 Greek Small Letter Alpha with Varia
1F71 Greek Small Letter Alpha with Oxia
1F72 Greek Small Letter Epsilon with Varia
1F73 Greek Small Letter Epsilon with Oxia
1F74 Greek Small Letter Eta with Varia
1F75 Greek Small Letter Eta with Oxia
1F76 Greek Small Letter Iota with Varia
1F77 Greek Small Letter Iota with Oxia
1F78 Greek Small Letter Omicron with Varia
1F79 Greek Small Letter Omicron with Oxia
1F7A Greek Small Letter Upsilon with Varia
1F7B Greek Small Letter Upsilon with Oxia
1F7C Greek Small Letter Omega with Varia
1F7D Greek Small Letter Omega with Oxia
1F80 Greek Small Letter Alpha with Psili and Ypogegrammeni
1F81 Greek Small Letter Alpha with Dasia and Ypogegrammeni
1F82 Greek Small Letter Alpha with Psili and Varia and Ypogegrammeni
1F83 Greek Small Letter Alpha with Dasia and Varia and Ypogegrammeni
1F84 Greek Small Letter Alpha with Psili and Oxia and Ypogegrammeni
1F85 Greek Small Letter Alpha with Dasia and Oxia and Ypogegrammeni
1F86 Greek Small Letter Alpha with Psili and Perispomeni and Ypogegrammeni
1F87 Greek Small Letter Alpha with Dasia and Perispomeni and Ypogegrammeni
1F88 Greek Capital Letter Alpha with Psili and Prosgegrammeni
1F89 Greek Capital Letter Alpha with Dasia and Prosgegrammeni
1F8A Greek Capital Letter Alpha with Psili and Varia and Prosgegrammeni
1F8B Greek Capital Letter Alpha with Dasia and Varia and Prosgegrammeni
1F8C Greek Capital Letter Alpha with Psili and Oxia and Prosgegrammeni
1F8D Greek Capital Letter Alpha with Dasia and Oxia and Prosgegrammeni
1F8E Greek Capital Letter Alpha with Psili and Perispomeni and Prosgegrammeni
1F8F Greek Capital Letter Alpha with Dasia and Perispomeni and Prosgegrammeni
1F90 Greek Small Letter Eta with Psili and Ypogegrammeni
1F91 Greek Small Letter Eta with Dasia and Ypogegrammeni
1F92 Greek Small Letter Eta with Psili and Varia and Ypogegrammeni
1F93 Greek Small Letter Eta with Dasia and Varia and Ypogegrammeni
1F94 Greek Small Letter Eta with Psili and Oxia and Ypogegrammeni
1F95 Greek Small Letter Eta with Dasia and Oxia and Ypogegrammeni
1F96 Greek Small Letter Eta with Psili and Perispomeni and Ypogegrammeni
1F97 Greek Small Letter Eta with Dasia and Perispomeni and Ypogegrammeni
1F98 Greek Capital Letter Eta with Psili and Prosgegrammeni
1F99 Greek Capital Letter Eta with Dasia and Prosgegrammeni
1F9A Greek Capital Letter Eta with Psili and Varia and Prosgegrammeni
1F9B Greek Capital Letter Eta with Dasia and Varia and Prosgegrammeni
1F9C Greek Capital Letter Eta with Psili and Oxia and Prosgegrammeni
1F9D Greek Capital Letter Eta with Dasia and Oxia and Prosgegrammeni
1F9E Greek Capital Letter Eta with Psili and Perispomeni and Prosgegrammeni
1F9F Greek Capital Letter Eta with Dasia and Perispomeni and Prosgegrammeni
1FA0 Greek Small Letter Omega with Psili and Ypogegrammeni
1FA1 Greek Small Letter Omega with Dasia and Ypogegrammeni
1FA2 Greek Small Letter Omega with Psili and Varia and Ypogegrammeni
1FA3 Greek Small Letter Omega with Dasia and Varia and Ypogegrammeni
1FA4 Greek Small Letter Omega with Psili and Oxia and Ypogegrammeni
1FA5 Greek Small Letter Omega with Dasia and Oxia and Ypogegrammeni
1FA6 Greek Small Letter Omega with Psili and Perispomeni and Ypogegrammeni
1FA7 Greek Small Letter Omega with Dasia and Perispomeni and Ypogegrammeni
1FA8 Greek Capital Letter Omega with Psili and Prosgegrammeni
1FA9 Greek Capital Letter Omega with Dasia and Prosgegrammeni
1FAA Greek Capital Letter Omega with Psili and Varia and Prosgegrammeni
1FAB Greek Capital Letter Omega with Dasia and Varia and Prosgegrammeni
1FAC Greek Capital Letter Omega with Psili and Oxia and Prosgegrammeni
1FAD Greek Capital Letter Omega with Dasia and Oxia and Prosgegrammeni
1FAE Greek Capital Letter Omega with Psili and Perispomeni and Prosgegrammeni
1FAF Greek Capital Letter Omega with Dasia and Perispomeni and Prosgegrammeni
1FB0 Greek Small Letter Alpha with Vrachy
1FB1 Greek Small Letter Alpha with Macron
1FB2 Greek Small Letter Alpha with Varia and Ypogegrammeni
1FB3 Greek Small Letter Alpha with Ypogegrammeni
1FB4 Greek Small Letter Alpha with Oxia and Ypogegrammeni
1FB6 Greek Small Letter Alpha with Perispomeni
1FB7 Greek Small Letter Alpha with Perispomeni and Ypogegrammeni
1FB8 Greek Capital Letter Alpha with Vrachy
1FB9 Greek Capital Letter Alpha with Macron
1FBA Greek Capital Letter Alpha with Varia
1FBB Greek Capital Letter Alpha with Oxia
1FBC Greek Capital Letter Alpha with Prosgegrammeni
1FBD Greek Koronis
1FBE Greek Prosgegrammeni
1FBF Greek Psili
1FC0 Greek Perispomeni
1FC1 Greek Dialytika and Perispomeni
1FC2 Greek Small Letter Eta with Varia and Ypogegrammeni
1FC3 Greek Small Letter Eta with Ypogegrammeni
1FC4 Greek Small Letter Eta with Oxia and Ypogegrammeni
1FC6 Greek Small Letter Eta with Perispomeni
1FC7 Greek Small Letter Eta with Perispomeni and Ypogegrammeni
1FC8 Greek Capital Letter Epsilon with Varia
1FC9 Greek Capital Letter Epsilon with Oxia
1FCA Greek Capital Letter Eta with Varia
1FCB Greek Capital Letter Eta with Oxia
1FCC Greek Capital Letter Eta with Prosgegrammeni
1FCD Greek Psili and Varia
1FCE Greek Psili and Oxia
1FCF Greek Psili and Perispomeni
1FD0 Greek Small Letter Iota with Vrachy
1FD1 Greek Small Letter Iota with Macron
1FD2 Greek Small Letter Iota with Dialytika and Varia
1FD3 Greek Small Letter Iota with Dialytika and Oxia
1FD6 Greek Small Letter Iota with Perispomeni
1FD7 Greek Small Letter Iota with Dialytika and Perispomeni
1FD8 Greek Capital Letter Iota with Vrachy
1FD9 Greek Capital Letter Iota with Macron
1FDA Greek Capital Letter Iota with Varia
1FDB Greek Capital Letter Iota with Oxia
1FDD Greek Dasia and Varia
1FDE Greek Dasia and Oxia
1FDF Greek Dasia and Perispomeni
1FE0 Greek Small Letter Upsilon with Vrachy
1FE1 Greek Small Letter Upsilon with Macron
1FE2 Greek Small Letter Upsilon with Dialytika and Varia
1FE3 Greek Small Letter Upsilon with Dialytika and Oxia
1FE4 Greek Small Letter Rho with Psili
1FE5 Greek Small Letter Rho with Dasia
1FE6 Greek Small Letter Upsilon with Perispomeni
1FE7 Greek Small Letter Upsilon with Dialytika and Perispomeni
1FE8 Greek Capital Letter Upsilon with Vrachy
1FE9 Greek Capital Letter Upsilon with Macron
1FEA Greek Capital Letter Upsilon with Varia
1FEB Greek Capital Letter Upsilon with Oxia
1FEC Greek Capital Letter Rho with Dasia
1FED Greek Dialytika and Varia
1FEE Greek Dialytika and Oxia
1FEF Greek Varia
1FF2 Greek Small Letter Omega with Varia and Ypogegrammeni
1FF3 Greek Small Letter Omega with Ypogegrammeni
1FF4 Greek Small Letter Omega with Oxia and Ypogegrammeni
1FF6 Greek Small Letter Omega with Perispomeni
1FF7 Greek Small Letter Omega with Perispomeni and Ypogegrammeni
1FF8 Greek Capital Letter Omicron with Varia
1FF9 Greek Capital Letter Omicron with Oxia
1FFA Greek Capital Letter Omega with Varia
1FFB Greek Capital Letter Omega with Oxia
1FFC Greek Capital Letter Omega with Prosgegrammeni
1FFD Greek Oxia
1FFE Greek Dasia
`,
	"Superscripts and Subscripts": `
2070 Superscript Zero
2071 Superscript Latin Small Letter I
2074 Superscript Four
2075 Superscript Five
2076 Superscript Six
2077 Superscript Seven
2078 Superscript Eight
2079 Superscript Nine
207A Superscript Plus Sign
207B Superscript Minus
207C Superscript Equals Sign
207D Superscript Left Parenthesis
207E Superscript Right Parenthesis
207F Superscript Latin Small Letter N
2080 Subscript Zero
2081 Subscript One
2082 Subscript Two
2083 Subscript Three
2084 Subscript Four
2085 Subscript Five
2086 Subscript Six
2087 Subscript Seven
2088 Subscript Eight
2089 Subscript Nine
208A Subscript Plus Sign
208B Subscript Minus
208C Subscript Equals Sign
208D Subscript Left Parenthesis
208E Subscript Right Parenthesis
2090 Latin Subscript Small Letter A
2091 Latin Subscript Small Letter E
2092 Latin Subscript Small Letter O
2093 Latin Subscript Small Letter X
2094 Latin Subscript Small Letter Schwa
2095 Latin Subscript Small Letter H
2096 Latin Subscript Small Letter K
2097 Latin Subscript Small Letter L
2098 Latin Subscript Small Letter M
2099 Latin Subscript Small Letter N
209A Latin Subscript Small Letter P
209B Latin Subscript Small Letter S
209C Latin Subscript Small Letter T
`,
	"Latin Extended-C": `
2C60 Latin Capital Letter L with Double Bar
2C61 Latin Small Letter L with Double Bar
2C62 Latin Capital Letter L with Middle Tilde
2C63 Latin Capital Letter P with Stroke
2C64 Latin Capital Letter R with Tail
2C65 Latin Small Letter A with Stroke
2C66 Latin Small Letter T with Diagonal Stroke
2C67 Latin Capital Letter H with Descender
2C68 Latin Small Letter H with Descender
2C69 Latin Capital Letter K with Descender
2C6A Latin Small Letter K with Descender
2C6B Latin Capital Letter Z with Descender
2C6C Latin Small Letter Z with Descender
2C6D Latin Capital Letter Alpha
2C6E Latin Capital Letter M with Hook
2C6F Latin Capital Letter Turned A
2C70 Latin Capital Letter Turned Alpha
2C71 Latin Small Letter V with Right Hook
2C72 Latin Capital Letter W with Hook
2C73 Latin Small Letter W with Hook
2C74 Latin Small Letter V with Curl
2C75 Latin Capital Letter Half H
2C76 Latin Small Letter Half H
2C77 Latin Small Letter Tailless Phi
2C78 Latin Small Letter E with Notch
2C79 Latin Small Letter Turned R with Tail
2C7A Latin Small Letter O with Low Ring Inside
2C7B Latin Letter Small Capital Turned E
2C7C Latin Subscript Small Letter J
2C7D Modifier Letter Capital V
2C7E Latin Capital Letter S with Swash Tail
2C7F Latin Capital Letter Z with Swash Tail
`,
	"Cyrillic Extended-B": `
A640 Cyrillic Capital Letter Zemlya
A641 Cyrillic Small Letter Zemlya
A642 Cyrillic Capital Letter Dzelo
A643 Cyrillic Small Letter Dzelo
A644 Cyrillic Capital Letter Reversed Dze
A645 Cyrillic Small Letter Reversed Dze
A646 Cyrillic Capital Letter Iota
A647 Cyrillic Small Letter Iota
A648 Cyrillic Capital Letter Djerv
A649 Cyrillic Small Letter Djerv
A64A Cyrillic Capital Letter Monograph Uk
A64B Cyrillic Small Letter Monograph Uk
A64C Cyrillic Capital Letter Broad Omega
A64D Cyrillic Small Letter Broad Omega
A64E Cyrillic Capital Letter Neutral Yer
A64F Cyrillic Small Letter Neutral Yer
A650 Cyrillic Capital Letter Yeru with Back Yer
A651 Cyrillic Small Letter Yeru with Back Yer
A652 Cyrillic Capital Letter Iotified Yat
A653 Cyrillic Small Letter Iotified Yat
A654 Cyrillic Capital Letter Reversed Yu
A655 Cyrillic Small Letter Reversed Yu
A656 Cyrillic Capital Letter Iotified A
A657 Cyrillic Small Letter Iotified A
A658 Cyrillic Capital Letter Closed Little Yus
A659 Cyrillic Small Letter Closed Little Yus
A65A Cyrillic Capital Letter Blended Yus
A65B Cyrillic Small Letter Blended Yus
A65C Cyrillic Capital Letter Iotified Closed Little Yus
A65D Cyrillic Small Letter Iotified Closed Little Yus
A65E Cyrillic Capital Letter Yn
A65F Cyrillic Small Letter Yn
A660 Cyrillic Capital Letter Reversed Tse
A661 Cyrillic Small Letter Reversed Tse
A662 Cyrillic Capital Letter Soft De
A663 Cyrillic Small Letter Soft De
A664 Cyrillic Capital Letter Soft El
A665 Cyrillic Small Letter Soft El
A666 Cyrillic Capital Letter Soft Em
A667 Cyrillic Small Letter Soft Em
A668 Cyrillic Capital Letter Monocular O
A669 Cyrillic Small Letter Monocular O
A66A Cyrillic Capital Letter Binocular O
A66B Cyrillic Small Letter Binocular O
A66C Cyrillic Capital Letter Double Monocular O
A66D Cyrillic Small Letter Double Monocular O
A66E Cyrillic Letter Multiocular O
A673 Slavonic Asterisk
A67E Cyrillic Kavyka
A67F Cyrillic Payerok
A680 Cyrillic Capital Letter Dwe
A681 Cyrillic Small Letter Dwe
A682 Cyrillic Capital Letter Dzwe
A683 Cyrillic Small Letter Dzwe
A684 Cyrillic Capital Letter Zhwe
A685 Cyrillic Small Letter Zhwe
A686 Cyrillic Capital Letter Cche
A687 Cyrillic Small Letter Cche
A688 Cyrillic Capital Letter Dzze
A689 Cyrillic Small Letter Dzze
A68A Cyrillic Capital Letter Te with Middle Hook
A68B Cyrillic Small Letter Te with Middle Hook
A68C Cyrillic Capital Letter Twe
A68D Cyrillic Small Letter Twe
A68E Cyrillic Capital Letter Tswe
A68F Cyrillic Small Letter Tswe
A690 Cyrillic Capital Letter Tsse
A691 Cyrillic Small Letter Tsse
A692 Cyrillic Capital Letter Tche
A693 Cyrillic Small Letter Tche
A694 Cyrillic Capital Letter Hwe
A695 Cyrillic Small Letter Hwe
A696 Cyrillic Capital Letter Shwe
A697 Cyrillic Small Letter Shwe
A698 Cyrillic Capital Letter Double O
A699 Cyrillic Small Letter Double O
A69A Cyrillic Capital Letter Crossed O
A69B Cyrillic Small Letter Crossed O
A69C Modifier Letter Cyrillic Hard Sign
A69D Modifier Letter Cyrillic Soft Sign
`,
	"Modifier Tone Letters": `
A700 Modifier Letter Chinese Tone Yin Ping
A701 Modifier Letter Chinese Tone Yang Ping
A702 Modifier Letter Chinese Tone Yin Shang
A703 Modifier Letter Chinese Tone Yang Shang
A704 Modifier Letter Chinese Tone Yin Qu
A705 Modifier Letter Chinese Tone Yang Qu
A706 Modifier Letter Chinese Tone Yin Ru
A707 Modifier Letter Chinese Tone Yang Ru
A708 Modifier Letter Extra-High Dotted Tone Bar
A709 Modifier Letter High Dotted Tone Bar
A70A Modifier Letter Mid Dotted Tone Bar
A70B Modifier Letter Low Dotted Tone Bar
A70C Modifier Letter Extra-Low Dotted Tone Bar
A70D Modifier Letter Extra-High Dotted Left-Stem Tone Bar
A70E Modifier Letter High Dotted Left-Stem Tone Bar
A70F Modifier Letter Mid Dotted Left-Stem Tone Bar
A710 Modifier Letter Low Dotted Left-Stem Tone Bar
A711 Modifier Letter Extra-Low Dotted Left-Stem Tone Bar
A712 Modifier Letter Extra-High Left-Stem Tone Bar
A713 Modifier Letter High Left-Stem Tone Bar
A714 Modifier Letter Mid Left-Stem Tone Bar
A715 Modifier Letter Low Left-Stem Tone Bar
A716 Modifier Letter Extra-Low Left-Stem Tone Bar
A717 Modifier Letter Dot Vertical Bar
A718 Modifier Letter Dot Slash
A719 Modifier Letter Dot Horizontal Bar
A71A Modifier Letter Lower Right Corner Angle
A71B Modifier Letter Raised Up Arrow
A71C Modifier Letter Raised Down Arrow
A71D Modifier Letter Raised Exclamation Mark
A71E Modifier Letter Raised Inverted Exclamation Mark
A71F Modifier Letter Low Inverted Exclamation Mark
`,
	"Latin Extended-D": `
A720 Modifier Letter Stress and High Tone
A721 Modifier Letter Stress and Low Tone
A722 Latin Capital Letter Egyptological Alef
A723 Latin Small Letter Egyptological Alef
A724 Latin Capital Letter Egyptological Ain
A725 Latin Small Letter Egyptological Ain
A726 Latin Capital Letter Heng
A727 Latin Small Letter Heng
A728 Latin Capital Letter TZ
A729 Latin Small Letter TZ
A72A Latin Capital Letter Tresillo
A72B Latin Small Letter Tresillo
A72C Latin Capital Letter Cuatrillo
A72D Latin Small Letter Cuatrillo
A72E Latin Capital Letter Cuatrillo with Comma
A72F Latin Small Letter Cuatrillo with Comma
A730 Latin Letter Small Capital F
A731 Latin Letter Small Capital S
A732 Latin Capital Letter AA
A733 Latin Small Letter AA
A734 Latin Capital Letter AO
A735 Latin Small Letter AO
A736 Latin Capital Letter AU
A737 Latin Small Letter AU
A738 Latin Capital Letter AV
A739 Latin Small Letter AV
A73A Latin Capital Letter AV with Horizontal Bar
A73B Latin Small Letter AV with Horizontal Bar
A73C Latin Capital Letter AY
A73D Latin Small Letter AY
A73E Latin Capital Letter Reversed C with Dot
A73F Latin Small Letter Reversed C with Dot
A740 Latin Capital Letter K with Stroke
A741 Latin Small Letter K with Stroke
A742 Latin Capital Letter K with Diagonal Stroke
A743 Latin Small Letter K with Diagonal Stroke
A744 Latin Capital Letter K with Stroke and Diagonal Stroke
A745 Latin Small Letter K with Stroke and Diagonal Stroke
A746 Latin Capital Letter Broken L
A747 Latin Small Letter Broken L
A748 Latin Capital Letter L with High Stroke
A749 Latin Small Letter L with High Stroke
A74A Latin Capital Letter O with Long Stroke Overlay
A74B Latin Small Letter O with Long Stroke Overlay
A74C Latin Capital Letter O with Loop
A74D Latin Small Letter O with Loop
A74E Latin Capital Letter OO
A74F Latin Small Letter OO
A750 Latin Capital Letter P with Stroke Through Descender
A751 Latin Small Letter P with Stroke Through Descender
A752 Latin Capital Letter P with Flourish
A753 Latin Small Letter P with Flourish
A754 Latin Capital Letter P with Squirrel Tail
A755 Latin Small Letter P with Squirrel Tail
A756 Latin Capital Letter Q with Stroke Through Descender
A757 Latin Small Letter Q with Stroke Through Descender
A758 Latin Capital Letter Q with Diagonal Stroke
A759 Latin Small Letter Q with Diagonal Stroke
A75A Latin Capital Letter R Rotunda
A75B Latin Small Letter R Rotunda
A75C Latin Capital Letter Rum Rotunda
A75D Latin Small Letter Rum Rotunda
A75E Latin Capital Letter V with Diagonal Stroke
A75F Latin Small Letter V with Diagonal Stroke
A760 Latin Capital Letter Vy
A761 Latin Small Letter Vy
A762 Latin Capital Letter Visigothic Z
A763 Latin Small Letter Visigothic Z
A764 Latin Capital Letter Thorn with Stroke
A765 Latin Small Letter Thorn with Stroke
A766 Latin Capital Letter Thorn with Stroke Through Descender
A767 Latin Small Letter Thorn with Stroke Through Descender
A768 Latin Capital Letter Vend
A769 Latin Small Letter Vend
A76A Latin Capital Letter Et
A76B Latin Small Letter Et
A76C Latin Capital Letter Is
A76D Latin Small Letter Is
A76E Latin Capital Letter Con
A76F Latin Small Letter Con
A770 Modifier Letter Us
A771 Latin Small Letter Dum
A772 Latin Small Letter Lum
A773 Latin Small Letter Mum
A774 Latin Small Letter Num
A775 Latin Small Letter Rum
A776 Latin Letter Small Capital Rum
A777 Latin Small Letter Tum
A778 Latin Small Letter Um
A779 Latin Capital Letter Insular D
A77A Latin Small Letter Insular D
A77B Latin Capital Letter Insular F
A77C Latin Small Letter Insular F
A77D Latin Capital Letter Insular G
A77E Latin Capital Letter Turned Insular G
A77F Latin Small Letter Turned Insular G
A780 Latin Capital Letter Turned L
A781 Latin Small Letter Turned L
A782 Latin Capital Letter Insular R
A783 Latin Small Letter Insular R
A784 Latin Capital Letter Insular S
A785 Latin Small Letter Insular S
A786 Latin Capital Letter Insular T
A787 Latin Small Letter Insular T
A788 Modifier Letter Low Circumflex Accent
A789 Modifier Letter Colon
A78A Modifier Letter Short Equals Sign
A78B Latin Capital Letter Saltillo
A78C Latin Small Letter Saltillo
A78D Latin Capital Letter Turned H
A78E Latin Small Letter L with Retroflex Hook and Belt
A78F Latin Letter Sinological Dot
A790 Latin Capital Letter N with Descender
A791 Latin Small Letter N with Descender
A792 Latin Capital Letter C with Bar
A793 Latin Small Letter C with Bar
A794 Latin Small Letter C with Palatal Hook
A795 Latin Small Letter H with Palatal Hook
A796 Latin Capital Letter B with Flourish
A797 Latin Small Letter B with Flourish
A798 Latin Capital Letter F with Stroke
A799 Latin Small Letter F with Stroke
A79A Latin Capital Letter Volapuk AE
A79B Latin Small Letter Volapuk AE
A79C Latin Capital Letter Volapuk OE
A79D Latin Small Letter Volapuk OE
A79E Latin Capital Letter Volapuk Ue
A79F Latin Small Letter Volapuk Ue
A7A0 Latin Capital Letter G with Oblique Stroke
A7A1 Latin Small Letter G with Oblique Stroke
A7A2 Latin Capital Letter K with Oblique Stroke
A7A3 Latin Small Letter K with Oblique Stroke
A7A4 Latin Capital Letter N with Oblique Stroke
A7A5 Latin Small Letter N with Oblique Stroke
A7A6 Latin Capital Letter R with Oblique Stroke
A7A7 Latin Small Letter R with Oblique Stroke
A7A8 Latin Capital Letter S with Oblique Stroke
A7A9 Latin Small Letter S with Oblique Stroke
A7AA Latin Capital Letter H with Hook
A7AB Latin Capital Letter Reversed Open E
A7AC Latin Capital Letter Script G
A7AD Latin Capital Letter L with Belt
A7AE Latin Capital Letter Small Capital I
A7AF Latin Letter Small Capital Q
A7B0 Latin Capital Letter Turned K
A7B1 Latin Capital Letter Turned T
A7B2 Latin Capital Letter J with Crossed-Tail
A7B3 Latin Capital Letter Chi
A7B4 Latin Capital Letter Beta
A7B5 Latin Small Letter Beta
A7B6 Latin Capital Letter Omega
A7B7 Latin Small Letter Omega
A7B8 Latin Capital Letter U with Stroke
A7B9 Latin Small Letter U with Stroke
A7BA Latin Capital Letter Glottal A
A7BB Latin Small Letter Glottal A
A7BC Latin Capital Letter Glottal I
A7BD Latin Small Letter Glottal I
A7BE Latin Capital Letter Glottal U
A7BF Latin Small Letter Glottal U
A7C0 Latin Capital Letter Old Polish O
A7C1 Latin Small Letter Old Polish O
A7C2 Latin Capital Letter Anglicana W
A7C3 Latin Small Letter Anglicana W
A7C4 Latin Capital Letter C with Palatal Hook
A7C5 Latin Capital Letter S with Hook
A7C6 Latin Capital Letter Z with Palatal Hook
A7C7 Latin Capital Letter D with Short Stroke Overlay
A7C8 Latin Small Letter D with Short Stroke Overlay
A7C9 Latin Capital Letter S with Short Stroke Overlay
A7CA Latin Small Letter S with Short Stroke Overlay
A7D0 Latin Capital Letter Closed Insular G
A7D1 Latin Small Letter Closed Insular G
A7D3 Latin Small Letter Double Thorn
A7D5 Latin Small Letter Double Wynn
A7D6 Latin Capital Letter Middle Scots S
A7D7 Latin Small Letter Middle Scots S
A7D8 Latin Capital Letter Sigmoid S
A7D9 Latin Small Letter Sigmoid S
A7F2 Modifier Letter Capital C
A7F3 Modifier Letter Capital F
A7F4 Modifier Letter Capital Q
A7F5 Latin Capital Letter Reversed Half H
A7F6 Latin Small Letter Reversed Half H
A7F7 Latin Epigraphic Letter Sideways I
A7F8 Modifier Letter Capital H with Stroke
A7F9 Modifier Letter Small Ligature OE
A7FA Latin Letter Small Capital Turned M
A7FB Latin Epigraphic Letter Reversed F
A7FC Latin Epigraphic Letter Reversed P
A7FD Latin Epigraphic Letter Inverted M
A7FE Latin Epigraphic Letter I Longa
A7FF Latin Epigraphic Letter Archaic M
`,
	"Latin Extended-E": `
AB30 Latin Small Letter Barred Alpha
AB31 Latin Small Letter A Reversed-Schwa
AB32 Latin Small Letter Blackletter E
AB33 Latin Small Letter Barred E
AB34 Latin Small Letter E with Flourish
AB35 Latin Small Letter Lenis F
AB36 Latin Small Letter Script G with Crossed-Tail
AB37 Latin Small Letter L with Inverted Lazy S
AB38 Latin Small Letter L with Double Middle Tilde
AB39 Latin Small Letter L with Middle Ring
AB3A Latin Small Letter M with Crossed-Tail
AB3B Latin Small Letter N with Crossed-Tail
AB3C Latin Small Letter Eng with Crossed-Tail
AB3D Latin Small Letter Blackletter O
AB3E Latin Small Letter Blackletter O with Stroke
AB3F Latin Small Letter Open O with Stroke
AB40 Latin Small Letter Inverted OE
AB41 Latin Small Letter Turned OE with Stroke
AB42 Latin Small Letter Turned OE with Horizontal Stroke
AB43 Latin Small Letter Turned O Open-O
AB44 Latin Small Letter Turned O Open-O with Stroke
AB45 Latin Small Letter Stirrup R
AB46 Latin Letter Small Capital R with Right Leg
AB47 Latin Small Letter R Without Handle
AB48 Latin Small Letter Double R
AB49 Latin Small Letter R with Crossed-Tail
AB4A Latin Small Letter Double R with Crossed-Tail
AB4B Latin Small Letter Script R
AB4C Latin Small Letter Script R with Ring
AB4D Latin Small Letter Baseline Esh
AB4E Latin Small Letter U with Short Right Leg
AB4F Latin Small Letter U Bar with Short Right Leg
AB50 Latin Small Letter UI
AB51 Latin Small Letter Turned UI
AB52 Latin Small Letter U with Left Hook
AB53 Latin Small Letter Chi
AB54 Latin Small Letter Chi with Low Right Ring
AB55 Latin Small Letter Chi with Low Left Serif
AB56 Latin Small Letter X with Low Right Ring
AB57 Latin Small Letter X with Long Left Leg
AB58 Latin Small Letter X with Long Left Leg and Low Right Ring
AB59 Latin Small Letter X with Long Left Leg with Serif
AB5A Latin Small Letter Y with Short Right Leg
AB5B Modifier Breve with Inverted Breve
AB5C Modifier Letter Small Heng
AB5D Modifier Letter Small L with Inverted Lazy S
AB5E Modifier Letter Small L with Middle Tilde
AB5F Modifier Letter Small U with Left Hook
AB60 Latin Small Letter Sakha Yat
AB61 Latin Small Letter Iotified E
AB62 Latin Small Letter Open OE
AB63 Latin Small Letter Uo
AB64 Latin Small Letter Inverted Alpha
AB65 Greek Letter Small Capital Omega
AB66 Latin Small Letter DZ Digraph with Retroflex Hook
AB67 Latin Small Letter TS Digraph with Retroflex Hook
AB68 Latin Small Letter Turned R with Middle Tilde
AB69 Modifier Letter Small Turned W
AB6A Modifier Letter Left Tack
AB6B Modifier Letter Right Tack
`,
	"Alphabetic Presentation Forms": `
FB00 Latin Small Ligature Ff
FB01 Latin Small Ligature Fi
FB02 Latin Small Ligature Fl
FB03 Latin Small Ligature Ffi
FB04 Latin Small Ligature Ffl
FB05 Latin Small Ligature Long S T
FB06 Latin Small Ligature St
FB1D Hebrew Letter Yod with Hiriq
FB1F Hebrew Ligature Yiddish Yod Yod Patah
FB20 Hebrew Letter Alternative Ayin
FB21 Hebrew Letter Wide Alef
FB22 Hebrew Letter Wide Dalet
FB23 Hebrew Letter Wide He
FB24 Hebrew Letter Wide Kaf
FB25 Hebrew Letter Wide Lamed
FB26 Hebrew Letter Wide Final Mem
FB27 Hebrew Letter Wide Resh
FB28 Hebrew Letter Wide Tav
FB29 Hebrew Letter Alternative Plus Sign
FB2A Hebrew Letter Shin with Shin Dot
FB2B Hebrew Letter Shin with Sin Dot
FB2C Hebrew Letter Shin with Dagesh and Shin Dot
FB2D Hebrew Letter Shin with Dagesh and Sin Dot
FB2E Hebrew Letter Alef with Patah
FB2F Hebrew Letter Alef with Qamats
FB30 Hebrew Letter Alef with Mapiq
FB31 Hebrew Letter Bet with Dagesh
FB32 Hebrew Letter Gimel with Dagesh
FB33 Hebrew Letter Dalet with Dagesh
FB34 Hebrew Letter He with Mapiq
FB35 Hebrew Letter Vav with Dagesh
FB36 Hebrew Letter Zayin with Dagesh
FB38 Hebrew Letter Tet with Dagesh
FB39 Hebrew Letter Yod with Dagesh
FB3A Hebrew Letter Final Kaf with Dagesh
FB3B Hebrew Letter Kaf with Dagesh
FB3C Hebrew Letter Lamed with Dagesh
FB3E Hebrew Letter Mem with Dagesh
FB40 Hebrew Letter Nun with Dagesh
FB41 Hebrew Letter Samekh with Dagesh
FB43 Hebrew Letter Final Pe with Dagesh
FB44 Hebrew Letter Pe with Dagesh
FB46 Hebrew Letter Tsadi with Dagesh
FB47 Hebrew Letter Qof with Dagesh
FB48 Hebrew Letter Resh with Dagesh
FB49 Hebrew Letter Shin with Dagesh
FB4A Hebrew Letter Tav with Dagesh
FB4B Hebrew Letter Vav with Holam
FB4C Hebrew Letter Bet with Rafe
FB4D Hebrew Letter Kaf with Rafe
FB4E Hebrew Letter Pe with Rafe
FB4F Hebrew Ligature Alef Lamed
`,
	"Latin Extended-F": `
10780 Modifier Letter Small Capital AA
10781 Modifier Letter Superscript Triangular Colon
10782 Modifier Letter Superscript Half Triangular Colon
10783 Modifier Letter Small AE
10784 Modifier Letter Small Capital B
10785 Modifier Letter Small B with Hook
10787 Modifier Letter Small DZ Digraph
10788 Modifier Letter Small DZ Digraph with Retroflex Hook
10789 Modifier Letter Small DZ Digraph with Curl
1078A Modifier Letter Small Dezh Digraph
1078B Modifier Letter Small D with Tail
1078C Modifier Letter Small D with Hook
1078D Modifier Letter Small D with Hook and Tail
1078E Modifier Letter Small Reversed E
1078F Modifier Letter Small Closed Reversed Open E
10790 Modifier Letter Small Feng Digraph
10791 Modifier Letter Small Rams Horn
10792 Modifier Letter Small Capital G
10793 Modifier Letter Small G with Hook
10794 Modifier Letter Small Capital G with Hook
10795 Modifier Letter Small H with Stroke
10796 Modifier Letter Small Capital H
10797 Modifier Letter Small Heng with Hook
10798 Modifier Letter Small Dotless J with Stroke and Hook
10799 Modifier Letter Small LS Digraph
1079A Modifier Letter Small LZ Digraph
1079B Modifier Letter Small L with Belt
1079C Modifier Letter Small Capital L with Belt
1079D Modifier Letter Small L with Retroflex Hook and Belt
1079E Modifier Letter Small Lezh
1079F Modifier Letter Small Lezh with Retroflex Hook
107A0 Modifier Letter Small Turned Y
107A1 Modifier Letter Small Turned Y with Belt
107A2 Modifier Letter Small O with Stroke
107A3 Modifier Letter Small Capital OE
107A4 Modifier Letter Small Closed Omega
107A5 Modifier Letter Small Q
107A6 Modifier Letter Small Turned R with Long Leg
107A7 Modifier Letter Small Turned R with Long Leg and Retroflex Hook
107A8 Modifier Letter Small R with Tail
107A9 Modifier Letter Small R with Fishhook
107AA Modifier Letter Small Capital R
107AB Modifier Letter Small TC Digraph with Curl
107AC Modifier Letter Small TS Digraph
107AD Modifier Letter Small TS Digraph with Retroflex Hook
107AE Modifier Letter Small Tesh Digraph
107AF Modifier Letter Small T with Retroflex Hook
107B0 Modifier Letter Small V with Right Hook
107B2 Modifier Letter Small Capital Y
107B3 Modifier Letter Glottal Stop with Stroke
107B4 Modifier Letter Reversed Glottal Stop with Stroke
107B5 Modifier Letter Bilabial Click
107B6 Modifier Letter Dental Click
107B7 Modifier Letter Lateral Click
107B8 Modifier Letter Alveolar Click
107B9 Modifier Letter Retroflex Click with Retroflex Hook
107BA Modifier Letter Small S with Curl
`,
	"Mathematical Alphanumeric Symbols": `
1D400 Mathematical Bold Capital A
1D401 Mathematical Bold Capital B
1D402 Mathematical Bold Capital C
1D403 Mathematical Bold Capital D
1D404 Mathematical Bold Capital E
1D405 Mathematical Bold Capital F
1D406 Mathematical Bold Capital G
1D407 Mathematical Bold Capital H
1D408 Mathematical Bold Capital I
1D409 Mathematical Bold Capital J
1D40A Mathematical Bold Capital K
1D40B Mathematical Bold Capital L
1D40C Mathematical Bold Capital M
1D40D Mathematical Bold Capital N
1D40E Mathematical Bold Capital O
1D40F Mathematical Bold Capital P
1D410 Mathematical Bold Capital Q
1D411 Mathematical Bold Capital R
1D412 Mathematical Bold Capital S
1D413 Mathematical Bold Capital T
1D414 Mathematical Bold Capital U
1D415 Mathematical Bold Capital V
1D416 Mathematical Bold Capital W
1D417 Mathematical Bold Capital X
1D418 Mathematical Bold Capital Y
1D419 Mathematical Bold Capital Z
1D41A Mathematical Bold Small A
1D41B Mathematical Bold Small B
1D41C Mathematical Bold Small C
1D41D Mathematical Bold Small D
1D41E Mathematical Bold Small E
1D41F Mathematical Bold Small F
1D420 Mathematical Bold Small G
1D421 Mathematical Bold Small H
1D422 Mathematical Bold Small I
1D423 Mathematical Bold Small J
1D424 Mathematical Bold Small K
1D425 Mathematical Bold Small L
1D426 Mathematical Bold Small M
1D427 Mathematical Bold Small N
1D428 Mathematical Bold Small O
1D429 Mathematical Bold Small P
1D42A Mathematical Bold Small Q
1D42B Mathematical Bold Small R
1D42C Mathematical Bold Small S
1D42D Mathematical Bold Small T
1D42E Mathematical Bold Small U
1D42F Mathematical Bold Small V
1D430 Mathematical Bold Small W
1D431 Mathematical Bold Small X
1D432 Mathematical Bold Small Y
1D433 Mathematical Bold Small Z
1D434 Mathematical Italic Capital A
1D435 Mathematical Italic Capital B
1D436 Mathematical Italic Capital C
1D437 Mathematical Italic Capital D
1D438 Mathematical Italic Capital E
1D439 Mathematical Italic Capital F
1D43A Mathematical Italic Capital G
1D43B Mathematical Italic Capital H
1D43C Mathematical Italic Capital I
1D43D Mathematical Italic Capital J
1D43E Mathematical Italic Capital K
1D43F Mathematical Italic Capital L
1D440 Mathematical Italic Capital M
1D441 Mathematical Italic Capital N
1D442 Mathematical Italic Capital O
1D443 Mathematical Italic Capital P
1D444 Mathematical Italic Capital Q
1D445 Mathematical Italic Capital R
1D446 Mathematical Italic Capital S
1D447 Mathematical Italic Capital T
1D448 Mathematical Italic Capital U
1D449 Mathematical Italic Capital V
1D44A Mathematical Italic Capital W
1D44B Mathematical Italic Capital X
1D44C Mathematical Italic Capital Y
1D44D Mathematical Italic Capital Z
1D44E Mathematical Italic Small A
1D44F Mathematical Italic Small B
1D450 Mathematical Italic Small C
1D451 Mathematical Italic Small D
1D452 Mathematical Italic Small E
1D453 Mathematical Italic Small F
1D454 Mathematical Italic Small G
1D456 Mathematical Italic Small I
1D457 Mathematical Italic Small J
1D458 Mathematical Italic Small K
1D459 Mathematical Italic Small L
1D45A Mathematical Italic Small M
1D45B Mathematical Italic Small N
1D45C Mathematical Italic Small O
1D45D Mathematical Italic Small P
1D45E Mathematical Italic Small Q
1D45F Mathematical Italic Small R
1D460 Mathematical Italic Small S
1D461 Mathematical Italic Small T
1D462 Mathematical Italic Small U
1D463 Mathematical Italic Small V
1D464 Mathematical Italic Small W
1D465 Mathematical Italic Small X
1D466 Mathematical Italic Small Y
1D467 Mathematical Italic Small Z
1D468 Mathematical Bold Italic Capital A
1D469 Mathematical Bold Italic Capital B
1D46A Mathematical Bold Italic Capital C
1D46B Mathematical Bold Italic Capital D
1D46C Mathematical Bold Italic Capital E
1D46D Mathematical Bold Italic Capital F
1D46E Mathematical Bold Italic Capital G
1D46F Mathematical Bold Italic Capital H
1D470 Mathematical Bold Italic Capital I
1D471 Mathematical Bold Italic Capital J
1D472 Mathematical Bold Italic Capital K
1D473 Mathematical Bold Italic Capital L
1D474 Mathematical Bold Italic Capital M
1D475 Mathematical Bold Italic Capital N
1D476 Mathematical Bold Italic Capital O
1D477 Mathematical Bold Italic Capital P
1D478 Mathematical Bold Italic Capital Q
1D479 Mathematical Bold Italic Capital R
1D47A Mathematical Bold Italic Capital S
1D47B Mathematical Bold Italic Capital T
1D47C Mathematical Bold Italic Capital U
1D47D Mathematical Bold Italic Capital V
1D47E Mathematical Bold Italic Capital W
1D47F Mathematical Bold Italic Capital X
1D480 Mathematical Bold Italic Capital Y
1D481 Mathematical Bold Italic Capital Z
1D482 Mathematical Bold Italic Small A
1D483 Mathematical Bold Italic Small B
1D484 Mathematical Bold Italic Small C
1D485 Mathematical Bold Italic Small D
1D486 Mathematical Bold Italic Small E
1D487 Mathematical Bold Italic Small F
1D488 Mathematical Bold Italic Small G
1D489 Mathematical Bold Italic Small H
1D48A Mathematical Bold Italic Small I
1D48B Mathematical Bold Italic Small J
1D48C Mathematical Bold Italic Small K
1D48D Mathematical Bold Italic Small L
1D48E Mathematical Bold Italic Small M
1D48F Mathematical Bold Italic Small N
1D490 Mathematical Bold Italic Small O
1D491 Mathematical Bold Italic Small P
1D492 Mathematical Bold Italic Small Q
1D493 Mathematical Bold Italic Small R
1D494 Mathematical Bold Italic Small S
1D495 Mathematical Bold Italic Small T
1D496 Mathematical Bold Italic Small U
1D497 Mathematical Bold Italic Small V
1D498 Mathematical Bold Italic Small W
1D499 Mathematical Bold Italic Small X
1D49A Mathematical Bold Italic Small Y
1D49B Mathematical Bold Italic Small Z
1D49C Mathematical Script Capital A
1D49E Mathematical Script Capital C
1D49F Mathematical Script Capital D
1D4A2 Mathematical Script Capital G
1D4A5 Mathematical Script Capital J
1D4A6 Mathematical Script Capital K
1D4A9 Mathematical Script Capital N
1D4AA Mathematical Script Capital O
1D4AB Mathematical Script Capital P
1D4AC Mathematical Script Capital Q
1D4AE Mathematical Script Capital S
1D4AF Mathematical Script Capital T
1D4B0 Mathematical Script Capital U
1D4B1 Mathematical Script Capital V
1D4B2 Mathematical Script Capital W
1D4B3 Mathematical Script Capital X
1D4B4 Mathematical Script Capital Y
1D4B5 Mathematical Script Capital Z
1D4B6 Mathematical Script Small A
1D4B7 Mathematical Script Small B
1D4B8 Mathematical Script Small C
1D4B9 Mathematical Script Small D
1D4BB Mathematical Script Small F
1D4BD Mathematical Script Small H
1D4BE Mathematical Script Small I
1D4BF Mathematical Script Small J
1D4C0 Mathematical Script Small K
1D4C1 Mathematical Script Small L
1D4C2 Mathematical Script Small M
1D4C3 Mathematical Script Small N
1D4C5 Mathematical Script Small P
1D4C6 Mathematical Script Small Q
1D4C7 Mathematical Script Small R
1D4C8 Mathematical Script Small S
1D4C9 Mathematical Script Small T
1D4CA Mathematical Script Small U
1D4CB Mathematical Script Small V
1D4CC Mathematical Script Small W
1D4CD Mathematical Script Small X
1D4CE Mathematical Script Small Y
1D4CF Mathematical Script Small Z
1D4D0 Mathematical Bold Script Capital A
1D4D1 Mathematical Bold Script Capital B
1D4D2 Mathematical Bold Script Capital C
1D4D3 Mathematical Bold Script Capital D
1D4D4 Mathematical Bold Script Capital E
1D4D5 Mathematical Bold Script Capital F
1D4D6 Mathematical Bold Script Capital G
1D4D7 Mathematical Bold Script Capital H
1D4D8 Mathematical Bold Script Capital I
1D4D9 Mathematical Bold Script Capital J
1D4DA Mathematical Bold Script Capital K
1D4DB Mathematical Bold Script Capital L
1D4DC Mathematical Bold Script Capital M
1D4DD Mathematical Bold Script Capital N
1D4DE Mathematical Bold Script Capital O
1D4DF Mathematical Bold Script Capital P
1D4E0 Mathematical Bold Script Capital Q
1D4E1 Mathematical Bold Script Capital R
1D4E2 Mathematical Bold Script Capital S
1D4E3 Mathematical Bold Script Capital T
1D4E4 Mathematical Bold Script Capital U
1D4E5 Mathematical Bold Script Capital V
1D4E6 Mathematical Bold Script Capital W
1D4E7 Mathematical Bold Script Capital X
1D4E8 Mathematical Bold Script Capital Y
1D4E9 Mathematical Bold Script Capital Z
1D4EA Mathematical Bold Script Small A
1D4EB Mathematical Bold Script Small B
1D4EC Mathematical Bold Script Small C
1D4ED Mathematical Bold Script Small D
1D4EE Mathematical Bold Script Small E
1D4EF Mathematical Bold Script Small F
1D4F0 Mathematical Bold Script Small G
1D4F1 Mathematical Bold Script Small H
1D4F2 Mathematical Bold Script Small I
1D4F3 Mathematical Bold Script Small J
1D4F4 Mathematical Bold Script Small K
1D4F5 Mathematical Bold Script Small L
1D4F6 Mathematical Bold Script Small M
1D4F7 Mathematical Bold Script Small N
1D4F8 Mathematical Bold Script Small O
1D4F9 Mathematical Bold Script Small P
1D4FA Mathematical Bold Script Small Q
1D4FB Mathematical Bold Script Small R
1D4FC Mathematical Bold Script Small S
1D4FD Mathematical Bold Script Small T
1D4FE Mathematical Bold Script Small U
1D4FF Mathematical Bold Script Small V
1D500 Mathematical Bold Script Small W
1D501 Mathematical Bold Script Small X
1D502 Mathematical Bold Script Small Y
1D503 Mathematical Bold Script Small Z
1D504 Mathematical Fraktur Capital A
1D505 Mathematical Fraktur Capital B
1D507 Mathematical Fraktur Capital D
1D508 Mathematical Fraktur Capital E
1D509 Mathematical Fraktur Capital F
1D50A Mathematical Fraktur Capital G
1D50D Mathematical Fraktur Capital J
1D50E Mathematical Fraktur Capital K
1D50F Mathematical Fraktur Capital L
1D510 Mathematical Fraktur Capital M
1D511 Mathematical Fraktur Capital N
1D512 Mathematical Fraktur Capital O
1D513 Mathematical Fraktur Capital P
1D514 Mathematical Fraktur Capital Q
1D516 Mathematical Fraktur Capital S
1D517 Mathematical Fraktur Capital T
1D518 Mathematical Fraktur Capital U
1D519 Mathematical Fraktur Capital V
1D51A Mathematical Fraktur Capital W
1D51B Mathematical Fraktur Capital X
1D51C Mathematical Fraktur Capital Y
1D51E Mathematical Fraktur Small A
1D51F Mathematical Fraktur Small B
1D520 Mathematical Fraktur Small C
1D521 Mathematical Fraktur Small D
1D522 Mathematical Fraktur Small E
1D523 Mathematical Fraktur Small F
1D524 Mathematical Fraktur Small G
1D525 Mathematical Fraktur Small H
1D526 Mathematical Fraktur Small I
1D527 Mathematical Fraktur Small J
1D528 Mathematical Fraktur Small K
1D529 Mathematical Fraktur Small L
1D52A Mathematical Fraktur Small M
1D52B Mathematical Fraktur Small N
1D52C Mathematical Fraktur Small O
1D52D Mathematical Fraktur Small P
1D52E Mathematical Fraktur Small Q
1D52F Mathematical Fraktur Small R
1D530 Mathematical Fraktur Small S
1D531 Mathematical Fraktur Small T
1D532 Mathematical Fraktur Small U
1D533 Mathematical Fraktur Small V
1D534 Mathematical Fraktur Small W
1D535 Mathematical Fraktur Small X
1D536 Mathematical Fraktur Small Y
1D537 Mathematical Fraktur Small Z
1D538 Mathematical Double-Struck Capital A
1D539 Mathematical Double-Struck Capital B
1D53B Mathematical Double-Struck Capital D
1D53C Mathematical Double-Struck Capital E
1D53D Mathematical Double-Struck Capital F
1D53E Mathematical Double-Struck Capital G
1D540 Mathematical Double-Struck Capital I
1D541 Mathematical Double-Struck Capital J
1D542 Mathematical Double-Struck Capital K
1D543 Mathematical Double-Struck Capital L
1D544 Mathematical Double-Struck Capital M
1D546 Mathematical Double-Struck Capital O
1D54A Mathematical Double-Struck Capital S
1D54B Mathematical Double-Struck Capital T
1D54C Mathematical Double-Struck Capital U
1D54D Mathematical Double-Struck Capital V
1D54E Mathematical Double-Struck Capital W
1D54F Mathematical Double-Struck Capital X
1D550 Mathematical Double-Struck Capital Y
1D552 Mathematical Double-Struck Small A
1D553 Mathematical Double-Struck Small B
1D554 Mathematical Double-Struck Small C
1D555 Mathematical Double-Struck Small D
1D556 Mathematical Double-Struck Small E
1D557 Mathematical Double-Struck Small F
1D558 Mathematical Double-Struck Small G
1D559 Mathematical Double-Struck Small H
1D55A Mathematical Double-Struck Small I
1D55B Mathematical Double-Struck Small J
1D55C Mathematical Double-Struck Small K
1D55D Mathematical Double-Struck Small L
1D55E Mathematical Double-Struck Small M
1D55F Mathematical Double-Struck Small N
1D560 Mathematical Double-Struck Small O
1D561 Mathematical Double-Struck Small P
1D562 Mathematical Double-Struck Small Q
1D563 Mathematical Double-Struck Small R
1D564 Mathematical Double-Struck Small S
1D565 Mathematical Double-Struck Small T
1D566 Mathematical Double-Struck Small U
1D567 Mathematical Double-Struck Small V
1D568 Mathematical Double-Struck Small W
1D569 Mathematical Double-Struck Small X
1D56A Mathematical Double-Struck Small Y
1D56B Mathematical Double-Struck Small Z
1D56C Mathematical Bold Fraktur Capital A
1D56D Mathematical Bold Fraktur Capital B
1D56E Mathematical Bold Fraktur Capital C
1D56F Mathematical Bold Fraktur Capital D
1D570 Mathematical Bold Fraktur Capital E
1D571 Mathematical Bold Fraktur Capital F
1D572 Mathematical Bold Fraktur Capital G
1D573 Mathematical Bold Fraktur Capital H
1D574 Mathematical Bold Fraktur Capital I
1D575 Mathematical Bold Fraktur Capital J
1D576 Mathematical Bold Fraktur Capital K
1D577 Mathematical Bold Fraktur Capital L
1D578 Mathematical Bold Fraktur Capital M
1D579 Mathematical Bold Fraktur Capital N
1D57A Mathematical Bold Fraktur Capital O
1D57B Mathematical Bold Fraktur Capital P
1D57C Mathematical Bold Fraktur Capital Q
1D57D Mathematical Bold Fraktur Capital R
1D57E Mathematical Bold Fraktur Capital S
1D57F Mathematical Bold Fraktur Capital T
1D580 Mathematical Bold Fraktur Capital U
1D581 Mathematical Bold Fraktur Capital V
1D582 Mathematical Bold Fraktur Capital W
1D583 Mathematical Bold Fraktur Capital X
1D584 Mathematical Bold Fraktur Capital Y
1D585 Mathematical Bold Fraktur Capital Z
1D586 Mathematical Bold Fraktur Small A
1D587 Mathematical Bold Fraktur Small B
1D588 Mathematical Bold Fraktur Small C
1D589 Mathematical Bold Fraktur Small D
1D58A Mathematical Bold Fraktur Small E
1D58B Mathematical Bold Fraktur Small F
1D58C Mathematical Bold Fraktur Small G
1D58D Mathematical Bold Fraktur Small H
1D58E Mathematical Bold Fraktur Small I
1D58F Mathematical Bold Fraktur Small J
1D590 Mathematical Bold Fraktur Small K
1D591 Mathematical Bold Fraktur Small L
1D592 Mathematical Bold Fraktur Small M
1D593 Mathematical Bold Fraktur Small N
1D594 Mathematical Bold Fraktur Small O
1D595 Mathematical Bold Fraktur Small P
1D596 Mathematical Bold Fraktur Small Q
1D597 Mathematical Bold Fraktur Small R
1D598 Mathematical Bold Fraktur Small S
1D599 Mathematical Bold Fraktur Small T
1D59A Mathematical Bold Fraktur Small U
1D59B Mathematical Bold Fraktur Small V
1D59C Mathematical Bold Fraktur Small W
1D59D Mathematical Bold Fraktur Small X
1D59E Mathematical Bold Fraktur Small Y
1D59F Mathematical Bold Fraktur Small Z
1D5A0 Mathematical Sans-Serif Capital A
1D5A1 Mathematical Sans-Serif Capital B
1D5A2 Mathematical Sans-Serif Capital C
1D5A3 Mathematical Sans-Serif Capital D
1D5A4 Mathematical Sans-Serif Capital E
1D5A5 Mathematical Sans-Serif Capital F
1D5A6 Mathematical Sans-Serif Capital G
1D5A7 Mathematical Sans-Serif Capital H
1D5A8 Mathematical Sans-Serif Capital I
1D5A9 Mathematical Sans-Serif Capital J
1D5AA Mathematical Sans-Serif Capital K
1D5AB Mathematical Sans-Serif Capital L
1D5AC Mathematical Sans-Serif Capital M
1D5AD Mathematical Sans-Serif Capital N
1D5AE Mathematical Sans-Serif Capital O
1D5AF Mathematical Sans-Serif Capital P
1D5B0 Mathematical Sans-Serif Capital Q
1D5B1 Mathematical Sans-Serif Capital R
1D5B2 Mathematical Sans-Serif Capital S
1D5B3 Mathematical Sans-Serif Capital T
1D5B4 Mathematical Sans-Serif Capital U
1D5B5 Mathematical Sans-Serif Capital V
1D5B6 Mathematical Sans-Serif Capital W
1D5B7 Mathematical Sans-Serif Capital X
1D5B8 Mathematical Sans-Serif Capital Y
1D5B9 Mathematical Sans-Serif Capital Z
1D5BA Mathematical Sans-Serif Small A
1D5BB Mathematical Sans-Serif Small B
1D5BC Mathematical Sans-Serif Small C
1D5BD Mathematical Sans-Serif Small D
1D5BE Mathematical Sans-Serif Small E
1D5BF Mathematical Sans-Serif Small F
1D5C0 Mathematical Sans-Serif Small G
1D5C1 Mathematical Sans-Serif Small H
1D5C2 Mathematical Sans-Serif Small I
1D5C3 Mathematical Sans-Serif Small J
1D5C4 Mathematical Sans-Serif Small K
1D5C5 Mathematical Sans-Serif Small L
1D5C6 Mathematical Sans-Serif Small M
1D5C7 Mathematical Sans-Serif Small N
1D5C8 Mathematical Sans-Serif Small O
1D5C9 Mathematical Sans-Serif Small P
1D5CA Mathematical Sans-Serif Small Q
1D5CB Mathematical Sans-Serif Small R
1D5CC Mathematical Sans-Serif Small S
1D5CD Mathematical Sans-Serif Small T
1D5CE Mathematical Sans-Serif Small U
1D5CF Mathematical Sans-Serif Small V
1D5D0 Mathematical Sans-Serif Small W
1D5D1 Mathematical Sans-Serif Small X
1D5D2 Mathematical Sans-Serif Small Y
1D5D3 Mathematical Sans-Serif Small Z
1D5D4 Mathematical Sans-Serif Bold Capital A
1D5D5 Mathematical Sans-Serif Bold Capital B
1D5D6 Mathematical Sans-Serif Bold Capital C
1D5D7 Mathematical Sans-Serif Bold Capital D
1D5D8 Mathematical Sans-Serif Bold Capital E
1D5D9 Mathematical Sans-Serif Bold Capital F
1D5DA Mathematical Sans-Serif Bold Capital G
1D5DB Mathematical Sans-Serif Bold Capital H
1D5DC Mathematical Sans-Serif Bold Capital I
1D5DD Mathematical Sans-Serif Bold Capital J
1D5DE Mathematical Sans-Serif Bold Capital K
1D5DF Mathematical Sans-Serif Bold Capital L
1D5E0 Mathematical Sans-Serif Bold Capital M
1D5E1 Mathematical Sans-Serif Bold Capital N
1D5E2 Mathematical Sans-Serif Bold Capital O
1D5E3 Mathematical Sans-Serif Bold Capital P
1D5E4 Mathematical Sans-Serif Bold Capital Q
1D5E5 Mathematical Sans-Serif Bold Capital R
1D5E6 Mathematical Sans-Serif Bold Capital S
1D5E7 Mathematical Sans-Serif Bold Capital T
1D5E8 Mathematical Sans-Serif Bold Capital U
1D5E9 Mathematical Sans-Serif Bold Capital V
1D5EA Mathematical Sans-Serif Bold Capital W
1D5EB Mathematical Sans-Serif Bold Capital X
1D5EC Mathematical Sans-Serif Bold Capital Y
1D5ED Mathematical Sans-Serif Bold Capital Z
1D5EE Mathematical Sans-Serif Bold Small A
1D5EF Mathematical Sans-Serif Bold Small B
1D5F0 Mathematical Sans-Serif Bold Small C
1D5F1 Mathematical Sans-Serif Bold Small D
1D5F2 Mathematical Sans-Serif Bold Small E
1D5F3 Mathematical Sans-Serif Bold Small F
1D5F4 Mathematical Sans-Serif Bold Small G
1D5F5 Mathematical Sans-Serif Bold Small H
1D5F6 Mathematical Sans-Serif Bold Small I
1D5F7 Mathematical Sans-Serif Bold Small J
1D5F8 Mathematical Sans-Serif Bold Small K
1D5F9 Mathematical Sans-Serif Bold Small L
1D5FA Mathematical Sans-Serif Bold Small M
1D5FB Mathematical Sans-Serif Bold Small N
1D5FC Mathematical Sans-Serif Bold Small O
1D5FD Mathematical Sans-Serif Bold Small P
1D5FE Mathematical Sans-Serif Bold Small Q
1D5FF Mathematical Sans-Serif Bold Small R
1D600 Mathematical Sans-Serif Bold Small S
1D601 Mathematical Sans-Serif Bold Small T
1D602 Mathematical Sans-Serif Bold Small U
1D603 Mathematical Sans-Serif Bold Small V
1D604 Mathematical Sans-Serif Bold Small W
1D605 Mathematical Sans-Serif Bold Small X
1D606 Mathematical Sans-Serif Bold Small Y
1D607 Mathematical Sans-Serif Bold Small Z
1D608 Mathematical Sans-Serif Italic Capital A
1D609 Mathematical Sans-Serif Italic Capital B
1D60A Mathematical Sans-Serif Italic Capital C
1D60B Mathematical Sans-Serif Italic Capital D
1D60C Mathematical Sans-Serif Italic Capital E
1D60D Mathematical Sans-Serif Italic Capital F
1D60E Mathematical Sans-Serif Italic Capital G
1D60F Mathematical Sans-Serif Italic Capital H
1D610 Mathematical Sans-Serif Italic Capital I
1D611 Mathematical Sans-Serif Italic Capital J
1D612 Mathematical Sans-Serif Italic Capital K
1D613 Mathematical Sans-Serif Italic Capital L
1D614 Mathematical Sans-Serif Italic Capital M
1D615 Mathematical Sans-Serif Italic Capital N
1D616 Mathematical Sans-Serif Italic Capital O
1D617 Mathematical Sans-Serif Italic Capital P
1D618 Mathematical Sans-Serif Italic Capital Q
1D619 Mathematical Sans-Serif Italic Capital R
1D61A Mathematical Sans-Serif Italic Capital S
1D61B Mathematical Sans-Serif Italic Capital T
1D61C Mathematical Sans-Serif Italic Capital U
1D61D Mathematical Sans-Serif Italic Capital V
1D61E Mathematical Sans-Serif Italic Capital W
1D61F Mathematical Sans-Serif Italic Capital X
1D620 Mathematical Sans-Serif Italic Capital Y
1D621 Mathematical Sans-Serif Italic Capital Z
1D622 Mathematical Sans-Serif Italic Small A
1D623 Mathematical Sans-Serif Italic Small B
1D624 Mathematical Sans-Serif Italic Small C
1D625 Mathematical Sans-Serif Italic Small D
1D626 Mathematical Sans-Serif Italic Small E
1D627 Mathematical Sans-Serif Italic Small F
1D628 Mathematical Sans-Serif Italic Small G
1D629 Mathematical Sans-Serif Italic Small H
1D62A Mathematical Sans-Serif Italic Small I
1D62B Mathematical Sans-Serif Italic Small J
1D62C Mathematical Sans-Serif Italic Small K
1D62D Mathematical Sans-Serif Italic Small L
1D62E Mathematical Sans-Serif Italic Small M
1D62F Mathematical Sans-Serif Italic Small N
1D630 Mathematical Sans-Serif Italic Small O
1D631 Mathematical Sans-Serif Italic Small P
1D632 Mathematical Sans-Serif Italic Small Q
1D633 Mathematical Sans-Serif Italic Small R
1D634 Mathematical Sans-Serif Italic Small S
1D635 Mathematical Sans-Serif Italic Small T
1D636 Mathematical Sans-Serif Italic Small U
1D637 Mathematical Sans-Serif Italic Small V
1D638 Mathematical Sans-Serif Italic Small W
1D639 Mathematical Sans-Serif Italic Small X
1D63A Mathematical Sans-Serif Italic Small Y
1D63B Mathematical Sans-Serif Italic Small Z
1D63C Mathematical Sans-Serif Bold Italic Capital A
1D63D Mathematical Sans-Serif Bold Italic Capital B
1D63E Mathematical Sans-Serif Bold Italic Capital C
1D63F Mathematical Sans-Serif Bold Italic Capital D
1D640 Mathematical Sans-Serif Bold Italic Capital E
1D641 Mathematical Sans-Serif Bold Italic Capital F
1D642 Mathematical Sans-Serif Bold Italic Capital G
1D643 Mathematical Sans-Serif Bold Italic Capital H
1D644 Mathematical Sans-Serif Bold Italic Capital I
1D645 Mathematical Sans-Serif Bold Italic Capital J
1D646 Mathematical Sans-Serif Bold Italic Capital K
1D647 Mathematical Sans-Serif Bold Italic Capital L
1D648 Mathematical Sans-Serif Bold Italic Capital M
1D649 Mathematical Sans-Serif Bold Italic Capital N
1D64A Mathematical Sans-Serif Bold Italic Capital O
1D64B Mathematical Sans-Serif Bold Italic Capital P
1D64C Mathematical Sans-Serif Bold Italic Capital Q
1D64D Mathematical Sans-Serif Bold Italic Capital R
1D64E Mathematical Sans-Serif Bold Italic Capital S
1D64F Mathematical Sans-Serif Bold Italic Capital T
1D650 Mathematical Sans-Serif Bold Italic Capital U
1D651 Mathematical Sans-Serif Bold Italic Capital V
1D652 Mathematical Sans-Serif Bold Italic Capital W
1D653 Mathematical Sans-Serif Bold Italic Capital X
1D654 Mathematical Sans-Serif Bold Italic Capital Y
1D655 Mathematical Sans-Serif Bold Italic Capital Z
1D656 Mathematical Sans-Serif Bold Italic Small A
1D657 Mathematical Sans-Serif Bold Italic Small B
1D658 Mathematical Sans-Serif Bold Italic Small C
1D659 Mathematical Sans-Serif Bold Italic Small D
1D65A Mathematical Sans-Serif Bold Italic Small E
1D65B Mathematical Sans-Serif Bold Italic Small F
1D65C Mathematical Sans-Serif Bold Italic Small G
1D65D Mathematical Sans-Serif Bold Italic Small H
1D65E Mathematical Sans-Serif Bold Italic Small I
1D65F Mathematical Sans-Serif Bold Italic Small J
1D660 Mathematical Sans-Serif Bold Italic Small K
1D661 Mathematical Sans-Serif Bold Italic Small L
1D662 Mathematical Sans-Serif Bold Italic Small M
1D663 Mathematical Sans-Serif Bold Italic Small N
1D664 Mathematical Sans-Serif Bold Italic Small O
1D665 Mathematical Sans-Serif Bold Italic Small P
1D666 Mathematical Sans-Serif Bold Italic Small Q
1D667 Mathematical Sans-Serif Bold Italic Small R
1D668 Mathematical Sans-Serif Bold Italic Small S
1D669 Mathematical Sans-Serif Bold Italic Small T
1D66A Mathematical Sans-Serif Bold Italic Small U
1D66B Mathematical Sans-Serif Bold Italic Small V
1D66C Mathematical Sans-Serif Bold Italic Small W
1D66D Mathematical Sans-Serif Bold Italic Small X
1D66E Mathematical Sans-Serif Bold Italic Small Y
1D66F Mathematical Sans-Serif Bold Italic Small Z
1D670 Mathematical Monospace Capital A
1D671 Mathematical Monospace Capital B
1D672 Mathematical Monospace Capital C
1D673 Mathematical Monospace Capital D
1D674 Mathematical Monospace Capital E
1D675 Mathematical Monospace Capital F
1D676 Mathematical Monospace Capital G
1D677 Mathematical Monospace Capital H
1D678 Mathematical Monospace Capital I
1D679 Mathematical Monospace Capital J
1D67A Mathematical Monospace Capital K
1D67B Mathematical Monospace Capital L
1D67C Mathematical Monospace Capital M
1D67D Mathematical Monospace Capital N
1D67E Mathematical Monospace Capital O
1D67F Mathematical Monospace Capital P
1D680 Mathematical Monospace Capital Q
1D681 Mathematical Monospace Capital R
1D682 Mathematical Monospace Capital S
1D683 Mathematical Monospace Capital T
1D684 Mathematical Monospace Capital U
1D685 Mathematical Monospace Capital V
1D686 Mathematical Monospace Capital W
1D687 Mathematical Monospace Capital X
1D688 Mathematical Monospace Capital Y
1D689 Mathematical Monospace Capital Z
1D68A Mathematical Monospace Small A
1D68B Mathematical Monospace Small B
1D68C Mathematical Monospace Small C
1D68D Mathematical Monospace Small D
1D68E Mathematical Monospace Small E
1D68F Mathematical Monospace Small F
1D690 Mathematical Monospace Small G
1D691 Mathematical Monospace Small H
1D692 Mathematical Monospace Small I
1D693 Mathematical Monospace Small J
1D694 Mathematical Monospace Small K
1D695 Mathematical Monospace Small L
1D696 Mathematical Monospace Small M
1D697 Mathematical Monospace Small N
1D698 Mathematical Monospace Small O
1D699 Mathematical Monospace Small P
1D69A Mathematical Monospace Small Q
1D69B Mathematical Monospace Small R
1D69C Mathematical Monospace Small S
1D69D Mathematical Monospace Small T
1D69E Mathematical Monospace Small U
1D69F Mathematical Monospace Small V
1D6A0 Mathematical Monospace Small W
1D6A1 Mathematical Monospace Small X
1D6A2 Mathematical Monospace Small Y
1D6A3 Mathematical Monospace Small Z
1D6A4 Mathematical Italic Small Dotless I
1D6A5 Mathematical Italic Small Dotless J
1D6A8 Mathematical Bold Capital Alpha
1D6A9 Mathematical Bold Capital Beta
1D6AA Mathematical Bold Capital Gamma
1D6AB Mathematical Bold Capital Delta
1D6AC Mathematical Bold Capital Epsilon
1D6AD Mathematical Bold Capital Zeta
1D6AE Mathematical Bold Capital Eta
1D6AF Mathematical Bold Capital Theta
1D6B0 Mathematical Bold Capital Iota
1D6B1 Mathematical Bold Capital Kappa
1D6B2 Mathematical Bold Capital Lamda
1D6B3 Mathematical Bold Capital Mu
1D6B4 Mathematical Bold Capital Nu
1D6B5 Mathematical Bold Capital Xi
1D6B6 Mathematical Bold Capital Omicron
1D6B7 Mathematical Bold Capital Pi
1D6B8 Mathematical Bold Capital Rho
1D6B9 Mathematical Bold Capital Theta Symbol
1D6BA Mathematical Bold Capital Sigma
1D6BB Mathematical Bold Capital Tau
1D6BC Mathematical Bold Capital Upsilon
1D6BD Mathematical Bold Capital Phi
1D6BE Mathematical Bold Capital Chi
1D6BF Mathematical Bold Capital Psi
1D6C0 Mathematical Bold Capital Omega
1D6C1 Mathematical Bold Nabla
1D6C2 Mathematical Bold Small Alpha
1D6C3 Mathematical Bold Small Beta
1D6C4 Mathematical Bold Small Gamma
1D6C5 Mathematical Bold Small Delta
1D6C6 Mathematical Bold Small Epsilon
1D6C7 Mathematical Bold Small Zeta
1D6C8 Mathematical Bold Small Eta
1D6C9 Mathematical Bold Small Theta
1D6CA Mathematical Bold Small Iota
1D6CB Mathematical Bold Small Kappa
1D6CC Mathematical Bold Small Lamda
1D6CD Mathematical Bold Small Mu
1D6CE Mathematical Bold Small Nu
1D6CF Mathematical Bold Small Xi
1D6D0 Mathematical Bold Small Omicron
1D6D1 Mathematical Bold Small Pi
1D6D2 Mathematical Bold Small Rho
1D6D3 Mathematical Bold Small Final Sigma
1D6D4 Mathematical Bold Small Sigma
1D6D5 Mathematical Bold Small Tau
1D6D6 Mathematical Bold Small Upsilon
1D6D7 Mathematical Bold Small Phi
1D6D8 Mathematical Bold Small Chi
1D6D9 Mathematical Bold Small Psi
1D6DA Mathematical Bold Small Omega
1D6DB Mathematical Bold Partial Differential
1D6DC Mathematical Bold Epsilon Symbol
1D6DD Mathematical Bold Theta Symbol
1D6DE Mathematical Bold Kappa Symbol
1D6DF Mathematical Bold Phi Symbol
1D6E0 Mathematical Bold Rho Symbol
1D6E1 Mathematical Bold Pi Symbol
1D6E2 Mathematical Italic Capital Alpha
1D6E3 Mathematical Italic Capital Beta
1D6E4 Mathematical Italic Capital Gamma
1D6E5 Mathematical Italic Capital Delta
1D6E6 Mathematical Italic Capital Epsilon
1D6E7 Mathematical Italic Capital Zeta
1D6E8 Mathematical Italic Capital Eta
1D6E9 Mathematical Italic Capital Theta
1D6EA Mathematical Italic Capital Iota
1D6EB Mathematical Italic Capital Kappa
1D6EC Mathematical Italic Capital Lamda
1D6ED Mathematical Italic Capital Mu
1D6EE Mathematical Italic Capital Nu
1D6EF Mathematical Italic Capital Xi
1D6F0 Mathematical Italic Capital Omicron
1D6F1 Mathematical Italic Capital Pi
1D6F2 Mathematical Italic Capital Rho
1D6F3 Mathematical Italic Capital Theta Symbol
1D6F4 Mathematical Italic Capital Sigma
1D6F5 Mathematical Italic Capital Tau
1D6F6 Mathematical Italic Capital Upsilon
1D6F7 Mathematical Italic Capital Phi
1D6F8 Mathematical Italic Capital Chi
1D6F9 Mathematical Italic Capital Psi
1D6FA Mathematical Italic Capital Omega
1D6FB Mathematical Italic Nabla
1D6FC Mathematical Italic Small Alpha
1D6FD Mathematical Italic Small Beta
1D6FE Mathematical Italic Small Gamma
1D6FF Mathematical Italic Small Delta
1D700 Mathematical Italic Small Epsilon
1D701 Mathematical Italic Small Zeta
1D702 Mathematical Italic Small Eta
1D703 Mathematical Italic Small Theta
1D704 Mathematical Italic Small Iota
1D705 Mathematical Italic Small Kappa
1D706 Mathematical Italic Small Lamda
1D707 Mathematical Italic Small Mu
1D708 Mathematical Italic Small Nu
1D709 Mathematical Italic Small Xi
1D70A Mathematical Italic Small Omicron
1D70B Mathematical Italic Small Pi
1D70C Mathematical Italic Small Rho
1D70D Mathematical Italic Small Final Sigma
1D70E Mathematical Italic Small Sigma
1D70F Mathematical Italic Small Tau
1D710 Mathematical Italic Small Upsilon
1D711 Mathematical Italic Small Phi
1D712 Mathematical Italic Small Chi
1D713 Mathematical Italic Small Psi
1D714 Mathematical Italic Small Omega
1D715 Mathematical Italic Partial Differential
1D716 Mathematical Italic Epsilon Symbol
1D717 Mathematical Italic Theta Symbol
1D718 Mathematical Italic Kappa Symbol
1D719 Mathematical Italic Phi Symbol
1D71A Mathematical Italic Rho Symbol
1D71B Mathematical Italic Pi Symbol
1D71C Mathematical Bold Italic Capital Alpha
1D71D Mathematical Bold Italic Capital Beta
1D71E Mathematical Bold Italic Capital Gamma
1D71F Mathematical Bold Italic Capital Delta
1D720 Mathematical Bold Italic Capital Epsilon
1D721 Mathematical Bold Italic Capital Zeta
1D722 Mathematical Bold Italic Capital Eta
1D723 Mathematical Bold Italic Capital Theta
1D724 Mathematical Bold Italic Capital Iota
1D725 Mathematical Bold Italic Capital Kappa
1D726 Mathematical Bold Italic Capital Lamda
1D727 Mathematical Bold Italic Capital Mu
1D728 Mathematical Bold Italic Capital Nu
1D729 Mathematical Bold Italic Capital Xi
1D72A Mathematical Bold Italic Capital Omicron
1D72B Mathematical Bold Italic Capital Pi
1D72C Mathematical Bold Italic Capital Rho
1D72D Mathematical Bold Italic Capital Theta Symbol
1D72E Mathematical Bold Italic Capital Sigma
1D72F Mathematical Bold Italic Capital Tau
1D730 Mathematical Bold Italic Capital Upsilon
1D731 Mathematical Bold Italic Capital Phi
1D732 Mathematical Bold Italic Capital Chi
1D733 Mathematical Bold Italic Capital Psi
1D734 Mathematical Bold Italic Capital Omega
1D735 Mathematical Bold Italic Nabla
1D736 Mathematical Bold Italic Small Alpha
1D737 Mathematical Bold Italic Small Beta
1D738 Mathematical Bold Italic Small Gamma
1D739 Mathematical Bold Italic Small Delta
1D73A Mathematical Bold Italic Small Epsilon
1D73B Mathematical Bold Italic Small Zeta
1D73C Mathematical Bold Italic Small Eta
1D73D Mathematical Bold Italic Small Theta
1D73E Mathematical Bold Italic Small Iota
1D73F Mathematical Bold Italic Small Kappa
1D740 Mathematical Bold Italic Small Lamda
1D741 Mathematical Bold Italic Small Mu
1D742 Mathematical Bold Italic Small Nu
1D743 Mathematical Bold Italic Small Xi
1D744 Mathematical Bold Italic Small Omicron
1D745 Mathematical Bold Italic Small Pi
1D746 Mathematical Bold Italic Small Rho
1D747 Mathematical Bold Italic Small Final Sigma
1D748 Mathematical Bold Italic Small Sigma
1D749 Mathematical Bold Italic Small Tau
1D74A Mathematical Bold Italic Small Upsilon
1D74B Mathematical Bold Italic Small Phi
1D74C Mathematical Bold Italic Small Chi
1D74D Mathematical Bold Italic Small Psi
1D74E Mathematical Bold Italic Small Omega
1D74F Mathematical Bold Italic Partial Differential
1D750 Mathematical Bold Italic Epsilon Symbol
1D751 Mathematical Bold Italic Theta Symbol
1D752 Mathematical Bold Italic Kappa Symbol
1D753 Mathematical Bold Italic Phi Symbol
1D754 Mathematical Bold Italic Rho Symbol
1D755 Mathematical Bold Italic Pi Symbol
1D756 Mathematical Sans-Serif Bold Capital Alpha
1D757 Mathematical Sans-Serif Bold Capital Beta
1D758 Mathematical Sans-Serif Bold Capital Gamma
1D759 Mathematical Sans-Serif Bold Capital Delta
1D75A Mathematical Sans-Serif Bold Capital Epsilon
1D75B Mathematical Sans-Serif Bold Capital Zeta
1D75C Mathematical Sans-Serif Bold Capital Eta
1D75D Mathematical Sans-Serif Bold Capital Theta
1D75E Mathematical Sans-Serif Bold Capital Iota
1D75F Mathematical Sans-Serif Bold Capital Kappa
1D760 Mathematical Sans-Serif Bold Capital Lamda
1D761 Mathematical Sans-Serif Bold Capital Mu
1D762 Mathematical Sans-Serif Bold Capital Nu
1D763 Mathematical Sans-Serif Bold Capital Xi
1D764 Mathematical Sans-Serif Bold Capital Omicron
1D765 Mathematical Sans-Serif Bold Capital Pi
1D766 Mathematical Sans-Serif Bold Capital Rho
1D767 Mathematical Sans-Serif Bold Capital Theta Symbol
1D768 Mathematical Sans-Serif Bold Capital Sigma
1D769 Mathematical Sans-Serif Bold Capital Tau
1D76A Mathematical Sans-Serif Bold Capital Upsilon
1D76B Mathematical Sans-Serif Bold Capital Phi
1D76C Mathematical Sans-Serif Bold Capital Chi
1D76D Mathematical Sans-Serif Bold Capital Psi
1D76E Mathematical Sans-Serif Bold Capital Omega
1D76F Mathematical Sans-Serif Bold Nabla
1D770 Mathematical Sans-Serif Bold Small Alpha
1D771 Mathematical Sans-Serif Bold Small Beta
1D772 Mathematical Sans-Serif Bold Small Gamma
1D773 Mathematical Sans-Serif Bold Small Delta
1D774 Mathematical Sans-Serif Bold Small Epsilon
1D775 Mathematical Sans-Serif Bold Small Zeta
1D776 Mathematical Sans-Serif Bold Small Eta
1D777 Mathematical Sans-Serif Bold Small Theta
1D778 Mathematical Sans-Serif Bold Small Iota
1D779 Mathematical Sans-Serif Bold Small Kappa
1D77A Mathematical Sans-Serif Bold Small Lamda
1D77B Mathematical Sans-Serif Bold Small Mu
1D77C Mathematical Sans-Serif Bold Small Nu
1D77D Mathematical Sans-Serif Bold Small Xi
1D77E Mathematical Sans-Serif Bold Small Omicron
1D77F Mathematical Sans-Serif Bold Small Pi
1D780 Mathematical Sans-Serif Bold Small Rho
1D781 Mathematical Sans-Serif Bold Small Final Sigma
1D782 Mathematical Sans-Serif Bold Small Sigma
1D783 Mathematical Sans-Serif Bold Small Tau
1D784 Mathematical Sans-Serif Bold Small Upsilon
1D785 Mathematical Sans-Serif Bold Small Phi
1D786 Mathematical Sans-Serif Bold Small Chi
1D787 Mathematical Sans-Serif Bold Small Psi
1D788 Mathematical Sans-Serif Bold Small Omega
1D789 Mathematical Sans-Serif Bold Partial Differential
1D78A Mathematical Sans-Serif Bold Epsilon Symbol
1D78B Mathematical Sans-Serif Bold Theta Symbol
1D78C Mathematical Sans-Serif Bold Kappa Symbol
1D78D Mathematical Sans-Serif Bold Phi Symbol
1D78E Mathematical Sans-Serif Bold Rho Symbol
1D78F Mathematical Sans-Serif Bold Pi Symbol
1D790 Mathematical Sans-Serif Bold Italic Capital Alpha
1D791 Mathematical Sans-Serif Bold Italic Capital Beta
1D792 Mathematical Sans-Serif Bold Italic Capital Gamma
1D793 Mathematical Sans-Serif Bold Italic Capital Delta
1D794 Mathematical Sans-Serif Bold Italic Capital Epsilon
1D795 Mathematical Sans-Serif Bold Italic Capital Zeta
1D796 Mathematical Sans-Serif Bold Italic Capital Eta
1D797 Mathematical Sans-Serif Bold Italic Capital Theta
1D798 Mathematical Sans-Serif Bold Italic Capital Iota
1D799 Mathematical Sans-Serif Bold Italic Capital Kappa
1D79A Mathematical Sans-Serif Bold Italic Capital Lamda
1D79B Mathematical Sans-Serif Bold Italic Capital Mu
1D79C Mathematical Sans-Serif Bold Italic Capital Nu
1D79D Mathematical Sans-Serif Bold Italic Capital Xi
1D79E Mathematical Sans-Serif Bold Italic Capital Omicron
1D79F Mathematical Sans-Serif Bold Italic Capital Pi
1D7A0 Mathematical Sans-Serif Bold Italic Capital Rho
1D7A1 Mathematical Sans-Serif Bold Italic Capital Theta Symbol
1D7A2 Mathematical Sans-Serif Bold Italic Capital Sigma
1D7A3 Mathematical Sans-Serif Bold Italic Capital Tau
1D7A4 Mathematical Sans-Serif Bold Italic Capital Upsilon
1D7A5 Mathematical Sans-Serif Bold Italic Capital Phi
1D7A6 Mathematical Sans-Serif Bold Italic Capital Chi
1D7A7 Mathematical Sans-Serif Bold Italic Capital Psi
1D7A8 Mathematical Sans-Serif Bold Italic Capital Omega
1D7A9 Mathematical Sans-Serif Bold Italic Nabla
1D7AA Mathematical Sans-Serif Bold Italic Small Alpha
1D7AB Mathematical Sans-Serif Bold Italic Small Beta
1D7AC Mathematical Sans-Serif Bold Italic Small Gamma
1D7AD Mathematical Sans-Serif Bold Italic Small Delta
1D7AE Mathematical Sans-Serif Bold Italic Small Epsilon
1D7AF Mathematical Sans-Serif Bold Italic Small Zeta
1D7B0 Mathematical Sans-Serif Bold Italic Small Eta
1D7B1 Mathematical Sans-Serif Bold Italic Small Theta
1D7B2 Mathematical Sans-Serif Bold Italic Small Iota
1D7B3 Mathematical Sans-Serif Bold Italic Small Kappa
1D7B4 Mathematical Sans-Serif Bold Italic Small Lamda
1D7B5 Mathematical Sans-Serif Bold Italic Small Mu
1D7B6 Mathematical Sans-Serif Bold Italic Small Nu
1D7B7 Mathematical Sans-Serif Bold Italic Small Xi
1D7B8 Mathematical Sans-Serif Bold Italic Small Omicron
1D7B9 Mathematical Sans-Serif Bold Italic Small Pi
1D7BA Mathematical Sans-Serif Bold Italic Small Rho
1D7BB Mathematical Sans-Serif Bold Italic Small Final Sigma
1D7BC Mathematical Sans-Serif Bold Italic Small Sigma
1D7BD Mathematical Sans-Serif Bold Italic Small Tau
1D7BE Mathematical Sans-Serif Bold Italic Small Upsilon
1D7BF Mathematical Sans-Serif Bold Italic Small Phi
1D7C0 Mathematical Sans-Serif Bold Italic Small Chi
1D7C1 Mathematical Sans-Serif Bold Italic Small Psi
1D7C2 Mathematical Sans-Serif Bold Italic Small Omega
1D7C3 Mathematical Sans-Serif Bold Italic Partial Differential
1D7C4 Mathematical Sans-Serif Bold Italic Epsilon Symbol
1D7C5 Mathematical Sans-Serif Bold Italic Theta Symbol
1D7C6 Mathematical Sans-Serif Bold Italic Kappa Symbol
1D7C7 Mathematical Sans-Serif Bold Italic Phi Symbol
1D7C8 Mathematical Sans-Serif Bold Italic Rho Symbol
1D7C9 Mathematical Sans-Serif Bold Italic Pi Symbol
1D7CA Mathematical Bold Capital Digamma
1D7CB Mathematical Bold Small Digamma
1D7CE Mathematical Bold Digit Zero
1D7CF Mathematical Bold Digit One
1D7D0 Mathematical Bold Digit Two
1D7D1 Mathematical Bold Digit Three
1D7D2 Mathematical Bold Digit Four
1D7D3 Mathematical Bold Digit Five
1D7D4 Mathematical Bold Digit Six
1D7D5 Mathematical Bold Digit Seven
1D7D6 Mathematical Bold Digit Eight
1D7D7 Mathematical Bold Digit Nine
1D7D8 Mathematical Double-Struck Digit Zero
1D7D9 Mathematical Double-Struck Digit One
1D7DA Mathematical Double-Struck Digit Two
1D7DB Mathematical Double-Struck Digit Three
1D7DC Mathematical Double-Struck Digit Four
1D7DD Mathematical Double-Struck Digit Five
1D7DE Mathematical Double-Struck Digit Six
1D7DF Mathematical Double-Struck Digit Seven
1D7E0 Mathematical Double-Struck Digit Eight
1D7E1 Mathematical Double-Struck Digit Nine
1D7E2 Mathematical Sans-Serif Digit Zero
1D7E3 Mathematical Sans-Serif Digit One
1D7E4 Mathematical Sans-Serif Digit Two
1D7E5 Mathematical Sans-Serif Digit Three
1D7E6 Mathematical Sans-Serif Digit Four
1D7E7 Mathematical Sans-Serif Digit Five
1D7E8 Mathematical Sans-Serif Digit Six
1D7E9 Mathematical Sans-Serif Digit Seven
1D7EA Mathematical Sans-Serif Digit Eight
1D7EB Mathematical Sans-Serif Digit Nine
1D7EC Mathematical Sans-Serif Bold Digit Zero
1D7ED Mathematical Sans-Serif Bold Digit One
1D7EE Mathematical Sans-Serif Bold Digit Two
1D7EF Mathematical Sans-Serif Bold Digit Three
1D7F0 Mathematical Sans-Serif Bold Digit Four
1D7F1 Mathematical Sans-Serif Bold Digit Five
1D7F2 Mathematical Sans-Serif Bold Digit Six
1D7F3 Mathematical Sans-Serif Bold Digit Seven
1D7F4 Mathematical Sans-Serif Bold Digit Eight
1D7F5 Mathematical Sans-Serif Bold Digit Nine
1D7F6 Mathematical Monospace Digit Zero
1D7F7 Mathematical Monospace Digit One
1D7F8 Mathematical Monospace Digit Two
1D7F9 Mathematical Monospace Digit Three
1D7FA Mathematical Monospace Digit Four
1D7FB Mathematical Monospace Digit Five
1D7FC Mathematical Monospace Digit Six
1D7FD Mathematical Monospace Digit Seven
1D7FE Mathematical Monospace Digit Eight
1D7FF Mathematical Monospace Digit Nine
`,
	"Latin Extended-G": `
1DF00 Latin Small Letter Feng Digraph with Trill
1DF01 Latin Small Letter Reversed Script G
1DF02 Latin Letter Small Capital Turned G
1DF03 Latin Small Letter Reversed K
1DF04 Latin Letter Small Capital L with Belt
1DF05 Latin Small Letter Lezh with Retroflex Hook
1DF06 Latin Small Letter Turned Y with Belt
1DF07 Latin Small Letter Reversed Eng
1DF08 Latin Small Letter Turned R with Long Leg and Retroflex Hook
1DF09 Latin Small Letter T with Hook and Retroflex Hook
1DF0A Latin Letter Retroflex Click with Retroflex Hook
1DF0B Latin Small Letter Esh with Double Bar
1DF0C Latin Small Letter Esh with Double Bar and Curl
1DF0D Latin Small Letter Turned T with Curl
1DF0E Latin Letter Inverted Glottal Stop with Curl
1DF0F Latin Letter Stretched C with Curl
1DF10 Latin Letter Small Capital Turned K
1DF11 Latin Small Letter L with Fishhook
1DF12 Latin Small Letter Dezh Digraph with Palatal Hook
1DF13 Latin Small Letter L with Belt and Palatal Hook
1DF14 Latin Small Letter Eng with Palatal Hook
1DF15 Latin Small Letter Turned R with Palatal Hook
1DF16 Latin Small Letter R with Fishhook and Palatal Hook
1DF17 Latin Small Letter Tesh Digraph with Palatal Hook
1DF18 Latin Small Letter Ezh with Palatal Hook
1DF19 Latin Small Letter Dezh Digraph with Retroflex Hook
1DF1A Latin Small Letter I with Stroke and Retroflex Hook
1DF1B Latin Small Letter O with Retroflex Hook
1DF1C Latin Small Letter Tesh Digraph with Retroflex Hook
1DF1D Latin Small Letter C with Retroflex Hook
1DF1E Latin Small Letter S with Curl
`,
} as const;
