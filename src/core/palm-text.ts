/**
 * Text on a Palm OS 3 or 4 handheld with a Western locale is stored in the
 * Palm Latin character set, which matches Windows-1252 closely enough for
 * To Do items. Characters it cannot hold are written as "?".
 */

// Windows-1252 bytes 0x80 to 0x9F, which differ from Latin-1.
const HIGH: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020,
  0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152,
  0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022,
  0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};
const REVERSE = new Map<number, number>(Object.entries(HIGH).map(([b, c]) => [c, Number(b)]));

export function decodePalmText(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(HIGH[b] ?? b);
  return s;
}

export function encodePalmText(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code === 0x0a || code === 0x09 || (code >= 0x20 && code < 0x80) || (code >= 0xa0 && code <= 0xff)) {
      out.push(code);
    } else if (REVERSE.has(code)) {
      out.push(REVERSE.get(code)!);
    } else if (code === 0x0d) {
      // Palm OS uses a bare line feed for new lines; drop carriage returns.
    } else {
      out.push(0x3f);
    }
  }
  return Uint8Array.from(out);
}
