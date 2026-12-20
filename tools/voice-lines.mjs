// Lists every sentence the game says aloud (the driving teacher, the sat nav,
// the score when you get home), by reading the code that says them, so that a
// clip of each can be made in a real-sounding voice (tools/voice-make.py) and
// played by src/voice.js.
//
//   node tools/voice-lines.mjs [--out tools/.cache/voice/lines.json] [--list]
//
// It finds what is said (a `say`, `hint` or `intro` of a lesson, anything handed
// to say() or speak()), and works out every form it can take: both arms of an
// `a ? "x" : "y"`, each value a name can hold. What it can't work out by itself
// is in SAID below (by the words of the code); anything still unknown is listed
// as "UNKNOWN", and nothing is written until there is none.
//
// Numbers that can be anything (a distance driven, a score) are left as a mark
// in braces ({metres}, {score}...): the sentence is cut there into pieces, and the
// number has clips of its own (NUMBERS below). src/voice.js cuts what it is asked
// to say the same way.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst } from "rolldown/parseAst";
import { pieces, keyOf, spoken } from "../src/voiceCut.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (name, def) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : def);
const OUT = path.resolve(root, opt("out", "tools/.cache/voice/lines.json"));

const FILES = ["lessons.js", "lessonExtra.js", "lessonMore.js", "lessonList.js", "navGuide.js", "driveScore.js", "main.js", "directions.js"];
// Where something said starts: a property with one of these names...
const KEYS = new Set(["say", "hint", "intro"]);
// ...or the first thing handed to one of these.
const CALLS = /^(speak|say|_speak)$/;

const SIDES = ["left", "right"];
const NTH = ["first", "second", "third", "fourth", "fifth"];
// The roads with a number that a direction can name ("onto the M1"): filled in from the plans below.
let REFS = [];
// What a direction is in words (directions.js inWords), every form.
function directionWords() {
  const out = [];
  const onto = ["", ...REFS.map((r) => ` onto the ${r}`)];
  for (const o of onto) {
    for (const s of SIDES) out.push(`turn ${s}${o}`);
    for (const n of NTH) out.push(`at the roundabout, take the ${n} exit${o && `,${o}`}`);
  }
  for (const s of SIDES) out.push(`turn ${s} onto the slip road`);
  out.push("join the motorway", "leave the motorway", "you'll arrive");
  for (let j = 1; j <= 12; j++) out.push(`leave the motorway at junction ${j}`);
  return out;
}

