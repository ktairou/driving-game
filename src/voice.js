// Speaking aloud: the driving teacher (lessons.js), the sat nav (navGuide.js)
// and the score when you get home (driveScore.js).
//
// In a real-sounding voice: every sentence the game can say was read out ahead
// of time by a voice model on a PC (tools/voice-lines.mjs lists them,
// tools/voice-make.py makes the clips), and the clips come with the game in
// one file. What is to be said is cut into those sentences, and a sentence with
// a number in it round the number (voiceCut.js), and the clips are played one
// after another. Nothing is sent anywhere.
//
// Until the clips have arrived, or for anything there is no clip of, it falls
// back on the voice that's on the iPad itself (the robot-sounding one). With
// no voice at all, the words are on the screen anyway.
import { pieces, keyOf } from "./voiceCut.js";
import { report } from "./report.js";

const NAME = "fable"; // the voice (public/assets/voice)
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const GAP = 0.16; // seconds of quiet after a sentence
const JOIN = 0.02; // and where a sentence was cut round a number
const LOUD = 1.15; // (louder, and it comes out harsh: the clips are loud already)

let audio = null; // the game's sound (audio.js): its clock, and where to play
let pack = null; // every clip, one after another
let index = null; // { name: [where it starts, how long] }
let out = null; // the volume knob the clips play through
let turn = 0; // (goes up each time something new is said, or it is hushed)
let playing = [];
const decoded = new Map(); // the last few clips, ready to play

// Fetches the clips (12 MB, once the game is running: they aren't needed to start).
export async function loadVoice(gameAudio) {
  audio = gameAudio;
  try {
    const [list, clips] = await Promise.all([fetch(`assets/voice/${NAME}.json${STAMP}`), fetch(`assets/voice/${NAME}.bin${STAMP}`)]);
    if (!list.ok || !clips.ok) throw new Error(`${list.status} ${clips.status}`);
    const names = await list.json();
    pack = await clips.arrayBuffer();
    index = names;
    report.add("info", `Voice clips ready (${Object.keys(index).length})`);
  } catch (err) {
    report.add("error", `The voice clips couldn't be fetched: ${err?.message ?? err}`);
  }
}

// The clips for this, or null if any is missing: [{ at: [start, length], gap }].
function clipsFor(text) {
  if (!index) return null;
  const list = pieces(text);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const at = index[keyOf(list[i].text)];
    if (!at) return missed(text, list[i].text);
    out.push({ at, gap: /[.!?]$/.test(list[i].text) ? GAP : JOIN });
  }
  return out.length ? out : null;
}
// (For a tester: what had no clip, and what is going on.)
export const misses = [];
export const voiceState = () => ({ ready: !!index, clips: index ? Object.keys(index).length : 0, playing: playing.length, misses: misses.length, loud: out?.gain.value ?? null, into: out ? audio.voiceOut === audio.master ? "master" : "past it" : null });
function missed(text, piece) {
  if (misses.length < 200 && !misses.some((m) => m[1] === piece)) {
    misses.push([text, piece]);
    // (So it can be found and made: Settings > Problem report.)
    report.add("info", `No voice clip for "${piece}"`);
  }
  return null;
}

function decode(ctx, [from, length]) {
  if (decoded.has(from)) return Promise.resolve(decoded.get(from));
  return new Promise((done, fail) => {
    // (Its own copy: decoding takes the bytes away. The older way of asking, which every iPad has.)
    ctx.decodeAudioData(
      pack.slice(from, from + length),
      (buffer) => {
        decoded.set(from, buffer);
        if (decoded.size > 12) decoded.delete(decoded.keys().next().value);
        done(buffer);
      },
      fail,
    );
  });
}

async function play(list, text, mine) {
  const ctx = audio.ctx;
  try {
    const buffers = await Promise.all(list.map((c) => decode(ctx, c.at)));
    if (mine !== turn) return; // (something newer is being said, or it was hushed)
    if (!out) {
      out = ctx.createGain();
      out.gain.value = LOUD;
      out.connect(audio.voiceOut);
    }
    let when = ctx.currentTime + 0.04;
    buffers.forEach((buffer, i) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(out);
      s.start(when);
      playing.push(s);
      when += buffer.duration + list[i].gap;
    });
  } catch (err) {
    // (A clip that won't play: say it the old way.)
    report.add("error", `A voice clip wouldn't play (${err?.message ?? err}): "${String(text).slice(0, 60)}"`);
    if (mine === turn) robot(text);
  }
}

function stopClips() {
  for (const s of playing) {
    try {
      s.stop();
      s.disconnect();
    } catch {}
  }
  playing = [];
}

// The voice that's on the iPad itself.
function robot(text) {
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

export function speak(text) {
  hush();
  const mine = turn;
  const list = audio?.ctx?.state === "running" ? clipsFor(text) : null;
  if (list) play(list, text, mine);
  else robot(text);
}

export function hush() {
  turn++;
  stopClips();
  try {
    window.speechSynthesis?.cancel();
  } catch {}
}

// A distance in words, to the nearest 50: "200 metres", or yards.
export function farWords(m, units) {
  if (units === "mph") return `${Math.max(50, Math.round((m * 1.0936) / 50) * 50)} yards`;
  return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
}
