// Speaking aloud: the driving teacher (lessons.js) and the sat nav
// (navGuide.js). Only with a voice that's on the iPad itself: nothing is sent
// anywhere. With no such voice, the words are on the screen anyway.

export function speak(text) {
  const s = window.speechSynthesis;
  if (!s || typeof SpeechSynthesisUtterance === "undefined") return;
  try {
    s.cancel();
    const local = s.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
    const british = local.filter((v) => /GB/i.test(v.lang));
    const voice = british.find((v) => /serena|kate|martha|stephanie|hazel/i.test(v.name)) ?? british[0] ?? local[0];
    if (!voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    s.speak(u);
  } catch {
    // (No voice.)
  }
}

export function hush() {
  window.speechSynthesis?.cancel();
}

// A distance in words, to the nearest 50: "200 metres", or yards.
export function farWords(m, units) {
  if (units === "mph") return `${Math.max(50, Math.round((m * 1.0936) / 50) * 50)} yards`;
  return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
}