// What the code's own words stand for, where it can't be worked out from the file.
// (A number that can be anything is given as one example: the sentence is cut
// round it, and the numbers have clips of their own: NUMBERS.)
const PASSED_ON = []; // (said by whoever handed it over: found there)
const SAID = {
  text: PASSED_ON,
  "this.step.say()": PASSED_ON,
  "this.step.say": PASSED_ON,
  "this.step.hint": PASSED_ON,
  "this.waiting": PASSED_ON,
  "FAULTS[kind].say": PASSED_ON,
  "lesson.intro": PASSED_ON,
  "d.side": SIDES,
  side: SIDES,
  "school.indicators.side": SIDES,
  "d.number": ["4"],
  "words[0].toUpperCase()": [""],
  "scoreOf(t.faults, t.km)": ["87"],
  "Math.max(2, Math.round(left))": ["5"],
  "shop.name": ["Tesco", "Smyths Toys", "Pets at Home", "Harry Ramsden's"], // (the first big shop in Britain: world/bigShops.js)
};
const speeds = new Set(); // every speed (km/h) that is said
const RULES = [
  [/^(inWords\(\w+\)|words\.slice\(1\))$/, () => directionWords()],
  [/^farWords\(/, () => ["200 metres", "200 yards"]],
  [/\.distance\(\w+\)$/, () => ["23 metres", "23 yards"]],
  [
    /\._speed\((.+)\)$/,
    ({ n, next }) => {
      const out = [];
      for (const v of next(n.arguments[0])) {
        const kmh = +v;
        if (!Number.isFinite(kmh)) throw new Error(`a speed that isn't a number: ${v}`);
        speeds.add(kmh);
        out.push(`${kmh} kilometres an hour`, `${Math.round((kmh * 0.621371) / 5) * 5} miles an hour`);
      }
      return out;
    },
  ],
  [/^t\.name$/, () => FOREST_NAMES],
];
let FOREST_NAMES = [];

// The numbers that have a clip, each as it is said (voiceCut.js cuts them out the same way).
function numbers() {
  const out = [];
  for (let m = 50; m <= 1000; m += 50) out.push(`In ${m} metres`, `In ${m} yards`); // (farWords: to the nearest 50)
  for (let m = 0; m <= 300; m++) out.push(`${m} metres`, `${m} yards`); // (how far it took to stop)
  for (const kmh of speeds) out.push(`${kmh} kilometres an hour`, `${Math.round((kmh * 0.621371) / 5) * 5} miles an hour`);
  for (let s = 0; s <= 100; s++) out.push(`${s} out of 100`);
  for (let n = 2; n <= 12; n++) out.push(`${n} big steps`);
  for (let j = 1; j <= 15; j++) out.push(`junction ${j}`);
  return out;
}

// ---------- Reading the code ----------
const MAX = 6000; // forms of one thing said, at most
const inside = (a, b) => a.start >= b.start && a.end <= b.end;
class File {
  constructor(name, text) {
    this.name = name;
    this.text = text;
    this.ast = parseAst(text);
    this.sets = new Map(); // name -> [{ node: what it is set to, scope: the function it is declared in (null: the file) }]
    this.funcs = new Map(); // name -> [function nodes]
    this.calls = new Map(); // name -> [call nodes]
    this.fns = []; // every function, for finding the one round a place
    this.parent = new Map();
    this.walk(this.ast, (n, parent) => {
      this.parent.set(n, parent);
      if (/Function/.test(n.type)) {
        this.fns.push(n);
        const name = n.id?.name ?? (parent?.type === "VariableDeclarator" ? parent.id.name : parent?.type === "MethodDefinition" || parent?.type === "Property" ? parent.key.name ?? parent.key.value : null);
        if (name) this.push(this.funcs, name, n);
      }
      if (n.type === "VariableDeclarator" && n.id.type === "Identifier") this.push(this.sets, n.id.name, { node: n.init, at: n, declared: true });
      if (n.type === "AssignmentExpression" && n.left.type === "Identifier") this.push(this.sets, n.left.name, { node: n.right, at: n });
      if (n.type === "CallExpression") {
        const c = n.callee;
        const name = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed ? c.property.name : null;
        if (name) this.push(this.calls, name, n);
      }
    });
  }
  push(map, k, v) {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
  walk(node, fn, parent = null) {
    if (!node || typeof node.type !== "string") return;
    fn(node, parent);
    for (const k in node) {
      const v = node[k];
      if (Array.isArray(v)) for (const c of v) this.walk(c, fn, node);
      else if (v && typeof v.type === "string") this.walk(v, fn, node);
    }
  }
  // The functions round a place, innermost first.
  round(n) {
    return this.fns.filter((f) => inside(n, f) && f !== n).sort((a, b) => a.end - a.start - (b.end - b.start));
  }
  src(n) {
    return this.text.slice(n.start, n.end);
  }
  line(n) {
    return this.text.slice(0, n.start).split("\n").length;
  }
  // What a name can hold at a place: what it is set to in the nearest function
  // that declares it, or, if it is something a function is given, what its callers give.
  holds(id) {
    const shells = [...this.round(id), this.ast];
    for (const shell of shells) {
      // (Something it is given?)
      if (shell !== this.ast) {
        const i = shell.params.findIndex((p) => (p.type === "AssignmentPattern" ? p.left : p).name === id.name);
        if (i >= 0) {
          const out = [];
          const p = shell.params[i];
          if (p.type === "AssignmentPattern") out.push({ node: p.right });
          const names = [...this.funcs].filter(([, list]) => list.includes(shell)).map(([name]) => name);
          for (const name of names) {
            for (const call of this.calls.get(name) ?? []) {
              // (Another function of the same name, somewhere else, isn't this one.)
              if (call.callee.type === "Identifier" && !this.holds(call.callee)?.some((s) => s.node === shell) && this.funcs.get(name).length > 1) continue;
              if (call.arguments[i]) out.push({ node: call.arguments[i] });
            }
          }
          return out;
        }
        // One of a row's parts, in rows.map(([a, b, c]) => ...): that part of every row.
        for (const p of shell.params) {
          if (p.type !== "ArrayPattern") continue;
          const j = p.elements.findIndex((e) => e?.name === id.name);
          const call = this.parent.get(shell);
          if (j < 0 || call?.type !== "CallExpression" || call.callee.property?.name !== "map" || call.callee.object.type !== "Identifier") continue;
          const out = [];
          for (const rows of this.holds(call.callee.object) ?? []) {
            if (rows.node?.type !== "ArrayExpression") return null;
            for (const row of rows.node.elements) if (row.type === "ArrayExpression" && row.elements[j]) out.push({ node: row.elements[j] });
          }
          return out;
        }
      }
      const mine = (this.sets.get(id.name) ?? []).filter((s) => s.declared && inside(s.at, shell) && this.round(s.at)[0] === (shell === this.ast ? undefined : shell));
      if (mine.length) return (this.sets.get(id.name) ?? []).filter((s) => inside(s.at, shell));
    }
    return null;
  }
}

const unknown = new Map(); // code -> where
const cross = (a, b) => {
  const out = [];
  for (const x of a) for (const y of b) out.push(x + y);
  if (out.length > MAX) throw new Error(`too many forms (${out.length})`);
  return out;
};
const uniq = (a) => [...new Set(a)];

// Every string this piece of code can come to. `env`: what some names stand for just here.
function forms(f, n, env = new Map(), depth = 0) {
  if (!n) return [""];
  if (depth > 14) return ["{?}"];
  const next = (m, e = env) => forms(f, m, e, depth + 1);
  const code = f.src(n).replace(/\s+/g, " ");
  if (n.type === "Identifier" && env.has(n.name)) return env.get(n.name);
  const told = SAID[`${f.name}:${code}`] ?? SAID[code];
  if (told !== undefined) return told;
  for (const [re, fn] of RULES) {
    const m = re.exec(code);
    if (m) return fn({ f, n, m, env, next });
  }
  switch (n.type) {
    case "Literal":
      return [n.value == null ? "" : String(n.value)];
    case "TemplateLiteral": {
      let out = [n.quasis[0].value.cooked];
      n.expressions.forEach((e, i) => {
        out = cross(cross(out, uniq(next(e))), [n.quasis[i + 1].value.cooked]);
      });
      return uniq(out);
    }
    case "ConditionalExpression":
      return uniq([...next(n.consequent), ...next(n.alternate)]);
    case "LogicalExpression":
      if (n.operator === "&&") return uniq([...next(n.right), ""]);
      return uniq([...next(n.left), ...next(n.right)]);
    case "BinaryExpression":
      if (n.operator === "+") return uniq(cross(next(n.left), next(n.right)));
      break;
    case "ParenthesizedExpression":
      return next(n.expression);
    case "ArrowFunctionExpression":
    case "FunctionExpression": {
      if (n.body.type !== "BlockStatement") return next(n.body);
      const out = [];
      f.walk(n.body, (m) => m.type === "ReturnStatement" && m.argument && out.push(...next(m.argument)));
      return uniq(out);
    }
    case "ArrayExpression":
      return uniq(n.elements.flatMap((e) => next(e)));
    case "Identifier": {
      if (n.name === "undefined") return [""];
      const set = f.holds(n);
      if (set?.length) return uniq(set.filter((s) => s.node).flatMap((s) => next(s.node)));
      break;
    }
    case "MemberExpression":
      // One of a list: LIST[i].
      if (n.computed && n.object.type === "Identifier" && f.holds(n.object)?.every((s) => s.node.type === "ArrayExpression")) return next(n.object);
      break;
    case "CallExpression": {
      // Something handed in that is itself a function, called here: after(d).
      if (n.callee.type !== "Identifier") break;
      const fns = (f.holds(n.callee) ?? []).map((s) => s.node).filter((m) => /Function/.test(m.type));
      if (!fns.length) break;
      const out = [];
      for (const fn of fns) {
        const e = new Map(env);
        fn.params.forEach((p, i) => p.type === "Identifier" && e.set(p.name, n.arguments[i] ? next(n.arguments[i]) : [""]));
        out.push(...next(fn, e));
      }
      return uniq(out);
    }
  }
  if (!unknown.has(code)) unknown.set(code, `${f.name}:${f.line(n)}`);
  return ["{?}"];
}

async function main() {
  const files = [];
  for (const name of FILES) files.push(new File(name, await readFile(path.join(root, "src", name), "utf8")));
  const layout = await import("../src/world/layout.js");
  REFS = [...new Set(Object.values(layout.ROAD_NUMBERS))];
  FOREST_NAMES = layout.FORESTS.filter((t) => t.island === "britain").map((t) => t.name); // (the lesson is in Britain)
  const lines = new Map(); // what is said -> where
  for (const f of files) {
    f.walk(f.ast, (n) => {
      let roots = [];
      if (n.type === "Property" && !n.computed && KEYS.has(n.key.name ?? n.key.value)) roots = [n.value];
      else if (n.type === "CallExpression") {
        const c = n.callee;
        const name = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed ? c.property.name : "";
        if (CALLS.test(name) && n.arguments[0]) roots = [n.arguments[0]];
      }
      for (const r of roots) {
        let got;
        try {
          got = forms(f, r);
        } catch (err) {
          unknown.set(f.src(r).slice(0, 160).replace(/\s+/g, " "), `${f.name}:${f.line(r)} ${err.message}`);
          continue;
        }
        // (A gap where a word would go is a form the game never says: "Signal  now.")
        for (const s of got) if (s.trim() && !/ {2}| [.,!?]/.test(s) && !lines.has(s)) lines.set(s, `${f.name}:${f.line(r)}`);
      }
    });
  }
  const bad = [...lines].filter(([s]) => s.includes("{?}"));
  if (unknown.size) {
    console.log(`UNKNOWN (${unknown.size}):`);
    for (const [code, at] of unknown) console.log(`  ${at}  ${code.slice(0, 200)}`);
  }
  // Cut into the pieces that get a clip each.
  const clips = new Map(); // key -> words to speak
  const clash = [];
  for (const [s] of lines) {
    if (s.includes("{?}")) continue;
    for (const p of pieces(s)) {
      if (p.number) continue;
      const k = keyOf(p.text);
      const words = spoken(p.text);
      if (clips.has(k) && clips.get(k).toLowerCase() !== words.toLowerCase()) clash.push([k, clips.get(k), words]);
      clips.set(k, words);
    }
  }
  const texts = clips.size;
  for (const n of numbers()) clips.set(keyOf(n), spoken(n));
  // (Every number in what was found must have its clip.)
  for (const [s] of lines) for (const p of pieces(s)) if (p.number && !clips.has(keyOf(p.text))) clash.push(["no clip for the number", p.text, s]);
  console.log(`${texts} clips of words, ${clips.size - texts} of numbers, speeds ${[...speeds].sort((a, b) => a - b).join(" ")}, road numbers ${REFS.join(" ")}`);
  console.log(`${lines.size} things said, ${bad.length} with something unknown, ${clips.size} clips, ${clash.length} clashes`);
  for (const c of clash) console.log("  CLASH", c.join(" | "));
  if (argv.includes("--list")) for (const [s, at] of lines) console.log(`${at}\t${s}`);
  if (argv.includes("--clips")) for (const [k, w] of clips) console.log(`${k}\t${w}`);
  if (unknown.size || clash.length) process.exitCode = 1;
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify({ lines: [...lines.keys()], clips: Object.fromEntries(clips) }, null, 1));
}

await main();
