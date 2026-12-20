// How something said is cut into the pieces that have a clip each (voice.js
// plays them, tools/voice-lines.mjs lists them: both use this, so they agree).
//
// A piece is a whole sentence where there is a clip of it. Otherwise the
// sentence is cut round its numbers ("It took us" · "23 metres" · "to stop."),
// which have clips of their own.

// A number, with what it counts and the word that leads up to it where they are
// said in one breath: "In 200 metres", "23 yards", "87 out of 100", "junction 4".
// (Not the number in a road's name: "the A12" is a word.)
const UNIT = "metres|yards|kilometres an hour|miles an hour|out of 100|big steps";
const NUMBER = new RegExp(`(^|[^A-Za-z0-9])((?:(?:in|junction) )?\\d+(?: (?:${UNIT})\\b)?)`, "gi");

// The sentences of something said.
export function sentences(text) {
  return (String(text).match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)|[.!?]+/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

// A sentence cut round its numbers: [{ text } or { text, number: true }].
export function cut(sentence) {
  const out = [];
  const words = (t) => /[a-z0-9]/i.test(t) && out.push({ text: t.trim() });
  let from = 0;
  for (const m of sentence.matchAll(NUMBER)) {
    const at = m.index + m[1].length;
    words(sentence.slice(from, at));
    out.push({ text: m[2], number: true });
    from = at + m[2].length;
  }
  words(sentence.slice(from));
  return out;
}

// The name a piece's clip goes by: its words, small letters, one space between.
const tidy = (text) => String(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").replace(/^[\s,;:]+|[\s,;:]+$/g, "");
export function keyOf(text) {
  const s = tidy(text);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// The words as the voice should read them: the buttons' names are written in
// capitals on the screen ("press GAS"), which a voice spells out letter by letter.
const SPELT = new Set(["USA", "UK", "OK"]);
export function spoken(text) {
  return String(text)
    .trim()
    .replace(/^[\s,;:]+|[\s,;:]+$/g, "")
    .replace(/\b[A-Z]{2,}\b/g, (w) => (SPELT.has(w) ? w : w.toLowerCase()))
    .replace(/km\/h/g, "kilometres an hour")
    .replace(/\bmph\b/g, "miles an hour")
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

// Everything that needs a clip for this to be said: [{ text, number? }].
export function pieces(text) {
  return sentences(text).flatMap((s) => (/\d/.test(s) ? cut(s) : [{ text: s }]));
}
