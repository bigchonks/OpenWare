/** The Unicode name of each character that the bundled fonts hold, a line each, after its code point in hex. The names are the standard's own, the same in every language. */
const NAMES = `
0020 Space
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
00A0 No-Break Space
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
00C0 Latin Capital Letter A With Grave
00C1 Latin Capital Letter A With Acute
00C2 Latin Capital Letter A With Circumflex
00C3 Latin Capital Letter A With Tilde
00C4 Latin Capital Letter A With Diaeresis
00C5 Latin Capital Letter A With Ring Above
00C6 Latin Capital Letter Ae
00C7 Latin Capital Letter C With Cedilla
00C8 Latin Capital Letter E With Grave
00C9 Latin Capital Letter E With Acute
00CA Latin Capital Letter E With Circumflex
00CB Latin Capital Letter E With Diaeresis
00CC Latin Capital Letter I With Grave
00CD Latin Capital Letter I With Acute
00CE Latin Capital Letter I With Circumflex
00CF Latin Capital Letter I With Diaeresis
00D0 Latin Capital Letter Eth
00D1 Latin Capital Letter N With Tilde
00D2 Latin Capital Letter O With Grave
00D3 Latin Capital Letter O With Acute
00D4 Latin Capital Letter O With Circumflex
00D5 Latin Capital Letter O With Tilde
00D6 Latin Capital Letter O With Diaeresis
00D7 Multiplication Sign
00D8 Latin Capital Letter O With Stroke
00D9 Latin Capital Letter U With Grave
00DA Latin Capital Letter U With Acute
00DB Latin Capital Letter U With Circumflex
00DC Latin Capital Letter U With Diaeresis
00DD Latin Capital Letter Y With Acute
00DE Latin Capital Letter Thorn
00DF Latin Small Letter Sharp S
00E0 Latin Small Letter A With Grave
00E1 Latin Small Letter A With Acute
00E2 Latin Small Letter A With Circumflex
00E3 Latin Small Letter A With Tilde
00E4 Latin Small Letter A With Diaeresis
00E5 Latin Small Letter A With Ring Above
00E6 Latin Small Letter Ae
00E7 Latin Small Letter C With Cedilla
00E8 Latin Small Letter E With Grave
00E9 Latin Small Letter E With Acute
00EA Latin Small Letter E With Circumflex
00EB Latin Small Letter E With Diaeresis
00EC Latin Small Letter I With Grave
00ED Latin Small Letter I With Acute
00EE Latin Small Letter I With Circumflex
00EF Latin Small Letter I With Diaeresis
00F0 Latin Small Letter Eth
00F1 Latin Small Letter N With Tilde
00F2 Latin Small Letter O With Grave
00F3 Latin Small Letter O With Acute
00F4 Latin Small Letter O With Circumflex
00F5 Latin Small Letter O With Tilde
00F6 Latin Small Letter O With Diaeresis
00F7 Division Sign
00F8 Latin Small Letter O With Stroke
00F9 Latin Small Letter U With Grave
00FA Latin Small Letter U With Acute
00FB Latin Small Letter U With Circumflex
00FC Latin Small Letter U With Diaeresis
00FD Latin Small Letter Y With Acute
00FE Latin Small Letter Thorn
00FF Latin Small Letter Y With Diaeresis
0100 Latin Capital Letter A With Macron
0101 Latin Small Letter A With Macron
0102 Latin Capital Letter A With Breve
0103 Latin Small Letter A With Breve
0104 Latin Capital Letter A With Ogonek
0105 Latin Small Letter A With Ogonek
0106 Latin Capital Letter C With Acute
0107 Latin Small Letter C With Acute
0108 Latin Capital Letter C With Circumflex
0109 Latin Small Letter C With Circumflex
010A Latin Capital Letter C With Dot Above
010B Latin Small Letter C With Dot Above
010C Latin Capital Letter C With Caron
010D Latin Small Letter C With Caron
010E Latin Capital Letter D With Caron
010F Latin Small Letter D With Caron
0110 Latin Capital Letter D With Stroke
0111 Latin Small Letter D With Stroke
0112 Latin Capital Letter E With Macron
0113 Latin Small Letter E With Macron
0114 Latin Capital Letter E With Breve
0115 Latin Small Letter E With Breve
0116 Latin Capital Letter E With Dot Above
0117 Latin Small Letter E With Dot Above
0118 Latin Capital Letter E With Ogonek
0119 Latin Small Letter E With Ogonek
011A Latin Capital Letter E With Caron
011B Latin Small Letter E With Caron
011C Latin Capital Letter G With Circumflex
011D Latin Small Letter G With Circumflex
011E Latin Capital Letter G With Breve
011F Latin Small Letter G With Breve
0120 Latin Capital Letter G With Dot Above
0121 Latin Small Letter G With Dot Above
0122 Latin Capital Letter G With Cedilla
0123 Latin Small Letter G With Cedilla
0124 Latin Capital Letter H With Circumflex
0125 Latin Small Letter H With Circumflex
0126 Latin Capital Letter H With Stroke
0127 Latin Small Letter H With Stroke
0128 Latin Capital Letter I With Tilde
0129 Latin Small Letter I With Tilde
012A Latin Capital Letter I With Macron
012B Latin Small Letter I With Macron
012C Latin Capital Letter I With Breve
012D Latin Small Letter I With Breve
012E Latin Capital Letter I With Ogonek
012F Latin Small Letter I With Ogonek
0130 Latin Capital Letter I With Dot Above
0131 Latin Small Letter Dotless I
0132 Latin Capital Ligature Ij
0133 Latin Small Ligature Ij
0134 Latin Capital Letter J With Circumflex
0135 Latin Small Letter J With Circumflex
0136 Latin Capital Letter K With Cedilla
0137 Latin Small Letter K With Cedilla
0138 Latin Small Letter Kra
0139 Latin Capital Letter L With Acute
013A Latin Small Letter L With Acute
013B Latin Capital Letter L With Cedilla
013C Latin Small Letter L With Cedilla
013D Latin Capital Letter L With Caron
013E Latin Small Letter L With Caron
013F Latin Capital Letter L With Middle Dot
0140 Latin Small Letter L With Middle Dot
0141 Latin Capital Letter L With Stroke
0142 Latin Small Letter L With Stroke
0143 Latin Capital Letter N With Acute
0144 Latin Small Letter N With Acute
0145 Latin Capital Letter N With Cedilla
0146 Latin Small Letter N With Cedilla
0147 Latin Capital Letter N With Caron
0148 Latin Small Letter N With Caron
0149 Latin Small Letter N Preceded By Apostrophe
014A Latin Capital Letter Eng
014B Latin Small Letter Eng
014C Latin Capital Letter O With Macron
014D Latin Small Letter O With Macron
014E Latin Capital Letter O With Breve
014F Latin Small Letter O With Breve
0150 Latin Capital Letter O With Double Acute
0151 Latin Small Letter O With Double Acute
0152 Latin Capital Ligature Oe
0153 Latin Small Ligature Oe
0154 Latin Capital Letter R With Acute
0155 Latin Small Letter R With Acute
0156 Latin Capital Letter R With Cedilla
0157 Latin Small Letter R With Cedilla
0158 Latin Capital Letter R With Caron
0159 Latin Small Letter R With Caron
015A Latin Capital Letter S With Acute
015B Latin Small Letter S With Acute
015C Latin Capital Letter S With Circumflex
015D Latin Small Letter S With Circumflex
015E Latin Capital Letter S With Cedilla
015F Latin Small Letter S With Cedilla
0160 Latin Capital Letter S With Caron
0161 Latin Small Letter S With Caron
0162 Latin Capital Letter T With Cedilla
0163 Latin Small Letter T With Cedilla
0164 Latin Capital Letter T With Caron
0165 Latin Small Letter T With Caron
0166 Latin Capital Letter T With Stroke
0167 Latin Small Letter T With Stroke
0168 Latin Capital Letter U With Tilde
0169 Latin Small Letter U With Tilde
016A Latin Capital Letter U With Macron
016B Latin Small Letter U With Macron
016C Latin Capital Letter U With Breve
016D Latin Small Letter U With Breve
016E Latin Capital Letter U With Ring Above
016F Latin Small Letter U With Ring Above
0170 Latin Capital Letter U With Double Acute
0171 Latin Small Letter U With Double Acute
0172 Latin Capital Letter U With Ogonek
0173 Latin Small Letter U With Ogonek
0174 Latin Capital Letter W With Circumflex
0175 Latin Small Letter W With Circumflex
0176 Latin Capital Letter Y With Circumflex
0177 Latin Small Letter Y With Circumflex
0178 Latin Capital Letter Y With Diaeresis
0179 Latin Capital Letter Z With Acute
017A Latin Small Letter Z With Acute
017B Latin Capital Letter Z With Dot Above
017C Latin Small Letter Z With Dot Above
017D Latin Capital Letter Z With Caron
017E Latin Small Letter Z With Caron
017F Latin Small Letter Long S
0180 Latin Small Letter B With Stroke
0181 Latin Capital Letter B With Hook
0182 Latin Capital Letter B With Topbar
0183 Latin Small Letter B With Topbar
0184 Latin Capital Letter Tone Six
0185 Latin Small Letter Tone Six
0186 Latin Capital Letter Open O
0187 Latin Capital Letter C With Hook
0188 Latin Small Letter C With Hook
0189 Latin Capital Letter African D
018A Latin Capital Letter D With Hook
018B Latin Capital Letter D With Topbar
018C Latin Small Letter D With Topbar
018D Latin Small Letter Turned Delta
018E Latin Capital Letter Reversed E
018F Latin Capital Letter Schwa
0190 Latin Capital Letter Open E
0191 Latin Capital Letter F With Hook
0192 Latin Small Letter F With Hook
0193 Latin Capital Letter G With Hook
0194 Latin Capital Letter Gamma
0195 Latin Small Letter Hv
0196 Latin Capital Letter Iota
0197 Latin Capital Letter I With Stroke
0198 Latin Capital Letter K With Hook
0199 Latin Small Letter K With Hook
019A Latin Small Letter L With Bar
019B Latin Small Letter Lambda With Stroke
019C Latin Capital Letter Turned M
019D Latin Capital Letter N With Left Hook
019E Latin Small Letter N With Long Right Leg
019F Latin Capital Letter O With Middle Tilde
01A0 Latin Capital Letter O With Horn
01A1 Latin Small Letter O With Horn
01A2 Latin Capital Letter Gha
01A3 Latin Small Letter Gha
01A4 Latin Capital Letter P With Hook
01A5 Latin Small Letter P With Hook
01A6 Latin Letter Yr
01A7 Latin Capital Letter Tone Two
01A8 Latin Small Letter Tone Two
01A9 Latin Capital Letter Esh
01AA Latin Letter Reversed Esh Loop
01AB Latin Small Letter T With Palatal Hook
01AC Latin Capital Letter T With Hook
01AD Latin Small Letter T With Hook
01AE Latin Capital Letter T With Retroflex Hook
01AF Latin Capital Letter U With Horn
01B0 Latin Small Letter U With Horn
01B1 Latin Capital Letter Upsilon
01B2 Latin Capital Letter V With Hook
01B3 Latin Capital Letter Y With Hook
01B4 Latin Small Letter Y With Hook
01B5 Latin Capital Letter Z With Stroke
01B6 Latin Small Letter Z With Stroke
01B7 Latin Capital Letter Ezh
01B8 Latin Capital Letter Ezh Reversed
01B9 Latin Small Letter Ezh Reversed
01BA Latin Small Letter Ezh With Tail
01BB Latin Letter Two With Stroke
01BC Latin Capital Letter Tone Five
01BD Latin Small Letter Tone Five
01BE Latin Letter Inverted Glottal Stop With Stroke
01BF Latin Letter Wynn
01C0 Latin Letter Dental Click
01C1 Latin Letter Lateral Click
01C2 Latin Letter Alveolar Click
01C3 Latin Letter Retroflex Click
01C4 Latin Capital Letter Dz With Caron
01C5 Latin Capital Letter D With Small Letter Z With Caron
01C6 Latin Small Letter Dz With Caron
01C7 Latin Capital Letter Lj
01C8 Latin Capital Letter L With Small Letter J
01C9 Latin Small Letter Lj
01CA Latin Capital Letter Nj
01CB Latin Capital Letter N With Small Letter J
01CC Latin Small Letter Nj
01CD Latin Capital Letter A With Caron
01CE Latin Small Letter A With Caron
01CF Latin Capital Letter I With Caron
01D0 Latin Small Letter I With Caron
01D1 Latin Capital Letter O With Caron
01D2 Latin Small Letter O With Caron
01D3 Latin Capital Letter U With Caron
01D4 Latin Small Letter U With Caron
01D5 Latin Capital Letter U With Diaeresis And Macron
01D6 Latin Small Letter U With Diaeresis And Macron
01D7 Latin Capital Letter U With Diaeresis And Acute
01D8 Latin Small Letter U With Diaeresis And Acute
01D9 Latin Capital Letter U With Diaeresis And Caron
01DA Latin Small Letter U With Diaeresis And Caron
01DB Latin Capital Letter U With Diaeresis And Grave
01DC Latin Small Letter U With Diaeresis And Grave
01DD Latin Small Letter Turned E
01DE Latin Capital Letter A With Diaeresis And Macron
01DF Latin Small Letter A With Diaeresis And Macron
01E0 Latin Capital Letter A With Dot Above And Macron
01E1 Latin Small Letter A With Dot Above And Macron
01E2 Latin Capital Letter Ae With Macron
01E3 Latin Small Letter Ae With Macron
01E4 Latin Capital Letter G With Stroke
01E5 Latin Small Letter G With Stroke
01E6 Latin Capital Letter G With Caron
01E7 Latin Small Letter G With Caron
01E8 Latin Capital Letter K With Caron
01E9 Latin Small Letter K With Caron
01EA Latin Capital Letter O With Ogonek
01EB Latin Small Letter O With Ogonek
01EC Latin Capital Letter O With Ogonek And Macron
01ED Latin Small Letter O With Ogonek And Macron
01EE Latin Capital Letter Ezh With Caron
01EF Latin Small Letter Ezh With Caron
01F0 Latin Small Letter J With Caron
01F1 Latin Capital Letter Dz
01F2 Latin Capital Letter D With Small Letter Z
01F3 Latin Small Letter Dz
01F4 Latin Capital Letter G With Acute
01F5 Latin Small Letter G With Acute
01F6 Latin Capital Letter Hwair
01F7 Latin Capital Letter Wynn
01F8 Latin Capital Letter N With Grave
01F9 Latin Small Letter N With Grave
01FA Latin Capital Letter A With Ring Above And Acute
01FB Latin Small Letter A With Ring Above And Acute
01FC Latin Capital Letter Ae With Acute
01FD Latin Small Letter Ae With Acute
01FE Latin Capital Letter O With Stroke And Acute
01FF Latin Small Letter O With Stroke And Acute
0200 Latin Capital Letter A With Double Grave
0201 Latin Small Letter A With Double Grave
0202 Latin Capital Letter A With Inverted Breve
0203 Latin Small Letter A With Inverted Breve
0204 Latin Capital Letter E With Double Grave
0205 Latin Small Letter E With Double Grave
0206 Latin Capital Letter E With Inverted Breve
0207 Latin Small Letter E With Inverted Breve
0208 Latin Capital Letter I With Double Grave
0209 Latin Small Letter I With Double Grave
020A Latin Capital Letter I With Inverted Breve
020B Latin Small Letter I With Inverted Breve
020C Latin Capital Letter O With Double Grave
020D Latin Small Letter O With Double Grave
020E Latin Capital Letter O With Inverted Breve
020F Latin Small Letter O With Inverted Breve
0210 Latin Capital Letter R With Double Grave
0211 Latin Small Letter R With Double Grave
0212 Latin Capital Letter R With Inverted Breve
0213 Latin Small Letter R With Inverted Breve
0214 Latin Capital Letter U With Double Grave
0215 Latin Small Letter U With Double Grave
0216 Latin Capital Letter U With Inverted Breve
0217 Latin Small Letter U With Inverted Breve
0218 Latin Capital Letter S With Comma Below
0219 Latin Small Letter S With Comma Below
021A Latin Capital Letter T With Comma Below
021B Latin Small Letter T With Comma Below
021C Latin Capital Letter Yogh
021D Latin Small Letter Yogh
021E Latin Capital Letter H With Caron
021F Latin Small Letter H With Caron
0220 Latin Capital Letter N With Long Right Leg
0221 Latin Small Letter D With Curl
0222 Latin Capital Letter Ou
0223 Latin Small Letter Ou
0224 Latin Capital Letter Z With Hook
0225 Latin Small Letter Z With Hook
0226 Latin Capital Letter A With Dot Above
0227 Latin Small Letter A With Dot Above
0228 Latin Capital Letter E With Cedilla
0229 Latin Small Letter E With Cedilla
022A Latin Capital Letter O With Diaeresis And Macron
022B Latin Small Letter O With Diaeresis And Macron
022C Latin Capital Letter O With Tilde And Macron
022D Latin Small Letter O With Tilde And Macron
022E Latin Capital Letter O With Dot Above
022F Latin Small Letter O With Dot Above
0230 Latin Capital Letter O With Dot Above And Macron
0231 Latin Small Letter O With Dot Above And Macron
0232 Latin Capital Letter Y With Macron
0233 Latin Small Letter Y With Macron
0234 Latin Small Letter L With Curl
0235 Latin Small Letter N With Curl
0236 Latin Small Letter T With Curl
0237 Latin Small Letter Dotless J
0238 Latin Small Letter Db Digraph
0239 Latin Small Letter Qp Digraph
023A Latin Capital Letter A With Stroke
023B Latin Capital Letter C With Stroke
023C Latin Small Letter C With Stroke
023D Latin Capital Letter L With Bar
023E Latin Capital Letter T With Diagonal Stroke
023F Latin Small Letter S With Swash Tail
0240 Latin Small Letter Z With Swash Tail
0241 Latin Capital Letter Glottal Stop
0242 Latin Small Letter Glottal Stop
0243 Latin Capital Letter B With Stroke
0244 Latin Capital Letter U Bar
0245 Latin Capital Letter Turned V
0246 Latin Capital Letter E With Stroke
0247 Latin Small Letter E With Stroke
0248 Latin Capital Letter J With Stroke
0249 Latin Small Letter J With Stroke
024A Latin Capital Letter Small Q With Hook Tail
024B Latin Small Letter Q With Hook Tail
024C Latin Capital Letter R With Stroke
024D Latin Small Letter R With Stroke
024E Latin Capital Letter Y With Stroke
024F Latin Small Letter Y With Stroke
0250 Latin Small Letter Turned A
0251 Latin Small Letter Alpha
0252 Latin Small Letter Turned Alpha
0253 Latin Small Letter B With Hook
0254 Latin Small Letter Open O
0255 Latin Small Letter C With Curl
0256 Latin Small Letter D With Tail
0257 Latin Small Letter D With Hook
0258 Latin Small Letter Reversed E
0259 Latin Small Letter Schwa
025A Latin Small Letter Schwa With Hook
025B Latin Small Letter Open E
025C Latin Small Letter Reversed Open E
025D Latin Small Letter Reversed Open E With Hook
025E Latin Small Letter Closed Reversed Open E
025F Latin Small Letter Dotless J With Stroke
0260 Latin Small Letter G With Hook
0261 Latin Small Letter Script G
0262 Latin Letter Small Capital G
0263 Latin Small Letter Gamma
0264 Latin Small Letter Rams Horn
0265 Latin Small Letter Turned H
0266 Latin Small Letter H With Hook
0267 Latin Small Letter Heng With Hook
0268 Latin Small Letter I With Stroke
0269 Latin Small Letter Iota
026A Latin Letter Small Capital I
026B Latin Small Letter L With Middle Tilde
026C Latin Small Letter L With Belt
026D Latin Small Letter L With Retroflex Hook
026E Latin Small Letter Lezh
026F Latin Small Letter Turned M
0270 Latin Small Letter Turned M With Long Leg
0271 Latin Small Letter M With Hook
0272 Latin Small Letter N With Left Hook
0273 Latin Small Letter N With Retroflex Hook
0274 Latin Letter Small Capital N
0275 Latin Small Letter Barred O
0276 Latin Letter Small Capital Oe
0277 Latin Small Letter Closed Omega
0278 Latin Small Letter Phi
0279 Latin Small Letter Turned R
027A Latin Small Letter Turned R With Long Leg
027B Latin Small Letter Turned R With Hook
027C Latin Small Letter R With Long Leg
027D Latin Small Letter R With Tail
027E Latin Small Letter R With Fishhook
027F Latin Small Letter Reversed R With Fishhook
0280 Latin Letter Small Capital R
0281 Latin Letter Small Capital Inverted R
0282 Latin Small Letter S With Hook
0283 Latin Small Letter Esh
0284 Latin Small Letter Dotless J With Stroke And Hook
0285 Latin Small Letter Squat Reversed Esh
0286 Latin Small Letter Esh With Curl
0287 Latin Small Letter Turned T
0288 Latin Small Letter T With Retroflex Hook
0289 Latin Small Letter U Bar
028A Latin Small Letter Upsilon
028B Latin Small Letter V With Hook
028C Latin Small Letter Turned V
028D Latin Small Letter Turned W
028E Latin Small Letter Turned Y
028F Latin Letter Small Capital Y
0290 Latin Small Letter Z With Retroflex Hook
0291 Latin Small Letter Z With Curl
0292 Latin Small Letter Ezh
0293 Latin Small Letter Ezh With Curl
0294 Latin Letter Glottal Stop
0295 Latin Letter Pharyngeal Voiced Fricative
0296 Latin Letter Inverted Glottal Stop
0297 Latin Letter Stretched C
0298 Latin Letter Bilabial Click
0299 Latin Letter Small Capital B
029A Latin Small Letter Closed Open E
029B Latin Letter Small Capital G With Hook
029C Latin Letter Small Capital H
029D Latin Small Letter J With Crossed-Tail
029E Latin Small Letter Turned K
029F Latin Letter Small Capital L
02A0 Latin Small Letter Q With Hook
02A1 Latin Letter Glottal Stop With Stroke
02A2 Latin Letter Reversed Glottal Stop With Stroke
02A3 Latin Small Letter Dz Digraph
02A4 Latin Small Letter Dezh Digraph
02A5 Latin Small Letter Dz Digraph With Curl
02A6 Latin Small Letter Ts Digraph
02A7 Latin Small Letter Tesh Digraph
02A8 Latin Small Letter Tc Digraph With Curl
02A9 Latin Small Letter Feng Digraph
02AA Latin Small Letter Ls Digraph
02AB Latin Small Letter Lz Digraph
02AC Latin Letter Bilabial Percussive
02AD Latin Letter Bidental Percussive
02AE Latin Small Letter Turned H With Fishhook
02AF Latin Small Letter Turned H With Fishhook And Tail
02B0 Modifier Letter Small H
02B1 Modifier Letter Small H With Hook
02B2 Modifier Letter Small J
02B3 Modifier Letter Small R
02B4 Modifier Letter Small Turned R
02B5 Modifier Letter Small Turned R With Hook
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
0300 Combining Grave Accent
0301 Combining Acute Accent
0302 Combining Circumflex Accent
0303 Combining Tilde
0304 Combining Macron
0305 Combining Overline
0306 Combining Breve
0307 Combining Dot Above
0308 Combining Diaeresis
0309 Combining Hook Above
030A Combining Ring Above
030B Combining Double Acute Accent
030C Combining Caron
030D Combining Vertical Line Above
030E Combining Double Vertical Line Above
030F Combining Double Grave Accent
0310 Combining Candrabindu
0311 Combining Inverted Breve
0312 Combining Turned Comma Above
0313 Combining Comma Above
0314 Combining Reversed Comma Above
0315 Combining Comma Above Right
0316 Combining Grave Accent Below
0317 Combining Acute Accent Below
0318 Combining Left Tack Below
0319 Combining Right Tack Below
031A Combining Left Angle Above
031B Combining Horn
031C Combining Left Half Ring Below
031D Combining Up Tack Below
031E Combining Down Tack Below
031F Combining Plus Sign Below
0320 Combining Minus Sign Below
0321 Combining Palatalized Hook Below
0322 Combining Retroflex Hook Below
0323 Combining Dot Below
0324 Combining Diaeresis Below
0325 Combining Ring Below
0326 Combining Comma Below
0327 Combining Cedilla
0328 Combining Ogonek
0329 Combining Vertical Line Below
032A Combining Bridge Below
032B Combining Inverted Double Arch Below
032C Combining Caron Below
032D Combining Circumflex Accent Below
032E Combining Breve Below
032F Combining Inverted Breve Below
0330 Combining Tilde Below
0331 Combining Macron Below
0332 Combining Low Line
0333 Combining Double Low Line
0334 Combining Tilde Overlay
0335 Combining Short Stroke Overlay
0336 Combining Long Stroke Overlay
0337 Combining Short Solidus Overlay
0338 Combining Long Solidus Overlay
0339 Combining Right Half Ring Below
033A Combining Inverted Bridge Below
033B Combining Square Below
033C Combining Seagull Below
033D Combining X Above
033E Combining Vertical Tilde
033F Combining Double Overline
0340 Combining Grave Tone Mark
0341 Combining Acute Tone Mark
0342 Combining Greek Perispomeni
0343 Combining Greek Koronis
0344 Combining Greek Dialytika Tonos
0345 Combining Greek Ypogegrammeni
0346 Combining Bridge Above
0347 Combining Equals Sign Below
0348 Combining Double Vertical Line Below
0349 Combining Left Angle Below
034A Combining Not Tilde Above
034B Combining Homothetic Above
034C Combining Almost Equal To Above
034D Combining Left Right Arrow Below
034E Combining Upwards Arrow Below
034F Combining Grapheme Joiner
0350 Combining Right Arrowhead Above
0351 Combining Left Half Ring Above
0352 Combining Fermata
0353 Combining X Below
0354 Combining Left Arrowhead Below
0355 Combining Right Arrowhead Below
0356 Combining Right Arrowhead And Up Arrowhead Below
0357 Combining Right Half Ring Above
0358 Combining Dot Above Right
0359 Combining Asterisk Below
035A Combining Double Ring Below
035B Combining Zigzag Above
035C Combining Double Breve Below
035D Combining Double Breve
035E Combining Double Macron
035F Combining Double Macron Below
0360 Combining Double Tilde
0361 Combining Double Inverted Breve
0362 Combining Double Rightwards Arrow Below
0363 Combining Latin Small Letter A
0364 Combining Latin Small Letter E
0365 Combining Latin Small Letter I
0366 Combining Latin Small Letter O
0367 Combining Latin Small Letter U
0368 Combining Latin Small Letter C
0369 Combining Latin Small Letter D
036A Combining Latin Small Letter H
036B Combining Latin Small Letter M
036C Combining Latin Small Letter R
036D Combining Latin Small Letter T
036E Combining Latin Small Letter V
036F Combining Latin Small Letter X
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
0386 Greek Capital Letter Alpha With Tonos
0387 Greek Ano Teleia
0388 Greek Capital Letter Epsilon With Tonos
0389 Greek Capital Letter Eta With Tonos
038A Greek Capital Letter Iota With Tonos
038C Greek Capital Letter Omicron With Tonos
038E Greek Capital Letter Upsilon With Tonos
038F Greek Capital Letter Omega With Tonos
0390 Greek Small Letter Iota With Dialytika And Tonos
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
03AA Greek Capital Letter Iota With Dialytika
03AB Greek Capital Letter Upsilon With Dialytika
03AC Greek Small Letter Alpha With Tonos
03AD Greek Small Letter Epsilon With Tonos
03AE Greek Small Letter Eta With Tonos
03AF Greek Small Letter Iota With Tonos
03B0 Greek Small Letter Upsilon With Dialytika And Tonos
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
03CA Greek Small Letter Iota With Dialytika
03CB Greek Small Letter Upsilon With Dialytika
03CC Greek Small Letter Omicron With Tonos
03CD Greek Small Letter Upsilon With Tonos
03CE Greek Small Letter Omega With Tonos
03CF Greek Capital Kai Symbol
03D0 Greek Beta Symbol
03D1 Greek Theta Symbol
03D2 Greek Upsilon With Hook Symbol
03D3 Greek Upsilon With Acute And Hook Symbol
03D4 Greek Upsilon With Diaeresis And Hook Symbol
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
03FC Greek Rho With Stroke Symbol
03FD Greek Capital Reversed Lunate Sigma Symbol
03FE Greek Capital Dotted Lunate Sigma Symbol
03FF Greek Capital Reversed Dotted Lunate Sigma Symbol
0400 Cyrillic Capital Letter Ie With Grave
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
040D Cyrillic Capital Letter I With Grave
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
0450 Cyrillic Small Letter Ie With Grave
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
045D Cyrillic Small Letter I With Grave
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
0476 Cyrillic Capital Letter Izhitsa With Double Grave Accent
0477 Cyrillic Small Letter Izhitsa With Double Grave Accent
0478 Cyrillic Capital Letter Uk
0479 Cyrillic Small Letter Uk
047A Cyrillic Capital Letter Round Omega
047B Cyrillic Small Letter Round Omega
047C Cyrillic Capital Letter Omega With Titlo
047D Cyrillic Small Letter Omega With Titlo
047E Cyrillic Capital Letter Ot
047F Cyrillic Small Letter Ot
0480 Cyrillic Capital Letter Koppa
0481 Cyrillic Small Letter Koppa
0482 Cyrillic Thousands Sign
0483 Combining Cyrillic Titlo
0484 Combining Cyrillic Palatalization
0485 Combining Cyrillic Dasia Pneumata
0486 Combining Cyrillic Psili Pneumata
0487 Combining Cyrillic Pokrytie
0488 Combining Cyrillic Hundred Thousands Sign
0489 Combining Cyrillic Millions Sign
048A Cyrillic Capital Letter Short I With Tail
048B Cyrillic Small Letter Short I With Tail
048C Cyrillic Capital Letter Semisoft Sign
048D Cyrillic Small Letter Semisoft Sign
048E Cyrillic Capital Letter Er With Tick
048F Cyrillic Small Letter Er With Tick
0490 Cyrillic Capital Letter Ghe With Upturn
0491 Cyrillic Small Letter Ghe With Upturn
0492 Cyrillic Capital Letter Ghe With Stroke
0493 Cyrillic Small Letter Ghe With Stroke
0494 Cyrillic Capital Letter Ghe With Middle Hook
0495 Cyrillic Small Letter Ghe With Middle Hook
0496 Cyrillic Capital Letter Zhe With Descender
0497 Cyrillic Small Letter Zhe With Descender
0498 Cyrillic Capital Letter Ze With Descender
0499 Cyrillic Small Letter Ze With Descender
049A Cyrillic Capital Letter Ka With Descender
049B Cyrillic Small Letter Ka With Descender
049C Cyrillic Capital Letter Ka With Vertical Stroke
049D Cyrillic Small Letter Ka With Vertical Stroke
049E Cyrillic Capital Letter Ka With Stroke
049F Cyrillic Small Letter Ka With Stroke
04A0 Cyrillic Capital Letter Bashkir Ka
04A1 Cyrillic Small Letter Bashkir Ka
04A2 Cyrillic Capital Letter En With Descender
04A3 Cyrillic Small Letter En With Descender
04A4 Cyrillic Capital Ligature En Ghe
04A5 Cyrillic Small Ligature En Ghe
04A6 Cyrillic Capital Letter Pe With Middle Hook
04A7 Cyrillic Small Letter Pe With Middle Hook
04A8 Cyrillic Capital Letter Abkhasian Ha
04A9 Cyrillic Small Letter Abkhasian Ha
04AA Cyrillic Capital Letter Es With Descender
04AB Cyrillic Small Letter Es With Descender
04AC Cyrillic Capital Letter Te With Descender
04AD Cyrillic Small Letter Te With Descender
04AE Cyrillic Capital Letter Straight U
04AF Cyrillic Small Letter Straight U
04B0 Cyrillic Capital Letter Straight U With Stroke
04B1 Cyrillic Small Letter Straight U With Stroke
04B2 Cyrillic Capital Letter Ha With Descender
04B3 Cyrillic Small Letter Ha With Descender
04B4 Cyrillic Capital Ligature Te Tse
04B5 Cyrillic Small Ligature Te Tse
04B6 Cyrillic Capital Letter Che With Descender
04B7 Cyrillic Small Letter Che With Descender
04B8 Cyrillic Capital Letter Che With Vertical Stroke
04B9 Cyrillic Small Letter Che With Vertical Stroke
04BA Cyrillic Capital Letter Shha
04BB Cyrillic Small Letter Shha
04BC Cyrillic Capital Letter Abkhasian Che
04BD Cyrillic Small Letter Abkhasian Che
04BE Cyrillic Capital Letter Abkhasian Che With Descender
04BF Cyrillic Small Letter Abkhasian Che With Descender
04C0 Cyrillic Letter Palochka
04C1 Cyrillic Capital Letter Zhe With Breve
04C2 Cyrillic Small Letter Zhe With Breve
04C3 Cyrillic Capital Letter Ka With Hook
04C4 Cyrillic Small Letter Ka With Hook
04C5 Cyrillic Capital Letter El With Tail
04C6 Cyrillic Small Letter El With Tail
04C7 Cyrillic Capital Letter En With Hook
04C8 Cyrillic Small Letter En With Hook
04C9 Cyrillic Capital Letter En With Tail
04CA Cyrillic Small Letter En With Tail
04CB Cyrillic Capital Letter Khakassian Che
04CC Cyrillic Small Letter Khakassian Che
04CD Cyrillic Capital Letter Em With Tail
04CE Cyrillic Small Letter Em With Tail
04CF Cyrillic Small Letter Palochka
04D0 Cyrillic Capital Letter A With Breve
04D1 Cyrillic Small Letter A With Breve
04D2 Cyrillic Capital Letter A With Diaeresis
04D3 Cyrillic Small Letter A With Diaeresis
04D4 Cyrillic Capital Ligature A Ie
04D5 Cyrillic Small Ligature A Ie
04D6 Cyrillic Capital Letter Ie With Breve
04D7 Cyrillic Small Letter Ie With Breve
04D8 Cyrillic Capital Letter Schwa
04D9 Cyrillic Small Letter Schwa
04DA Cyrillic Capital Letter Schwa With Diaeresis
04DB Cyrillic Small Letter Schwa With Diaeresis
04DC Cyrillic Capital Letter Zhe With Diaeresis
04DD Cyrillic Small Letter Zhe With Diaeresis
04DE Cyrillic Capital Letter Ze With Diaeresis
04DF Cyrillic Small Letter Ze With Diaeresis
04E0 Cyrillic Capital Letter Abkhasian Dze
04E1 Cyrillic Small Letter Abkhasian Dze
04E2 Cyrillic Capital Letter I With Macron
04E3 Cyrillic Small Letter I With Macron
04E4 Cyrillic Capital Letter I With Diaeresis
04E5 Cyrillic Small Letter I With Diaeresis
04E6 Cyrillic Capital Letter O With Diaeresis
04E7 Cyrillic Small Letter O With Diaeresis
04E8 Cyrillic Capital Letter Barred O
04E9 Cyrillic Small Letter Barred O
04EA Cyrillic Capital Letter Barred O With Diaeresis
04EB Cyrillic Small Letter Barred O With Diaeresis
04EC Cyrillic Capital Letter E With Diaeresis
04ED Cyrillic Small Letter E With Diaeresis
04EE Cyrillic Capital Letter U With Macron
04EF Cyrillic Small Letter U With Macron
04F0 Cyrillic Capital Letter U With Diaeresis
04F1 Cyrillic Small Letter U With Diaeresis
04F2 Cyrillic Capital Letter U With Double Acute
04F3 Cyrillic Small Letter U With Double Acute
04F4 Cyrillic Capital Letter Che With Diaeresis
04F5 Cyrillic Small Letter Che With Diaeresis
04F6 Cyrillic Capital Letter Ghe With Descender
04F7 Cyrillic Small Letter Ghe With Descender
04F8 Cyrillic Capital Letter Yeru With Diaeresis
04F9 Cyrillic Small Letter Yeru With Diaeresis
04FA Cyrillic Capital Letter Ghe With Stroke And Hook
04FB Cyrillic Small Letter Ghe With Stroke And Hook
04FC Cyrillic Capital Letter Ha With Hook
04FD Cyrillic Small Letter Ha With Hook
04FE Cyrillic Capital Letter Ha With Stroke
04FF Cyrillic Small Letter Ha With Stroke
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
0512 Cyrillic Capital Letter El With Hook
0513 Cyrillic Small Letter El With Hook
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
0520 Cyrillic Capital Letter El With Middle Hook
0521 Cyrillic Small Letter El With Middle Hook
0522 Cyrillic Capital Letter En With Middle Hook
0523 Cyrillic Small Letter En With Middle Hook
0524 Cyrillic Capital Letter Pe With Descender
0525 Cyrillic Small Letter Pe With Descender
0526 Cyrillic Capital Letter Shha With Descender
0527 Cyrillic Small Letter Shha With Descender
0528 Cyrillic Capital Letter En With Left Hook
0529 Cyrillic Small Letter En With Left Hook
052A Cyrillic Capital Letter Dzzhe
052B Cyrillic Small Letter Dzzhe
052C Cyrillic Capital Letter Dche
052D Cyrillic Small Letter Dche
052E Cyrillic Capital Letter El With Descender
052F Cyrillic Small Letter El With Descender
058F Armenian Dram Sign
0591 Hebrew Accent Etnahta
0592 Hebrew Accent Segol
0593 Hebrew Accent Shalshelet
0594 Hebrew Accent Zaqef Qatan
0595 Hebrew Accent Zaqef Gadol
0596 Hebrew Accent Tipeha
0597 Hebrew Accent Revia
0598 Hebrew Accent Zarqa
0599 Hebrew Accent Pashta
059A Hebrew Accent Yetiv
059B Hebrew Accent Tevir
059C Hebrew Accent Geresh
059D Hebrew Accent Geresh Muqdam
059E Hebrew Accent Gershayim
059F Hebrew Accent Qarney Para
05A0 Hebrew Accent Telisha Gedola
05A1 Hebrew Accent Pazer
05A2 Hebrew Accent Atnah Hafukh
05A3 Hebrew Accent Munah
05A4 Hebrew Accent Mahapakh
05A5 Hebrew Accent Merkha
05A6 Hebrew Accent Merkha Kefula
05A7 Hebrew Accent Darga
05A8 Hebrew Accent Qadma
05A9 Hebrew Accent Telisha Qetana
05AA Hebrew Accent Yerah Ben Yomo
05AB Hebrew Accent Ole
05AC Hebrew Accent Iluy
05AD Hebrew Accent Dehi
05AE Hebrew Accent Zinor
05AF Hebrew Mark Masora Circle
05B0 Hebrew Point Sheva
05B1 Hebrew Point Hataf Segol
05B2 Hebrew Point Hataf Patah
05B3 Hebrew Point Hataf Qamats
05B4 Hebrew Point Hiriq
05B5 Hebrew Point Tsere
05B6 Hebrew Point Segol
05B7 Hebrew Point Patah
05B8 Hebrew Point Qamats
05B9 Hebrew Point Holam
05BA Hebrew Point Holam Haser For Vav
05BB Hebrew Point Qubuts
05BC Hebrew Point Dagesh Or Mapiq
05BD Hebrew Point Meteg
05BE Hebrew Punctuation Maqaf
05BF Hebrew Point Rafe
05C0 Hebrew Punctuation Paseq
05C1 Hebrew Point Shin Dot
05C2 Hebrew Point Sin Dot
05C3 Hebrew Punctuation Sof Pasuq
05C4 Hebrew Mark Upper Dot
05C5 Hebrew Mark Lower Dot
05C6 Hebrew Punctuation Nun Hafukha
05C7 Hebrew Point Qamats Qatan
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
0900 Devanagari Sign Inverted Candrabindu
0901 Devanagari Sign Candrabindu
0902 Devanagari Sign Anusvara
0903 Devanagari Sign Visarga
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
093A Devanagari Vowel Sign Oe
093B Devanagari Vowel Sign Ooe
093C Devanagari Sign Nukta
093D Devanagari Sign Avagraha
093E Devanagari Vowel Sign Aa
093F Devanagari Vowel Sign I
0940 Devanagari Vowel Sign Ii
0941 Devanagari Vowel Sign U
0942 Devanagari Vowel Sign Uu
0943 Devanagari Vowel Sign Vocalic R
0944 Devanagari Vowel Sign Vocalic Rr
0945 Devanagari Vowel Sign Candra E
0946 Devanagari Vowel Sign Short E
0947 Devanagari Vowel Sign E
0948 Devanagari Vowel Sign Ai
0949 Devanagari Vowel Sign Candra O
094A Devanagari Vowel Sign Short O
094B Devanagari Vowel Sign O
094C Devanagari Vowel Sign Au
094D Devanagari Sign Virama
094E Devanagari Vowel Sign Prishthamatra E
094F Devanagari Vowel Sign Aw
0950 Devanagari Om
0951 Devanagari Stress Sign Udatta
0952 Devanagari Stress Sign Anudatta
0953 Devanagari Grave Accent
0954 Devanagari Acute Accent
0955 Devanagari Vowel Sign Candra Long E
0956 Devanagari Vowel Sign Ue
0957 Devanagari Vowel Sign Uue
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
0962 Devanagari Vowel Sign Vocalic L
0963 Devanagari Vowel Sign Vocalic Ll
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
0E3F Thai Currency Symbol Baht
10FB Georgian Paragraph Separator
1AB0 Combining Doubled Circumflex Accent
1AB1 Combining Diaeresis-Ring
1AB2 Combining Infinity
1AB3 Combining Downwards Arrow
1AB4 Combining Triple Dot
1AB5 Combining X-X Below
1AB6 Combining Wiggly Line Below
1AB7 Combining Open Mark Below
1AB8 Combining Double Open Mark Below
1AB9 Combining Light Centralization Stroke Below
1ABA Combining Strong Centralization Stroke Below
1ABB Combining Parentheses Above
1ABC Combining Double Parentheses Above
1ABD Combining Parentheses Below
1ABE Combining Parentheses Overlay
1ABF Combining Latin Small Letter W Below
1AC0 Combining Latin Small Letter Turned W Below
1AC5 Combining Square Brackets Above
1AC7 Combining Inverted Double Arch Above
1AC8 Combining Plus Sign Above
1AC9 Combining Double Plus Sign Above
1ACA Combining Double Plus Sign Below
1ACB Combining Triple Acute Accent
1ACC Combining Latin Small Letter Insular G
1ACD Combining Latin Small Letter Insular R
1ACE Combining Latin Small Letter Insular T
1C80 Cyrillic Small Letter Rounded Ve
1C81 Cyrillic Small Letter Long-Legged De
1C82 Cyrillic Small Letter Narrow O
1C83 Cyrillic Small Letter Wide Es
1C84 Cyrillic Small Letter Tall Te
1C85 Cyrillic Small Letter Three-Legged Te
1C86 Cyrillic Small Letter Tall Hard Sign
1C87 Cyrillic Small Letter Tall Yat
1C88 Cyrillic Small Letter Unblended Uk
1D00 Latin Letter Small Capital A
1D01 Latin Letter Small Capital Ae
1D02 Latin Small Letter Turned Ae
1D03 Latin Letter Small Capital Barred B
1D04 Latin Letter Small Capital C
1D05 Latin Letter Small Capital D
1D06 Latin Letter Small Capital Eth
1D07 Latin Letter Small Capital E
1D08 Latin Small Letter Turned Open E
1D09 Latin Small Letter Turned I
1D0A Latin Letter Small Capital J
1D0B Latin Letter Small Capital K
1D0C Latin Letter Small Capital L With Stroke
1D0D Latin Letter Small Capital M
1D0E Latin Letter Small Capital Reversed N
1D0F Latin Letter Small Capital O
1D10 Latin Letter Small Capital Open O
1D11 Latin Small Letter Sideways O
1D12 Latin Small Letter Sideways Open O
1D13 Latin Small Letter Sideways O With Stroke
1D14 Latin Small Letter Turned Oe
1D15 Latin Letter Small Capital Ou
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
1D2D Modifier Letter Capital Ae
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
1D3D Modifier Letter Capital Ou
1D3E Modifier Letter Capital P
1D3F Modifier Letter Capital R
1D40 Modifier Letter Capital T
1D41 Modifier Letter Capital U
1D42 Modifier Letter Capital W
1D43 Modifier Letter Small A
1D44 Modifier Letter Small Turned A
1D45 Modifier Letter Small Alpha
1D46 Modifier Letter Small Turned Ae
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
1D6C Latin Small Letter B With Middle Tilde
1D6D Latin Small Letter D With Middle Tilde
1D6E Latin Small Letter F With Middle Tilde
1D6F Latin Small Letter M With Middle Tilde
1D70 Latin Small Letter N With Middle Tilde
1D71 Latin Small Letter P With Middle Tilde
1D72 Latin Small Letter R With Middle Tilde
1D73 Latin Small Letter R With Fishhook And Middle Tilde
1D74 Latin Small Letter S With Middle Tilde
1D75 Latin Small Letter T With Middle Tilde
1D76 Latin Small Letter Z With Middle Tilde
1D77 Latin Small Letter Turned G
1D78 Modifier Letter Cyrillic En
1D79 Latin Small Letter Insular G
1D7A Latin Small Letter Th With Strikethrough
1D7B Latin Small Capital Letter I With Stroke
1D7C Latin Small Letter Iota With Stroke
1D7D Latin Small Letter P With Stroke
1D7E Latin Small Capital Letter U With Stroke
1D7F Latin Small Letter Upsilon With Stroke
1D80 Latin Small Letter B With Palatal Hook
1D81 Latin Small Letter D With Palatal Hook
1D82 Latin Small Letter F With Palatal Hook
1D83 Latin Small Letter G With Palatal Hook
1D84 Latin Small Letter K With Palatal Hook
1D85 Latin Small Letter L With Palatal Hook
1D86 Latin Small Letter M With Palatal Hook
1D87 Latin Small Letter N With Palatal Hook
1D88 Latin Small Letter P With Palatal Hook
1D89 Latin Small Letter R With Palatal Hook
1D8A Latin Small Letter S With Palatal Hook
1D8B Latin Small Letter Esh With Palatal Hook
1D8C Latin Small Letter V With Palatal Hook
1D8D Latin Small Letter X With Palatal Hook
1D8E Latin Small Letter Z With Palatal Hook
1D8F Latin Small Letter A With Retroflex Hook
1D90 Latin Small Letter Alpha With Retroflex Hook
1D91 Latin Small Letter D With Hook And Tail
1D92 Latin Small Letter E With Retroflex Hook
1D93 Latin Small Letter Open E With Retroflex Hook
1D94 Latin Small Letter Reversed Open E With Retroflex Hook
1D95 Latin Small Letter Schwa With Retroflex Hook
1D96 Latin Small Letter I With Retroflex Hook
1D97 Latin Small Letter Open O With Retroflex Hook
1D98 Latin Small Letter Esh With Retroflex Hook
1D99 Latin Small Letter U With Retroflex Hook
1D9A Latin Small Letter Ezh With Retroflex Hook
1D9B Modifier Letter Small Turned Alpha
1D9C Modifier Letter Small C
1D9D Modifier Letter Small C With Curl
1D9E Modifier Letter Small Eth
1D9F Modifier Letter Small Reversed Open E
1DA0 Modifier Letter Small F
1DA1 Modifier Letter Small Dotless J With Stroke
1DA2 Modifier Letter Small Script G
1DA3 Modifier Letter Small Turned H
1DA4 Modifier Letter Small I With Stroke
1DA5 Modifier Letter Small Iota
1DA6 Modifier Letter Small Capital I
1DA7 Modifier Letter Small Capital I With Stroke
1DA8 Modifier Letter Small J With Crossed-Tail
1DA9 Modifier Letter Small L With Retroflex Hook
1DAA Modifier Letter Small L With Palatal Hook
1DAB Modifier Letter Small Capital L
1DAC Modifier Letter Small M With Hook
1DAD Modifier Letter Small Turned M With Long Leg
1DAE Modifier Letter Small N With Left Hook
1DAF Modifier Letter Small N With Retroflex Hook
1DB0 Modifier Letter Small Capital N
1DB1 Modifier Letter Small Barred O
1DB2 Modifier Letter Small Phi
1DB3 Modifier Letter Small S With Hook
1DB4 Modifier Letter Small Esh
1DB5 Modifier Letter Small T With Palatal Hook
1DB6 Modifier Letter Small U Bar
1DB7 Modifier Letter Small Upsilon
1DB8 Modifier Letter Small Capital U
1DB9 Modifier Letter Small V With Hook
1DBA Modifier Letter Small Turned V
1DBB Modifier Letter Small Z
1DBC Modifier Letter Small Z With Retroflex Hook
1DBD Modifier Letter Small Z With Curl
1DBE Modifier Letter Small Ezh
1DBF Modifier Letter Small Theta
1DC0 Combining Dotted Grave Accent
1DC1 Combining Dotted Acute Accent
1DC2 Combining Snake Below
1DC3 Combining Suspension Mark
1DC4 Combining Macron-Acute
1DC5 Combining Grave-Macron
1DC6 Combining Macron-Grave
1DC7 Combining Acute-Macron
1DC8 Combining Grave-Acute-Grave
1DC9 Combining Acute-Grave-Acute
1DCA Combining Latin Small Letter R Below
1DCB Combining Breve-Macron
1DCC Combining Macron-Breve
1DCD Combining Double Circumflex Above
1DCE Combining Ogonek Above
1DCF Combining Zigzag Below
1DD0 Combining Is Below
1DD1 Combining Ur Above
1DD2 Combining Us Above
1DD3 Combining Latin Small Letter Flattened Open A Above
1DD4 Combining Latin Small Letter Ae
1DD5 Combining Latin Small Letter Ao
1DD6 Combining Latin Small Letter Av
1DD7 Combining Latin Small Letter C Cedilla
1DD8 Combining Latin Small Letter Insular D
1DD9 Combining Latin Small Letter Eth
1DDA Combining Latin Small Letter G
1DDB Combining Latin Letter Small Capital G
1DDC Combining Latin Small Letter K
1DDD Combining Latin Small Letter L
1DDE Combining Latin Letter Small Capital L
1DDF Combining Latin Letter Small Capital M
1DE0 Combining Latin Small Letter N
1DE1 Combining Latin Letter Small Capital N
1DE2 Combining Latin Letter Small Capital R
1DE3 Combining Latin Small Letter R Rotunda
1DE4 Combining Latin Small Letter S
1DE5 Combining Latin Small Letter Long S
1DE6 Combining Latin Small Letter Z
1DE7 Combining Latin Small Letter Alpha
1DE8 Combining Latin Small Letter B
1DE9 Combining Latin Small Letter Beta
1DEA Combining Latin Small Letter Schwa
1DEB Combining Latin Small Letter F
1DEC Combining Latin Small Letter L With Double Middle Tilde
1DED Combining Latin Small Letter O With Light Centralization Stroke
1DEE Combining Latin Small Letter P
1DEF Combining Latin Small Letter Esh
1DF0 Combining Latin Small Letter U With Light Centralization Stroke
1DF1 Combining Latin Small Letter W
1DF2 Combining Latin Small Letter A With Diaeresis
1DF3 Combining Latin Small Letter O With Diaeresis
1DF4 Combining Latin Small Letter U With Diaeresis
1DF5 Combining Up Tack Above
1DF6 Combining Kavyka Above Right
1DF7 Combining Kavyka Above Left
1DF8 Combining Dot Above Left
1DF9 Combining Wide Inverted Bridge Below
1DFB Combining Deletion Mark
1DFC Combining Double Inverted Breve Below
1DFD Combining Almost Equal To Below
1DFE Combining Left Arrowhead Above
1DFF Combining Right Arrowhead And Down Arrowhead Below
1E00 Latin Capital Letter A With Ring Below
1E01 Latin Small Letter A With Ring Below
1E02 Latin Capital Letter B With Dot Above
1E03 Latin Small Letter B With Dot Above
1E04 Latin Capital Letter B With Dot Below
1E05 Latin Small Letter B With Dot Below
1E06 Latin Capital Letter B With Line Below
1E07 Latin Small Letter B With Line Below
1E08 Latin Capital Letter C With Cedilla And Acute
1E09 Latin Small Letter C With Cedilla And Acute
1E0A Latin Capital Letter D With Dot Above
1E0B Latin Small Letter D With Dot Above
1E0C Latin Capital Letter D With Dot Below
1E0D Latin Small Letter D With Dot Below
1E0E Latin Capital Letter D With Line Below
1E0F Latin Small Letter D With Line Below
1E10 Latin Capital Letter D With Cedilla
1E11 Latin Small Letter D With Cedilla
1E12 Latin Capital Letter D With Circumflex Below
1E13 Latin Small Letter D With Circumflex Below
1E14 Latin Capital Letter E With Macron And Grave
1E15 Latin Small Letter E With Macron And Grave
1E16 Latin Capital Letter E With Macron And Acute
1E17 Latin Small Letter E With Macron And Acute
1E18 Latin Capital Letter E With Circumflex Below
1E19 Latin Small Letter E With Circumflex Below
1E1A Latin Capital Letter E With Tilde Below
1E1B Latin Small Letter E With Tilde Below
1E1C Latin Capital Letter E With Cedilla And Breve
1E1D Latin Small Letter E With Cedilla And Breve
1E1E Latin Capital Letter F With Dot Above
1E1F Latin Small Letter F With Dot Above
1E20 Latin Capital Letter G With Macron
1E21 Latin Small Letter G With Macron
1E22 Latin Capital Letter H With Dot Above
1E23 Latin Small Letter H With Dot Above
1E24 Latin Capital Letter H With Dot Below
1E25 Latin Small Letter H With Dot Below
1E26 Latin Capital Letter H With Diaeresis
1E27 Latin Small Letter H With Diaeresis
1E28 Latin Capital Letter H With Cedilla
1E29 Latin Small Letter H With Cedilla
1E2A Latin Capital Letter H With Breve Below
1E2B Latin Small Letter H With Breve Below
1E2C Latin Capital Letter I With Tilde Below
1E2D Latin Small Letter I With Tilde Below
1E2E Latin Capital Letter I With Diaeresis And Acute
1E2F Latin Small Letter I With Diaeresis And Acute
1E30 Latin Capital Letter K With Acute
1E31 Latin Small Letter K With Acute
1E32 Latin Capital Letter K With Dot Below
1E33 Latin Small Letter K With Dot Below
1E34 Latin Capital Letter K With Line Below
1E35 Latin Small Letter K With Line Below
1E36 Latin Capital Letter L With Dot Below
1E37 Latin Small Letter L With Dot Below
1E38 Latin Capital Letter L With Dot Below And Macron
1E39 Latin Small Letter L With Dot Below And Macron
1E3A Latin Capital Letter L With Line Below
1E3B Latin Small Letter L With Line Below
1E3C Latin Capital Letter L With Circumflex Below
1E3D Latin Small Letter L With Circumflex Below
1E3E Latin Capital Letter M With Acute
1E3F Latin Small Letter M With Acute
1E40 Latin Capital Letter M With Dot Above
1E41 Latin Small Letter M With Dot Above
1E42 Latin Capital Letter M With Dot Below
1E43 Latin Small Letter M With Dot Below
1E44 Latin Capital Letter N With Dot Above
1E45 Latin Small Letter N With Dot Above
1E46 Latin Capital Letter N With Dot Below
1E47 Latin Small Letter N With Dot Below
1E48 Latin Capital Letter N With Line Below
1E49 Latin Small Letter N With Line Below
1E4A Latin Capital Letter N With Circumflex Below
1E4B Latin Small Letter N With Circumflex Below
1E4C Latin Capital Letter O With Tilde And Acute
1E4D Latin Small Letter O With Tilde And Acute
1E4E Latin Capital Letter O With Tilde And Diaeresis
1E4F Latin Small Letter O With Tilde And Diaeresis
1E50 Latin Capital Letter O With Macron And Grave
1E51 Latin Small Letter O With Macron And Grave
1E52 Latin Capital Letter O With Macron And Acute
1E53 Latin Small Letter O With Macron And Acute
1E54 Latin Capital Letter P With Acute
1E55 Latin Small Letter P With Acute
1E56 Latin Capital Letter P With Dot Above
1E57 Latin Small Letter P With Dot Above
1E58 Latin Capital Letter R With Dot Above
1E59 Latin Small Letter R With Dot Above
1E5A Latin Capital Letter R With Dot Below
1E5B Latin Small Letter R With Dot Below
1E5C Latin Capital Letter R With Dot Below And Macron
1E5D Latin Small Letter R With Dot Below And Macron
1E5E Latin Capital Letter R With Line Below
1E5F Latin Small Letter R With Line Below
1E60 Latin Capital Letter S With Dot Above
1E61 Latin Small Letter S With Dot Above
1E62 Latin Capital Letter S With Dot Below
1E63 Latin Small Letter S With Dot Below
1E64 Latin Capital Letter S With Acute And Dot Above
1E65 Latin Small Letter S With Acute And Dot Above
1E66 Latin Capital Letter S With Caron And Dot Above
1E67 Latin Small Letter S With Caron And Dot Above
1E68 Latin Capital Letter S With Dot Below And Dot Above
1E69 Latin Small Letter S With Dot Below And Dot Above
1E6A Latin Capital Letter T With Dot Above
1E6B Latin Small Letter T With Dot Above
1E6C Latin Capital Letter T With Dot Below
1E6D Latin Small Letter T With Dot Below
1E6E Latin Capital Letter T With Line Below
1E6F Latin Small Letter T With Line Below
1E70 Latin Capital Letter T With Circumflex Below
1E71 Latin Small Letter T With Circumflex Below
1E72 Latin Capital Letter U With Diaeresis Below
1E73 Latin Small Letter U With Diaeresis Below
1E74 Latin Capital Letter U With Tilde Below
1E75 Latin Small Letter U With Tilde Below
1E76 Latin Capital Letter U With Circumflex Below
1E77 Latin Small Letter U With Circumflex Below
1E78 Latin Capital Letter U With Tilde And Acute
1E79 Latin Small Letter U With Tilde And Acute
1E7A Latin Capital Letter U With Macron And Diaeresis
1E7B Latin Small Letter U With Macron And Diaeresis
1E7C Latin Capital Letter V With Tilde
1E7D Latin Small Letter V With Tilde
1E7E Latin Capital Letter V With Dot Below
1E7F Latin Small Letter V With Dot Below
1E80 Latin Capital Letter W With Grave
1E81 Latin Small Letter W With Grave
1E82 Latin Capital Letter W With Acute
1E83 Latin Small Letter W With Acute
1E84 Latin Capital Letter W With Diaeresis
1E85 Latin Small Letter W With Diaeresis
1E86 Latin Capital Letter W With Dot Above
1E87 Latin Small Letter W With Dot Above
1E88 Latin Capital Letter W With Dot Below
1E89 Latin Small Letter W With Dot Below
1E8A Latin Capital Letter X With Dot Above
1E8B Latin Small Letter X With Dot Above
1E8C Latin Capital Letter X With Diaeresis
1E8D Latin Small Letter X With Diaeresis
1E8E Latin Capital Letter Y With Dot Above
1E8F Latin Small Letter Y With Dot Above
1E90 Latin Capital Letter Z With Circumflex
1E91 Latin Small Letter Z With Circumflex
1E92 Latin Capital Letter Z With Dot Below
1E93 Latin Small Letter Z With Dot Below
1E94 Latin Capital Letter Z With Line Below
1E95 Latin Small Letter Z With Line Below
1E96 Latin Small Letter H With Line Below
1E97 Latin Small Letter T With Diaeresis
1E98 Latin Small Letter W With Ring Above
1E99 Latin Small Letter Y With Ring Above
1E9A Latin Small Letter A With Right Half Ring
1E9B Latin Small Letter Long S With Dot Above
1E9C Latin Small Letter Long S With Diagonal Stroke
1E9D Latin Small Letter Long S With High Stroke
1E9E Latin Capital Letter Sharp S
1E9F Latin Small Letter Delta
1EA0 Latin Capital Letter A With Dot Below
1EA1 Latin Small Letter A With Dot Below
1EA2 Latin Capital Letter A With Hook Above
1EA3 Latin Small Letter A With Hook Above
1EA4 Latin Capital Letter A With Circumflex And Acute
1EA5 Latin Small Letter A With Circumflex And Acute
1EA6 Latin Capital Letter A With Circumflex And Grave
1EA7 Latin Small Letter A With Circumflex And Grave
1EA8 Latin Capital Letter A With Circumflex And Hook Above
1EA9 Latin Small Letter A With Circumflex And Hook Above
1EAA Latin Capital Letter A With Circumflex And Tilde
1EAB Latin Small Letter A With Circumflex And Tilde
1EAC Latin Capital Letter A With Circumflex And Dot Below
1EAD Latin Small Letter A With Circumflex And Dot Below
1EAE Latin Capital Letter A With Breve And Acute
1EAF Latin Small Letter A With Breve And Acute
1EB0 Latin Capital Letter A With Breve And Grave
1EB1 Latin Small Letter A With Breve And Grave
1EB2 Latin Capital Letter A With Breve And Hook Above
1EB3 Latin Small Letter A With Breve And Hook Above
1EB4 Latin Capital Letter A With Breve And Tilde
1EB5 Latin Small Letter A With Breve And Tilde
1EB6 Latin Capital Letter A With Breve And Dot Below
1EB7 Latin Small Letter A With Breve And Dot Below
1EB8 Latin Capital Letter E With Dot Below
1EB9 Latin Small Letter E With Dot Below
1EBA Latin Capital Letter E With Hook Above
1EBB Latin Small Letter E With Hook Above
1EBC Latin Capital Letter E With Tilde
1EBD Latin Small Letter E With Tilde
1EBE Latin Capital Letter E With Circumflex And Acute
1EBF Latin Small Letter E With Circumflex And Acute
1EC0 Latin Capital Letter E With Circumflex And Grave
1EC1 Latin Small Letter E With Circumflex And Grave
1EC2 Latin Capital Letter E With Circumflex And Hook Above
1EC3 Latin Small Letter E With Circumflex And Hook Above
1EC4 Latin Capital Letter E With Circumflex And Tilde
1EC5 Latin Small Letter E With Circumflex And Tilde
1EC6 Latin Capital Letter E With Circumflex And Dot Below
1EC7 Latin Small Letter E With Circumflex And Dot Below
1EC8 Latin Capital Letter I With Hook Above
1EC9 Latin Small Letter I With Hook Above
1ECA Latin Capital Letter I With Dot Below
1ECB Latin Small Letter I With Dot Below
1ECC Latin Capital Letter O With Dot Below
1ECD Latin Small Letter O With Dot Below
1ECE Latin Capital Letter O With Hook Above
1ECF Latin Small Letter O With Hook Above
1ED0 Latin Capital Letter O With Circumflex And Acute
1ED1 Latin Small Letter O With Circumflex And Acute
1ED2 Latin Capital Letter O With Circumflex And Grave
1ED3 Latin Small Letter O With Circumflex And Grave
1ED4 Latin Capital Letter O With Circumflex And Hook Above
1ED5 Latin Small Letter O With Circumflex And Hook Above
1ED6 Latin Capital Letter O With Circumflex And Tilde
1ED7 Latin Small Letter O With Circumflex And Tilde
1ED8 Latin Capital Letter O With Circumflex And Dot Below
1ED9 Latin Small Letter O With Circumflex And Dot Below
1EDA Latin Capital Letter O With Horn And Acute
1EDB Latin Small Letter O With Horn And Acute
1EDC Latin Capital Letter O With Horn And Grave
1EDD Latin Small Letter O With Horn And Grave
1EDE Latin Capital Letter O With Horn And Hook Above
1EDF Latin Small Letter O With Horn And Hook Above
1EE0 Latin Capital Letter O With Horn And Tilde
1EE1 Latin Small Letter O With Horn And Tilde
1EE2 Latin Capital Letter O With Horn And Dot Below
1EE3 Latin Small Letter O With Horn And Dot Below
1EE4 Latin Capital Letter U With Dot Below
1EE5 Latin Small Letter U With Dot Below
1EE6 Latin Capital Letter U With Hook Above
1EE7 Latin Small Letter U With Hook Above
1EE8 Latin Capital Letter U With Horn And Acute
1EE9 Latin Small Letter U With Horn And Acute
1EEA Latin Capital Letter U With Horn And Grave
1EEB Latin Small Letter U With Horn And Grave
1EEC Latin Capital Letter U With Horn And Hook Above
1EED Latin Small Letter U With Horn And Hook Above
1EEE Latin Capital Letter U With Horn And Tilde
1EEF Latin Small Letter U With Horn And Tilde
1EF0 Latin Capital Letter U With Horn And Dot Below
1EF1 Latin Small Letter U With Horn And Dot Below
1EF2 Latin Capital Letter Y With Grave
1EF3 Latin Small Letter Y With Grave
1EF4 Latin Capital Letter Y With Dot Below
1EF5 Latin Small Letter Y With Dot Below
1EF6 Latin Capital Letter Y With Hook Above
1EF7 Latin Small Letter Y With Hook Above
1EF8 Latin Capital Letter Y With Tilde
1EF9 Latin Small Letter Y With Tilde
1EFA Latin Capital Letter Middle-Welsh Ll
1EFB Latin Small Letter Middle-Welsh Ll
1EFC Latin Capital Letter Middle-Welsh V
1EFD Latin Small Letter Middle-Welsh V
1EFE Latin Capital Letter Y With Loop
1EFF Latin Small Letter Y With Loop
1F00 Greek Small Letter Alpha With Psili
1F01 Greek Small Letter Alpha With Dasia
1F02 Greek Small Letter Alpha With Psili And Varia
1F03 Greek Small Letter Alpha With Dasia And Varia
1F04 Greek Small Letter Alpha With Psili And Oxia
1F05 Greek Small Letter Alpha With Dasia And Oxia
1F06 Greek Small Letter Alpha With Psili And Perispomeni
1F07 Greek Small Letter Alpha With Dasia And Perispomeni
1F08 Greek Capital Letter Alpha With Psili
1F09 Greek Capital Letter Alpha With Dasia
1F0A Greek Capital Letter Alpha With Psili And Varia
1F0B Greek Capital Letter Alpha With Dasia And Varia
1F0C Greek Capital Letter Alpha With Psili And Oxia
1F0D Greek Capital Letter Alpha With Dasia And Oxia
1F0E Greek Capital Letter Alpha With Psili And Perispomeni
1F0F Greek Capital Letter Alpha With Dasia And Perispomeni
1F10 Greek Small Letter Epsilon With Psili
1F11 Greek Small Letter Epsilon With Dasia
1F12 Greek Small Letter Epsilon With Psili And Varia
1F13 Greek Small Letter Epsilon With Dasia And Varia
1F14 Greek Small Letter Epsilon With Psili And Oxia
1F15 Greek Small Letter Epsilon With Dasia And Oxia
1F18 Greek Capital Letter Epsilon With Psili
1F19 Greek Capital Letter Epsilon With Dasia
1F1A Greek Capital Letter Epsilon With Psili And Varia
1F1B Greek Capital Letter Epsilon With Dasia And Varia
1F1C Greek Capital Letter Epsilon With Psili And Oxia
1F1D Greek Capital Letter Epsilon With Dasia And Oxia
1F20 Greek Small Letter Eta With Psili
1F21 Greek Small Letter Eta With Dasia
1F22 Greek Small Letter Eta With Psili And Varia
1F23 Greek Small Letter Eta With Dasia And Varia
1F24 Greek Small Letter Eta With Psili And Oxia
1F25 Greek Small Letter Eta With Dasia And Oxia
1F26 Greek Small Letter Eta With Psili And Perispomeni
1F27 Greek Small Letter Eta With Dasia And Perispomeni
1F28 Greek Capital Letter Eta With Psili
1F29 Greek Capital Letter Eta With Dasia
1F2A Greek Capital Letter Eta With Psili And Varia
1F2B Greek Capital Letter Eta With Dasia And Varia
1F2C Greek Capital Letter Eta With Psili And Oxia
1F2D Greek Capital Letter Eta With Dasia And Oxia
1F2E Greek Capital Letter Eta With Psili And Perispomeni
1F2F Greek Capital Letter Eta With Dasia And Perispomeni
1F30 Greek Small Letter Iota With Psili
1F31 Greek Small Letter Iota With Dasia
1F32 Greek Small Letter Iota With Psili And Varia
1F33 Greek Small Letter Iota With Dasia And Varia
1F34 Greek Small Letter Iota With Psili And Oxia
1F35 Greek Small Letter Iota With Dasia And Oxia
1F36 Greek Small Letter Iota With Psili And Perispomeni
1F37 Greek Small Letter Iota With Dasia And Perispomeni
1F38 Greek Capital Letter Iota With Psili
1F39 Greek Capital Letter Iota With Dasia
1F3A Greek Capital Letter Iota With Psili And Varia
1F3B Greek Capital Letter Iota With Dasia And Varia
1F3C Greek Capital Letter Iota With Psili And Oxia
1F3D Greek Capital Letter Iota With Dasia And Oxia
1F3E Greek Capital Letter Iota With Psili And Perispomeni
1F3F Greek Capital Letter Iota With Dasia And Perispomeni
1F40 Greek Small Letter Omicron With Psili
1F41 Greek Small Letter Omicron With Dasia
1F42 Greek Small Letter Omicron With Psili And Varia
1F43 Greek Small Letter Omicron With Dasia And Varia
1F44 Greek Small Letter Omicron With Psili And Oxia
1F45 Greek Small Letter Omicron With Dasia And Oxia
1F48 Greek Capital Letter Omicron With Psili
1F49 Greek Capital Letter Omicron With Dasia
1F4A Greek Capital Letter Omicron With Psili And Varia
1F4B Greek Capital Letter Omicron With Dasia And Varia
1F4C Greek Capital Letter Omicron With Psili And Oxia
1F4D Greek Capital Letter Omicron With Dasia And Oxia
1F50 Greek Small Letter Upsilon With Psili
1F51 Greek Small Letter Upsilon With Dasia
1F52 Greek Small Letter Upsilon With Psili And Varia
1F53 Greek Small Letter Upsilon With Dasia And Varia
1F54 Greek Small Letter Upsilon With Psili And Oxia
1F55 Greek Small Letter Upsilon With Dasia And Oxia
1F56 Greek Small Letter Upsilon With Psili And Perispomeni
1F57 Greek Small Letter Upsilon With Dasia And Perispomeni
1F59 Greek Capital Letter Upsilon With Dasia
1F5B Greek Capital Letter Upsilon With Dasia And Varia
1F5D Greek Capital Letter Upsilon With Dasia And Oxia
1F5F Greek Capital Letter Upsilon With Dasia And Perispomeni
1F60 Greek Small Letter Omega With Psili
1F61 Greek Small Letter Omega With Dasia
1F62 Greek Small Letter Omega With Psili And Varia
1F63 Greek Small Letter Omega With Dasia And Varia
1F64 Greek Small Letter Omega With Psili And Oxia
1F65 Greek Small Letter Omega With Dasia And Oxia
1F66 Greek Small Letter Omega With Psili And Perispomeni
1F67 Greek Small Letter Omega With Dasia And Perispomeni
1F68 Greek Capital Letter Omega With Psili
1F69 Greek Capital Letter Omega With Dasia
1F6A Greek Capital Letter Omega With Psili And Varia
1F6B Greek Capital Letter Omega With Dasia And Varia
1F6C Greek Capital Letter Omega With Psili And Oxia
1F6D Greek Capital Letter Omega With Dasia And Oxia
1F6E Greek Capital Letter Omega With Psili And Perispomeni
1F6F Greek Capital Letter Omega With Dasia And Perispomeni
1F70 Greek Small Letter Alpha With Varia
1F71 Greek Small Letter Alpha With Oxia
1F72 Greek Small Letter Epsilon With Varia
1F73 Greek Small Letter Epsilon With Oxia
1F74 Greek Small Letter Eta With Varia
1F75 Greek Small Letter Eta With Oxia
1F76 Greek Small Letter Iota With Varia
1F77 Greek Small Letter Iota With Oxia
1F78 Greek Small Letter Omicron With Varia
1F79 Greek Small Letter Omicron With Oxia
1F7A Greek Small Letter Upsilon With Varia
1F7B Greek Small Letter Upsilon With Oxia
1F7C Greek Small Letter Omega With Varia
1F7D Greek Small Letter Omega With Oxia
1F80 Greek Small Letter Alpha With Psili And Ypogegrammeni
1F81 Greek Small Letter Alpha With Dasia And Ypogegrammeni
1F82 Greek Small Letter Alpha With Psili And Varia And Ypogegrammeni
1F83 Greek Small Letter Alpha With Dasia And Varia And Ypogegrammeni
1F84 Greek Small Letter Alpha With Psili And Oxia And Ypogegrammeni
1F85 Greek Small Letter Alpha With Dasia And Oxia And Ypogegrammeni
1F86 Greek Small Letter Alpha With Psili And Perispomeni And Ypogegrammeni
1F87 Greek Small Letter Alpha With Dasia And Perispomeni And Ypogegrammeni
1F88 Greek Capital Letter Alpha With Psili And Prosgegrammeni
1F89 Greek Capital Letter Alpha With Dasia And Prosgegrammeni
1F8A Greek Capital Letter Alpha With Psili And Varia And Prosgegrammeni
1F8B Greek Capital Letter Alpha With Dasia And Varia And Prosgegrammeni
1F8C Greek Capital Letter Alpha With Psili And Oxia And Prosgegrammeni
1F8D Greek Capital Letter Alpha With Dasia And Oxia And Prosgegrammeni
1F8E Greek Capital Letter Alpha With Psili And Perispomeni And Prosgegrammeni
1F8F Greek Capital Letter Alpha With Dasia And Perispomeni And Prosgegrammeni
1F90 Greek Small Letter Eta With Psili And Ypogegrammeni
1F91 Greek Small Letter Eta With Dasia And Ypogegrammeni
1F92 Greek Small Letter Eta With Psili And Varia And Ypogegrammeni
1F93 Greek Small Letter Eta With Dasia And Varia And Ypogegrammeni
1F94 Greek Small Letter Eta With Psili And Oxia And Ypogegrammeni
1F95 Greek Small Letter Eta With Dasia And Oxia And Ypogegrammeni
1F96 Greek Small Letter Eta With Psili And Perispomeni And Ypogegrammeni
1F97 Greek Small Letter Eta With Dasia And Perispomeni And Ypogegrammeni
1F98 Greek Capital Letter Eta With Psili And Prosgegrammeni
1F99 Greek Capital Letter Eta With Dasia And Prosgegrammeni
1F9A Greek Capital Letter Eta With Psili And Varia And Prosgegrammeni
1F9B Greek Capital Letter Eta With Dasia And Varia And Prosgegrammeni
1F9C Greek Capital Letter Eta With Psili And Oxia And Prosgegrammeni
1F9D Greek Capital Letter Eta With Dasia And Oxia And Prosgegrammeni
1F9E Greek Capital Letter Eta With Psili And Perispomeni And Prosgegrammeni
1F9F Greek Capital Letter Eta With Dasia And Perispomeni And Prosgegrammeni
1FA0 Greek Small Letter Omega With Psili And Ypogegrammeni
1FA1 Greek Small Letter Omega With Dasia And Ypogegrammeni
1FA2 Greek Small Letter Omega With Psili And Varia And Ypogegrammeni
1FA3 Greek Small Letter Omega With Dasia And Varia And Ypogegrammeni
1FA4 Greek Small Letter Omega With Psili And Oxia And Ypogegrammeni
1FA5 Greek Small Letter Omega With Dasia And Oxia And Ypogegrammeni
1FA6 Greek Small Letter Omega With Psili And Perispomeni And Ypogegrammeni
1FA7 Greek Small Letter Omega With Dasia And Perispomeni And Ypogegrammeni
1FA8 Greek Capital Letter Omega With Psili And Prosgegrammeni
1FA9 Greek Capital Letter Omega With Dasia And Prosgegrammeni
1FAA Greek Capital Letter Omega With Psili And Varia And Prosgegrammeni
1FAB Greek Capital Letter Omega With Dasia And Varia And Prosgegrammeni
1FAC Greek Capital Letter Omega With Psili And Oxia And Prosgegrammeni
1FAD Greek Capital Letter Omega With Dasia And Oxia And Prosgegrammeni
1FAE Greek Capital Letter Omega With Psili And Perispomeni And Prosgegrammeni
1FAF Greek Capital Letter Omega With Dasia And Perispomeni And Prosgegrammeni
1FB0 Greek Small Letter Alpha With Vrachy
1FB1 Greek Small Letter Alpha With Macron
1FB2 Greek Small Letter Alpha With Varia And Ypogegrammeni
1FB3 Greek Small Letter Alpha With Ypogegrammeni
1FB4 Greek Small Letter Alpha With Oxia And Ypogegrammeni
1FB6 Greek Small Letter Alpha With Perispomeni
1FB7 Greek Small Letter Alpha With Perispomeni And Ypogegrammeni
1FB8 Greek Capital Letter Alpha With Vrachy
1FB9 Greek Capital Letter Alpha With Macron
1FBA Greek Capital Letter Alpha With Varia
1FBB Greek Capital Letter Alpha With Oxia
1FBC Greek Capital Letter Alpha With Prosgegrammeni
1FBD Greek Koronis
1FBE Greek Prosgegrammeni
1FBF Greek Psili
1FC0 Greek Perispomeni
1FC1 Greek Dialytika And Perispomeni
1FC2 Greek Small Letter Eta With Varia And Ypogegrammeni
1FC3 Greek Small Letter Eta With Ypogegrammeni
1FC4 Greek Small Letter Eta With Oxia And Ypogegrammeni
1FC6 Greek Small Letter Eta With Perispomeni
1FC7 Greek Small Letter Eta With Perispomeni And Ypogegrammeni
1FC8 Greek Capital Letter Epsilon With Varia
1FC9 Greek Capital Letter Epsilon With Oxia
1FCA Greek Capital Letter Eta With Varia
1FCB Greek Capital Letter Eta With Oxia
1FCC Greek Capital Letter Eta With Prosgegrammeni
1FCD Greek Psili And Varia
1FCE Greek Psili And Oxia
1FCF Greek Psili And Perispomeni
1FD0 Greek Small Letter Iota With Vrachy
1FD1 Greek Small Letter Iota With Macron
1FD2 Greek Small Letter Iota With Dialytika And Varia
1FD3 Greek Small Letter Iota With Dialytika And Oxia
1FD6 Greek Small Letter Iota With Perispomeni
1FD7 Greek Small Letter Iota With Dialytika And Perispomeni
1FD8 Greek Capital Letter Iota With Vrachy
1FD9 Greek Capital Letter Iota With Macron
1FDA Greek Capital Letter Iota With Varia
1FDB Greek Capital Letter Iota With Oxia
1FDD Greek Dasia And Varia
1FDE Greek Dasia And Oxia
1FDF Greek Dasia And Perispomeni
1FE0 Greek Small Letter Upsilon With Vrachy
1FE1 Greek Small Letter Upsilon With Macron
1FE2 Greek Small Letter Upsilon With Dialytika And Varia
1FE3 Greek Small Letter Upsilon With Dialytika And Oxia
1FE4 Greek Small Letter Rho With Psili
1FE5 Greek Small Letter Rho With Dasia
1FE6 Greek Small Letter Upsilon With Perispomeni
1FE7 Greek Small Letter Upsilon With Dialytika And Perispomeni
1FE8 Greek Capital Letter Upsilon With Vrachy
1FE9 Greek Capital Letter Upsilon With Macron
1FEA Greek Capital Letter Upsilon With Varia
1FEB Greek Capital Letter Upsilon With Oxia
1FEC Greek Capital Letter Rho With Dasia
1FED Greek Dialytika And Varia
1FEE Greek Dialytika And Oxia
1FEF Greek Varia
1FF2 Greek Small Letter Omega With Varia And Ypogegrammeni
1FF3 Greek Small Letter Omega With Ypogegrammeni
1FF4 Greek Small Letter Omega With Oxia And Ypogegrammeni
1FF6 Greek Small Letter Omega With Perispomeni
1FF7 Greek Small Letter Omega With Perispomeni And Ypogegrammeni
1FF8 Greek Capital Letter Omicron With Varia
1FF9 Greek Capital Letter Omicron With Oxia
1FFA Greek Capital Letter Omega With Varia
1FFB Greek Capital Letter Omega With Oxia
1FFC Greek Capital Letter Omega With Prosgegrammeni
1FFD Greek Oxia
1FFE Greek Dasia
2000 En Quad
2001 Em Quad
2002 En Space
2003 Em Space
2004 Three-Per-Em Space
2005 Four-Per-Em Space
2006 Six-Per-Em Space
2007 Figure Space
2008 Punctuation Space
2009 Thin Space
200A Hair Space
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
2028 Line Separator
2029 Paragraph Separator
202F Narrow No-Break Space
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
2045 Left Square Bracket With Quill
2046 Right Square Bracket With Quill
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
205F Medium Mathematical Space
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
20DB Combining Three Dots Above
20DC Combining Four Dots Above
20DD Combining Enclosing Circle
20DE Combining Enclosing Square
20E8 Combining Triple Underdot
20F0 Combining Asterisk Above
2100 Account Of
2101 Addressed To The Subject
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
210F Planck Constant Over Two Pi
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
214F Symbol For Samaritan Source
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
21A8 Up Down Arrow With Base
21A9 Leftwards Arrow With Hook
21AA Rightwards Arrow With Hook
21B0 Upwards Arrow With Tip Leftwards
21B1 Upwards Arrow With Tip Rightwards
21B3 Downwards Arrow With Tip Rightwards
21B4 Rightwards Arrow With Corner Downwards
21B5 Downwards Arrow With Corner Leftwards
21BA Anticlockwise Open Circle Arrow
21BB Clockwise Open Circle Arrow
21D0 Leftwards Double Arrow
21D1 Upwards Double Arrow
21D2 Rightwards Double Arrow
21D3 Downwards Double Arrow
21D4 Left Right Double Arrow
21DE Upwards Arrow With Double Stroke
21DF Downwards Arrow With Double Stroke
21E4 Leftwards Arrow To Bar
21E5 Rightwards Arrow To Bar
21E7 Upwards White Arrow
21EA Upwards White Arrow From Bar
2200 For All
2202 Partial Differential
2203 There Exists
2205 Empty Set
2206 Increment
220F N-Ary Product
2211 N-Ary Summation
2212 Minus Sign
2215 Division Slash
2219 Bullet Operator
221A Square Root
221E Infinity
221F Right Angle
2229 Intersection
222B Integral
2236 Ratio
2237 Proportion
2248 Almost Equal To
2260 Not Equal To
2261 Identical To
2262 Not Identical To
2264 Less-Than Or Equal To
2265 Greater-Than Or Equal To
2266 Less-Than Over Equal To
2267 Greater-Than Over Equal To
2295 Circled Plus
2296 Circled Minus
2297 Circled Times
2298 Circled Division Slash
2302 House
2303 Up Arrowhead
2304 Down Arrowhead
2305 Projective
2310 Reversed Not Sign
2317 Viewdata Square
2318 Place Of Interest Sign
231C Top Left Corner
231D Top Right Corner
231E Bottom Left Corner
231F Bottom Right Corner
2320 Top Half Integral
2321 Bottom Half Integral
2325 Option Key
2326 Erase To The Right
2327 X In A Rectangle Box
232B Erase To The Left
2380 Insertion Symbol
2387 Alternative Key Symbol
238B Broken Circle With Northwest Arrow
23CE Return Symbol
23CF Eject Symbol
2423 Open Box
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
24FF Negative Circled Digit Zero
2500 Box Drawings Light Horizontal
2502 Box Drawings Light Vertical
250C Box Drawings Light Down And Right
2510 Box Drawings Light Down And Left
2514 Box Drawings Light Up And Right
2518 Box Drawings Light Up And Left
251C Box Drawings Light Vertical And Right
2524 Box Drawings Light Vertical And Left
252C Box Drawings Light Down And Horizontal
2534 Box Drawings Light Up And Horizontal
253C Box Drawings Light Vertical And Horizontal
2550 Box Drawings Double Horizontal
2551 Box Drawings Double Vertical
2552 Box Drawings Down Single And Right Double
2553 Box Drawings Down Double And Right Single
2554 Box Drawings Double Down And Right
2555 Box Drawings Down Single And Left Double
2556 Box Drawings Down Double And Left Single
2557 Box Drawings Double Down And Left
2558 Box Drawings Up Single And Right Double
2559 Box Drawings Up Double And Right Single
255A Box Drawings Double Up And Right
255B Box Drawings Up Single And Left Double
255C Box Drawings Up Double And Left Single
255D Box Drawings Double Up And Left
255E Box Drawings Vertical Single And Right Double
255F Box Drawings Vertical Double And Right Single
2560 Box Drawings Double Vertical And Right
2561 Box Drawings Vertical Single And Left Double
2562 Box Drawings Vertical Double And Left Single
2563 Box Drawings Double Vertical And Left
2564 Box Drawings Down Single And Horizontal Double
2565 Box Drawings Down Double And Horizontal Single
2566 Box Drawings Double Down And Horizontal
2567 Box Drawings Up Single And Horizontal Double
2568 Box Drawings Up Double And Horizontal Single
2569 Box Drawings Double Up And Horizontal
256A Box Drawings Vertical Single And Horizontal Double
256B Box Drawings Vertical Double And Horizontal Single
256C Box Drawings Double Vertical And Horizontal
2580 Upper Half Block
2584 Lower Half Block
2588 Full Block
258C Left Half Block
2590 Right Half Block
2591 Light Shade
2592 Medium Shade
2593 Dark Shade
25A0 Black Square
25A1 White Square
25A2 White Square With Rounded Corners
25AA Black Small Square
25AB White Small Square
25AC Black Rectangle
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
25C9 Fisheye
25CA Lozenge
25CB White Circle
25CC Dotted Circle
25CF Black Circle
25D0 Circle With Left Half Black
25D1 Circle With Right Half Black
25D2 Circle With Lower Half Black
25D3 Circle With Upper Half Black
25D4 Circle With Upper Right Quadrant Black
25D5 Circle With All But Upper Left Quadrant Black
25D6 Left Half Black Circle
25D7 Right Half Black Circle
25D8 Inverse Bullet
25D9 Inverse White Circle
25E6 White Bullet
25EF Large Circle
25FC Black Medium Square
2600 Black Sun With Rays
2605 Black Star
2606 White Star
2610 Ballot Box
2611 Ballot Box With Check
2612 Ballot Box With X
2615 Hot Beverage
263A White Smiling Face
263B Black Smiling Face
263C White Sun With Rays
263F Mercury
2640 Female Sign
2641 Earth
2642 Male Sign
2643 Jupiter
2644 Saturn
2645 Uranus
2646 Neptune
2647 Pluto
2660 Black Spade Suit
2661 White Heart Suit
2663 Black Club Suit
2665 Black Heart Suit
2666 Black Diamond Suit
2669 Quarter Note
266A Eighth Note
266B Beamed Eighth Notes
266C Beamed Sixteenth Notes
266F Music Sharp Sign
26A0 Warning Sign
2713 Check Mark
2714 Heavy Check Mark
2717 Ballot X
2718 Heavy Ballot X
2752 Upper Right Shadowed White Square
2756 Black Diamond Minus White X
275B Heavy Single Turned Comma Quotation Mark Ornament
275C Heavy Single Comma Quotation Mark Ornament
275D Heavy Double Turned Comma Quotation Mark Ornament
275E Heavy Double Comma Quotation Mark Ornament
275F Heavy Low Single Comma Quotation Mark Ornament
2760 Heavy Low Double Comma Quotation Mark Ornament
2764 Heavy Black Heart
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
27A1 Black Rightwards Arrow
27E6 Mathematical Left White Square Bracket
27E7 Mathematical Right White Square Bracket
27E8 Mathematical Left Angle Bracket
27E9 Mathematical Right Angle Bracket
27EF Mathematical Right Flattened Parenthesis
27F5 Long Leftwards Arrow
27F6 Long Rightwards Arrow
27F7 Long Left Right Arrow
27F8 Long Leftwards Double Arrow
27F9 Long Rightwards Double Arrow
27FA Long Left Right Double Arrow
2913 Downwards Arrow To Bar
2A38 Circled Division Sign
2B05 Leftwards Black Arrow
2B06 Upwards Black Arrow
2B07 Downwards Black Arrow
2B08 North East Black Arrow
2B09 North West Black Arrow
2B0A South East Black Arrow
2B0B South West Black Arrow
2B12 Square With Top Half Black
2B13 Square With Bottom Half Black
2B1B Black Large Square
2B1C White Large Square
2B24 Black Large Circle
2B98 Three-D Top-Lighted Leftwards Equilateral Arrowhead
2B99 Three-D Right-Lighted Upwards Equilateral Arrowhead
2B9A Three-D Top-Lighted Rightwards Equilateral Arrowhead
2B9B Three-D Left-Lighted Downwards Equilateral Arrowhead
2B9C Black Leftwards Equilateral Arrowhead
2B9D Black Upwards Equilateral Arrowhead
2B9E Black Rightwards Equilateral Arrowhead
2B9F Black Downwards Equilateral Arrowhead
2C60 Latin Capital Letter L With Double Bar
2C61 Latin Small Letter L With Double Bar
2C62 Latin Capital Letter L With Middle Tilde
2C63 Latin Capital Letter P With Stroke
2C64 Latin Capital Letter R With Tail
2C65 Latin Small Letter A With Stroke
2C66 Latin Small Letter T With Diagonal Stroke
2C67 Latin Capital Letter H With Descender
2C68 Latin Small Letter H With Descender
2C69 Latin Capital Letter K With Descender
2C6A Latin Small Letter K With Descender
2C6B Latin Capital Letter Z With Descender
2C6C Latin Small Letter Z With Descender
2C6D Latin Capital Letter Alpha
2C6E Latin Capital Letter M With Hook
2C6F Latin Capital Letter Turned A
2C70 Latin Capital Letter Turned Alpha
2C71 Latin Small Letter V With Right Hook
2C72 Latin Capital Letter W With Hook
2C73 Latin Small Letter W With Hook
2C74 Latin Small Letter V With Curl
2C75 Latin Capital Letter Half H
2C76 Latin Small Letter Half H
2C77 Latin Small Letter Tailless Phi
2C78 Latin Small Letter E With Notch
2C79 Latin Small Letter Turned R With Tail
2C7A Latin Small Letter O With Low Ring Inside
2C7B Latin Letter Small Capital Turned E
2C7C Latin Subscript Small Letter J
2C7D Modifier Letter Capital V
2C7E Latin Capital Letter S With Swash Tail
2C7F Latin Capital Letter Z With Swash Tail
2DE0 Combining Cyrillic Letter Be
2DE1 Combining Cyrillic Letter Ve
2DE2 Combining Cyrillic Letter Ghe
2DE3 Combining Cyrillic Letter De
2DE4 Combining Cyrillic Letter Zhe
2DE5 Combining Cyrillic Letter Ze
2DE6 Combining Cyrillic Letter Ka
2DE7 Combining Cyrillic Letter El
2DE8 Combining Cyrillic Letter Em
2DE9 Combining Cyrillic Letter En
2DEA Combining Cyrillic Letter O
2DEB Combining Cyrillic Letter Pe
2DEC Combining Cyrillic Letter Er
2DED Combining Cyrillic Letter Es
2DEE Combining Cyrillic Letter Te
2DEF Combining Cyrillic Letter Ha
2DF0 Combining Cyrillic Letter Tse
2DF1 Combining Cyrillic Letter Che
2DF2 Combining Cyrillic Letter Sha
2DF3 Combining Cyrillic Letter Shcha
2DF4 Combining Cyrillic Letter Fita
2DF5 Combining Cyrillic Letter Es-Te
2DF6 Combining Cyrillic Letter A
2DF7 Combining Cyrillic Letter Ie
2DF8 Combining Cyrillic Letter Djerv
2DF9 Combining Cyrillic Letter Monograph Uk
2DFA Combining Cyrillic Letter Yat
2DFB Combining Cyrillic Letter Yu
2DFC Combining Cyrillic Letter Iotified A
2DFD Combining Cyrillic Letter Little Yus
2DFE Combining Cyrillic Letter Big Yus
2DFF Combining Cyrillic Letter Iotified Big Yus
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
2E1A Hyphen With Diaeresis
2E1B Tilde With Ring Above
2E1C Left Low Paraphrase Bracket
2E1D Right Low Paraphrase Bracket
2E1E Tilde With Dot Above
2E1F Tilde With Dot Below
2E20 Left Vertical Bar With Quill
2E21 Right Vertical Bar With Quill
2E22 Top Left Half Bracket
2E23 Top Right Half Bracket
2E24 Bottom Left Half Bracket
2E25 Bottom Right Half Bracket
2E26 Left Sideways U Bracket
2E27 Right Sideways U Bracket
2E28 Left Double Parenthesis
2E29 Right Double Parenthesis
2E2A Two Dots Over One Dot Punctuation
2E2B One Dot Over Two Dots Punctuation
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
2E36 Dagger With Left Guard
2E37 Dagger With Right Guard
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
2E43 Dash With Left Upturn
2E44 Double Suspension Mark
2E45 Inverted Low Kavyka
2E46 Inverted Low Kavyka With Kavyka Above
2E47 Low Kavyka
2E48 Low Kavyka With Dot
2E49 Double Stacked Comma
2E4A Dotted Solidus
2E4B Triple Dagger
2E4C Medieval Comma
2E4D Paragraphus Mark
2E4E Punctus Elevatus Mark
2E4F Cornish Verse Divider
2E50 Cross Patty With Right Crossbar
2E51 Cross Patty With Left Crossbar
2E52 Tironian Sign Capital Et
2E53 Medieval Exclamation Mark
2E54 Medieval Question Mark
2E55 Left Square Bracket With Stroke
2E56 Right Square Bracket With Stroke
2E57 Left Square Bracket With Double Stroke
2E58 Right Square Bracket With Double Stroke
2E59 Top Half Left Parenthesis
2E5A Top Half Right Parenthesis
2E5B Bottom Half Left Parenthesis
2E5C Bottom Half Right Parenthesis
2E5D Oblique Hyphen
3003 Ditto Mark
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
A650 Cyrillic Capital Letter Yeru With Back Yer
A651 Cyrillic Small Letter Yeru With Back Yer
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
A66F Combining Cyrillic Vzmet
A670 Combining Cyrillic Ten Millions Sign
A671 Combining Cyrillic Hundred Millions Sign
A672 Combining Cyrillic Thousand Millions Sign
A673 Slavonic Asterisk
A674 Combining Cyrillic Letter Ukrainian Ie
A675 Combining Cyrillic Letter I
A676 Combining Cyrillic Letter Yi
A677 Combining Cyrillic Letter U
A678 Combining Cyrillic Letter Hard Sign
A679 Combining Cyrillic Letter Yeru
A67A Combining Cyrillic Letter Soft Sign
A67B Combining Cyrillic Letter Omega
A67C Combining Cyrillic Kavyka
A67D Combining Cyrillic Payerok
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
A68A Cyrillic Capital Letter Te With Middle Hook
A68B Cyrillic Small Letter Te With Middle Hook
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
A69E Combining Cyrillic Letter Ef
A69F Combining Cyrillic Letter Iotified E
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
A720 Modifier Letter Stress And High Tone
A721 Modifier Letter Stress And Low Tone
A722 Latin Capital Letter Egyptological Alef
A723 Latin Small Letter Egyptological Alef
A724 Latin Capital Letter Egyptological Ain
A725 Latin Small Letter Egyptological Ain
A726 Latin Capital Letter Heng
A727 Latin Small Letter Heng
A728 Latin Capital Letter Tz
A729 Latin Small Letter Tz
A72A Latin Capital Letter Tresillo
A72B Latin Small Letter Tresillo
A72C Latin Capital Letter Cuatrillo
A72D Latin Small Letter Cuatrillo
A72E Latin Capital Letter Cuatrillo With Comma
A72F Latin Small Letter Cuatrillo With Comma
A730 Latin Letter Small Capital F
A731 Latin Letter Small Capital S
A732 Latin Capital Letter Aa
A733 Latin Small Letter Aa
A734 Latin Capital Letter Ao
A735 Latin Small Letter Ao
A736 Latin Capital Letter Au
A737 Latin Small Letter Au
A738 Latin Capital Letter Av
A739 Latin Small Letter Av
A73A Latin Capital Letter Av With Horizontal Bar
A73B Latin Small Letter Av With Horizontal Bar
A73C Latin Capital Letter Ay
A73D Latin Small Letter Ay
A73E Latin Capital Letter Reversed C With Dot
A73F Latin Small Letter Reversed C With Dot
A740 Latin Capital Letter K With Stroke
A741 Latin Small Letter K With Stroke
A742 Latin Capital Letter K With Diagonal Stroke
A743 Latin Small Letter K With Diagonal Stroke
A744 Latin Capital Letter K With Stroke And Diagonal Stroke
A745 Latin Small Letter K With Stroke And Diagonal Stroke
A746 Latin Capital Letter Broken L
A747 Latin Small Letter Broken L
A748 Latin Capital Letter L With High Stroke
A749 Latin Small Letter L With High Stroke
A74A Latin Capital Letter O With Long Stroke Overlay
A74B Latin Small Letter O With Long Stroke Overlay
A74C Latin Capital Letter O With Loop
A74D Latin Small Letter O With Loop
A74E Latin Capital Letter Oo
A74F Latin Small Letter Oo
A750 Latin Capital Letter P With Stroke Through Descender
A751 Latin Small Letter P With Stroke Through Descender
A752 Latin Capital Letter P With Flourish
A753 Latin Small Letter P With Flourish
A754 Latin Capital Letter P With Squirrel Tail
A755 Latin Small Letter P With Squirrel Tail
A756 Latin Capital Letter Q With Stroke Through Descender
A757 Latin Small Letter Q With Stroke Through Descender
A758 Latin Capital Letter Q With Diagonal Stroke
A759 Latin Small Letter Q With Diagonal Stroke
A75A Latin Capital Letter R Rotunda
A75B Latin Small Letter R Rotunda
A75C Latin Capital Letter Rum Rotunda
A75D Latin Small Letter Rum Rotunda
A75E Latin Capital Letter V With Diagonal Stroke
A75F Latin Small Letter V With Diagonal Stroke
A760 Latin Capital Letter Vy
A761 Latin Small Letter Vy
A762 Latin Capital Letter Visigothic Z
A763 Latin Small Letter Visigothic Z
A764 Latin Capital Letter Thorn With Stroke
A765 Latin Small Letter Thorn With Stroke
A766 Latin Capital Letter Thorn With Stroke Through Descender
A767 Latin Small Letter Thorn With Stroke Through Descender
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
A78E Latin Small Letter L With Retroflex Hook And Belt
A78F Latin Letter Sinological Dot
A790 Latin Capital Letter N With Descender
A791 Latin Small Letter N With Descender
A792 Latin Capital Letter C With Bar
A793 Latin Small Letter C With Bar
A794 Latin Small Letter C With Palatal Hook
A795 Latin Small Letter H With Palatal Hook
A796 Latin Capital Letter B With Flourish
A797 Latin Small Letter B With Flourish
A798 Latin Capital Letter F With Stroke
A799 Latin Small Letter F With Stroke
A79A Latin Capital Letter Volapuk Ae
A79B Latin Small Letter Volapuk Ae
A79C Latin Capital Letter Volapuk Oe
A79D Latin Small Letter Volapuk Oe
A79E Latin Capital Letter Volapuk Ue
A79F Latin Small Letter Volapuk Ue
A7A0 Latin Capital Letter G With Oblique Stroke
A7A1 Latin Small Letter G With Oblique Stroke
A7A2 Latin Capital Letter K With Oblique Stroke
A7A3 Latin Small Letter K With Oblique Stroke
A7A4 Latin Capital Letter N With Oblique Stroke
A7A5 Latin Small Letter N With Oblique Stroke
A7A6 Latin Capital Letter R With Oblique Stroke
A7A7 Latin Small Letter R With Oblique Stroke
A7A8 Latin Capital Letter S With Oblique Stroke
A7A9 Latin Small Letter S With Oblique Stroke
A7AA Latin Capital Letter H With Hook
A7AB Latin Capital Letter Reversed Open E
A7AC Latin Capital Letter Script G
A7AD Latin Capital Letter L With Belt
A7AE Latin Capital Letter Small Capital I
A7AF Latin Letter Small Capital Q
A7B0 Latin Capital Letter Turned K
A7B1 Latin Capital Letter Turned T
A7B2 Latin Capital Letter J With Crossed-Tail
A7B3 Latin Capital Letter Chi
A7B4 Latin Capital Letter Beta
A7B5 Latin Small Letter Beta
A7B6 Latin Capital Letter Omega
A7B7 Latin Small Letter Omega
A7B8 Latin Capital Letter U With Stroke
A7B9 Latin Small Letter U With Stroke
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
A7C4 Latin Capital Letter C With Palatal Hook
A7C5 Latin Capital Letter S With Hook
A7C6 Latin Capital Letter Z With Palatal Hook
A7C7 Latin Capital Letter D With Short Stroke Overlay
A7C8 Latin Small Letter D With Short Stroke Overlay
A7C9 Latin Capital Letter S With Short Stroke Overlay
A7CA Latin Small Letter S With Short Stroke Overlay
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
A7F8 Modifier Letter Capital H With Stroke
A7F9 Modifier Letter Small Ligature Oe
A7FA Latin Letter Small Capital Turned M
A7FB Latin Epigraphic Letter Reversed F
A7FC Latin Epigraphic Letter Reversed P
A7FD Latin Epigraphic Letter Inverted M
A7FE Latin Epigraphic Letter I Longa
A7FF Latin Epigraphic Letter Archaic M
A8FF Devanagari Vowel Sign Ay
A92E Kayah Li Sign Cwi
AB30 Latin Small Letter Barred Alpha
AB31 Latin Small Letter A Reversed-Schwa
AB32 Latin Small Letter Blackletter E
AB33 Latin Small Letter Barred E
AB34 Latin Small Letter E With Flourish
AB35 Latin Small Letter Lenis F
AB36 Latin Small Letter Script G With Crossed-Tail
AB37 Latin Small Letter L With Inverted Lazy S
AB38 Latin Small Letter L With Double Middle Tilde
AB39 Latin Small Letter L With Middle Ring
AB3A Latin Small Letter M With Crossed-Tail
AB3B Latin Small Letter N With Crossed-Tail
AB3C Latin Small Letter Eng With Crossed-Tail
AB3D Latin Small Letter Blackletter O
AB3E Latin Small Letter Blackletter O With Stroke
AB3F Latin Small Letter Open O With Stroke
AB40 Latin Small Letter Inverted Oe
AB41 Latin Small Letter Turned Oe With Stroke
AB42 Latin Small Letter Turned Oe With Horizontal Stroke
AB43 Latin Small Letter Turned O Open-O
AB44 Latin Small Letter Turned O Open-O With Stroke
AB45 Latin Small Letter Stirrup R
AB46 Latin Letter Small Capital R With Right Leg
AB47 Latin Small Letter R Without Handle
AB48 Latin Small Letter Double R
AB49 Latin Small Letter R With Crossed-Tail
AB4A Latin Small Letter Double R With Crossed-Tail
AB4B Latin Small Letter Script R
AB4C Latin Small Letter Script R With Ring
AB4D Latin Small Letter Baseline Esh
AB4E Latin Small Letter U With Short Right Leg
AB4F Latin Small Letter U Bar With Short Right Leg
AB50 Latin Small Letter Ui
AB51 Latin Small Letter Turned Ui
AB52 Latin Small Letter U With Left Hook
AB53 Latin Small Letter Chi
AB54 Latin Small Letter Chi With Low Right Ring
AB55 Latin Small Letter Chi With Low Left Serif
AB56 Latin Small Letter X With Low Right Ring
AB57 Latin Small Letter X With Long Left Leg
AB58 Latin Small Letter X With Long Left Leg And Low Right Ring
AB59 Latin Small Letter X With Long Left Leg With Serif
AB5A Latin Small Letter Y With Short Right Leg
AB5B Modifier Breve With Inverted Breve
AB5C Modifier Letter Small Heng
AB5D Modifier Letter Small L With Inverted Lazy S
AB5E Modifier Letter Small L With Middle Tilde
AB5F Modifier Letter Small U With Left Hook
AB60 Latin Small Letter Sakha Yat
AB61 Latin Small Letter Iotified E
AB62 Latin Small Letter Open Oe
AB63 Latin Small Letter Uo
AB64 Latin Small Letter Inverted Alpha
AB65 Greek Letter Small Capital Omega
AB66 Latin Small Letter Dz Digraph With Retroflex Hook
AB67 Latin Small Letter Ts Digraph With Retroflex Hook
AB68 Latin Small Letter Turned R With Middle Tilde
AB69 Modifier Letter Small Turned W
AB6A Modifier Letter Left Tack
AB6B Modifier Letter Right Tack
FB00 Latin Small Ligature Ff
FB01 Latin Small Ligature Fi
FB02 Latin Small Ligature Fl
FB03 Latin Small Ligature Ffi
FB04 Latin Small Ligature Ffl
FB05 Latin Small Ligature Long S T
FB06 Latin Small Ligature St
FB1D Hebrew Letter Yod With Hiriq
FB1E Hebrew Point Judeo-Spanish Varika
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
FB2A Hebrew Letter Shin With Shin Dot
FB2B Hebrew Letter Shin With Sin Dot
FB2C Hebrew Letter Shin With Dagesh And Shin Dot
FB2D Hebrew Letter Shin With Dagesh And Sin Dot
FB2E Hebrew Letter Alef With Patah
FB2F Hebrew Letter Alef With Qamats
FB30 Hebrew Letter Alef With Mapiq
FB31 Hebrew Letter Bet With Dagesh
FB32 Hebrew Letter Gimel With Dagesh
FB33 Hebrew Letter Dalet With Dagesh
FB34 Hebrew Letter He With Mapiq
FB35 Hebrew Letter Vav With Dagesh
FB36 Hebrew Letter Zayin With Dagesh
FB38 Hebrew Letter Tet With Dagesh
FB39 Hebrew Letter Yod With Dagesh
FB3A Hebrew Letter Final Kaf With Dagesh
FB3B Hebrew Letter Kaf With Dagesh
FB3C Hebrew Letter Lamed With Dagesh
FB3E Hebrew Letter Mem With Dagesh
FB40 Hebrew Letter Nun With Dagesh
FB41 Hebrew Letter Samekh With Dagesh
FB43 Hebrew Letter Final Pe With Dagesh
FB44 Hebrew Letter Pe With Dagesh
FB46 Hebrew Letter Tsadi With Dagesh
FB47 Hebrew Letter Qof With Dagesh
FB48 Hebrew Letter Resh With Dagesh
FB49 Hebrew Letter Shin With Dagesh
FB4A Hebrew Letter Tav With Dagesh
FB4B Hebrew Letter Vav With Holam
FB4C Hebrew Letter Bet With Rafe
FB4D Hebrew Letter Kaf With Rafe
FB4E Hebrew Letter Pe With Rafe
FB4F Hebrew Ligature Alef Lamed
FE00 Variation Selector-1
FE20 Combining Ligature Left Half
FE21 Combining Ligature Right Half
FE22 Combining Double Tilde Left Half
FE23 Combining Double Tilde Right Half
FE24 Combining Macron Left Half
FE25 Combining Macron Right Half
FE26 Combining Conjoining Macron
FE27 Combining Ligature Left Half Below
FE28 Combining Ligature Right Half Below
FE29 Combining Tilde Left Half Below
FE2A Combining Tilde Right Half Below
FE2B Combining Macron Left Half Below
FE2C Combining Macron Right Half Below
FE2D Combining Conjoining Macron Below
FE2E Combining Cyrillic Titlo Left Half
FE2F Combining Cyrillic Titlo Right Half
FFFC Object Replacement Character
FFFD Replacement Character
10780 Modifier Letter Small Capital Aa
10781 Modifier Letter Superscript Triangular Colon
10782 Modifier Letter Superscript Half Triangular Colon
10783 Modifier Letter Small Ae
10784 Modifier Letter Small Capital B
10785 Modifier Letter Small B With Hook
10787 Modifier Letter Small Dz Digraph
10788 Modifier Letter Small Dz Digraph With Retroflex Hook
10789 Modifier Letter Small Dz Digraph With Curl
1078A Modifier Letter Small Dezh Digraph
1078B Modifier Letter Small D With Tail
1078C Modifier Letter Small D With Hook
1078D Modifier Letter Small D With Hook And Tail
1078E Modifier Letter Small Reversed E
1078F Modifier Letter Small Closed Reversed Open E
10790 Modifier Letter Small Feng Digraph
10791 Modifier Letter Small Rams Horn
10792 Modifier Letter Small Capital G
10793 Modifier Letter Small G With Hook
10794 Modifier Letter Small Capital G With Hook
10795 Modifier Letter Small H With Stroke
10796 Modifier Letter Small Capital H
10797 Modifier Letter Small Heng With Hook
10798 Modifier Letter Small Dotless J With Stroke And Hook
10799 Modifier Letter Small Ls Digraph
1079A Modifier Letter Small Lz Digraph
1079B Modifier Letter Small L With Belt
1079C Modifier Letter Small Capital L With Belt
1079D Modifier Letter Small L With Retroflex Hook And Belt
1079E Modifier Letter Small Lezh
1079F Modifier Letter Small Lezh With Retroflex Hook
107A0 Modifier Letter Small Turned Y
107A1 Modifier Letter Small Turned Y With Belt
107A2 Modifier Letter Small O With Stroke
107A3 Modifier Letter Small Capital Oe
107A4 Modifier Letter Small Closed Omega
107A5 Modifier Letter Small Q
107A6 Modifier Letter Small Turned R With Long Leg
107A7 Modifier Letter Small Turned R With Long Leg And Retroflex Hook
107A8 Modifier Letter Small R With Tail
107A9 Modifier Letter Small R With Fishhook
107AA Modifier Letter Small Capital R
107AB Modifier Letter Small Tc Digraph With Curl
107AC Modifier Letter Small Ts Digraph
107AD Modifier Letter Small Ts Digraph With Retroflex Hook
107AE Modifier Letter Small Tesh Digraph
107AF Modifier Letter Small T With Retroflex Hook
107B0 Modifier Letter Small V With Right Hook
107B2 Modifier Letter Small Capital Y
107B3 Modifier Letter Glottal Stop With Stroke
107B4 Modifier Letter Reversed Glottal Stop With Stroke
107B5 Modifier Letter Bilabial Click
107B6 Modifier Letter Dental Click
107B7 Modifier Letter Lateral Click
107B8 Modifier Letter Alveolar Click
107B9 Modifier Letter Retroflex Click With Retroflex Hook
107BA Modifier Letter Small S With Curl
1DF00 Latin Small Letter Feng Digraph With Trill
1DF01 Latin Small Letter Reversed Script G
1DF02 Latin Letter Small Capital Turned G
1DF03 Latin Small Letter Reversed K
1DF04 Latin Letter Small Capital L With Belt
1DF05 Latin Small Letter Lezh With Retroflex Hook
1DF06 Latin Small Letter Turned Y With Belt
1DF07 Latin Small Letter Reversed Eng
1DF08 Latin Small Letter Turned R With Long Leg And Retroflex Hook
1DF09 Latin Small Letter T With Hook And Retroflex Hook
1DF0A Latin Letter Retroflex Click With Retroflex Hook
1DF0B Latin Small Letter Esh With Double Bar
1DF0C Latin Small Letter Esh With Double Bar And Curl
1DF0D Latin Small Letter Turned T With Curl
1DF0E Latin Letter Inverted Glottal Stop With Curl
1DF0F Latin Letter Stretched C With Curl
1DF10 Latin Letter Small Capital Turned K
1DF11 Latin Small Letter L With Fishhook
1DF12 Latin Small Letter Dezh Digraph With Palatal Hook
1DF13 Latin Small Letter L With Belt And Palatal Hook
1DF14 Latin Small Letter Eng With Palatal Hook
1DF15 Latin Small Letter Turned R With Palatal Hook
1DF16 Latin Small Letter R With Fishhook And Palatal Hook
1DF17 Latin Small Letter Tesh Digraph With Palatal Hook
1DF18 Latin Small Letter Ezh With Palatal Hook
1DF19 Latin Small Letter Dezh Digraph With Retroflex Hook
1DF1A Latin Small Letter I With Stroke And Retroflex Hook
1DF1B Latin Small Letter O With Retroflex Hook
1DF1C Latin Small Letter Tesh Digraph With Retroflex Hook
1DF1D Latin Small Letter C With Retroflex Hook
1DF1E Latin Small Letter S With Curl
1F10D Circled Zero With Slash
1F10E Circled Anticlockwise Arrow
1F10F Circled Dollar Sign With Overlaid Backslash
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
1F16E Circled C With Overlaid Backslash
1F16F Circled Human Figure
1F4A9 Pile Of Poo
1F512 Lock
1F748 Alchemical Symbol For Tincture
1F850 Leftwards Sans-Serif Arrow
1F852 Rightwards Sans-Serif Arrow
1F916 Robot Face
`;

/** The names by code point in hex, with four digits at least. */
const NAME_BY_CODE: ReadonlyMap<string, string> = new Map(
	NAMES.trim()
		.split("\n")
		.map((line) => {
			const space = line.indexOf(" ");
			return [line.slice(0, space), line.slice(space + 1)];
		}),
);

/** The Unicode name of the character whose code point in hex is `code`, such as Euro Sign for 20AC, or undefined for one that no bundled font holds. */
export function characterName(code: string): string | undefined {
	return NAME_BY_CODE.get(code);
}
