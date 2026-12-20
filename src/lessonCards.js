import { FAULTS } from "./lessonList.js";

// The driving school's pictures and cards (lessons.js), as page code.

// Max, the teacher, and the car on your licence.
export const FACE = `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="40" fill="#bfe0ff"/><path d="M12 80c1-14 12-20 28-20s27 6 28 20z" fill="#2f6f9f"/><path d="M33 54h14v9c-3 5-11 5-14 0z" fill="#a9683f"/><path d="M30 61l10 9 10-9 4 3-9 12h-10l-9-12z" fill="#f4f7fa"/><ellipse cx="23.500" cy="43" rx="3" ry="4.500" fill="#b5744a"/><ellipse cx="56.500" cy="43" rx="3" ry="4.500" fill="#b5744a"/><path d="M24 38c0-9 7-16 16-16s16 7 16 16v6c0 10-7 17-16 17s-16-7-16-17z" fill="#c17f51"/><path d="M23 39c-1-13 7-20 17-20s18 7 17 20c-2-5-4-8-7-10-6 2-14 2-20 0-3 2-5 5-7 10z" fill="#3b2318"/><path d="M29.500 38.500c2.500-1.500 5.500-1.500 8 0M42.500 38.500c2.500-1.500 5.500-1.500 8 0" fill="none" stroke="#3b2318" stroke-width="1.800" stroke-linecap="round"/><circle cx="33.500" cy="43" r="2.300" fill="#23160f"/><circle cx="46.500" cy="43" r="2.300" fill="#23160f"/><path d="M33 51c4 5 10 5 14 0z" fill="#fff"/></svg>`;
const CAR = `<svg viewBox="0 0 80 80" aria-hidden="true"><rect width="80" height="80" rx="8" fill="#cfe6f5"/><rect y="54" width="80" height="26" fill="#5c646d"/><path d="M4 67h14M28 67h14M52 67h14" stroke="#fff" stroke-width="3"/><path d="M9 56c-2-8 2-12 10-13l8-10c2-2 4-3 7-3h14c3 0 5 1 7 3l8 10c6 1 9 5 8 13z" fill="#d8232f"/><path d="M27 42l6-7c1-1 2-1 3-1h3v8zM43 42v-8h5c1 0 2 0 3 1l6 7z" fill="#e9f6ff"/><circle cx="24" cy="56" r="7" fill="#23272c"/><circle cx="57" cy="56" r="7" fill="#23272c"/><circle cx="24" cy="56" r="3" fill="#c9d0d6"/><circle cx="57" cy="56" r="3" fill="#c9d0d6"/></svg>`;

export const stars = (n, big = false) =>
  `<span class="lesson-stars${big ? " big" : ""}" aria-label="${n} of 3 stars">${[1, 2, 3].map((k) => `<svg viewBox="0 0 24 24" class="${k <= n ? "on" : ""}"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8z"/></svg>`).join("")}</span>`;

// `got`: the test as kept in the settings: { faults, on (the date) }.
export const licence = (got) =>
  `<div class="lesson-licence"><span class="lesson-flag">UK</span><div><small>Driving licence</small><b>Full licence</b><span>Passed on ${got.on}</span><span>${got.faults ? `${got.faults} small fault${got.faults === 1 ? "" : "s"}` : "No faults at all"}</span></div><span class="lesson-face">${CAR}</span></div>`;

// What went wrong, each thing once with how often.
export function faultList(faults) {
  if (!faults.length) return "";
  const count = new Map();
  for (const f of faults) count.set(f, (count.get(f) ?? 0) + 1);
  return `<ul class="lesson-went">${[...count].map(([f, k]) => `<li class="${FAULTS[f].serious ? "serious" : ""}"><span>${FAULTS[f].name}</span><b>${k}</b></li>`).join("")}</ul>`;
}
