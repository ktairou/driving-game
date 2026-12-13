import { FAULTS } from "./lessonList.js";

// The driving school's pictures and cards (lessons.js), as page code.

// Maya, the teacher, and the car on your licence.
export const FACE = `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="40" fill="#bfe0ff"/><path d="M17 44c-2-22 9-33 23-33s25 11 23 33c0 10 3 15 4 20H13c1-5 4-10 4-20z" fill="#3b2318"/><path d="M14 80c1-13 12-19 26-19s25 6 26 19z" fill="#e4572e"/><path d="M33 54h14v10c-3 5-11 5-14 0z" fill="#a9683f"/><ellipse cx="40" cy="41" rx="16" ry="18" fill="#c17f51"/><path d="M23 38c1-12 9-18 17-18 9 0 16 6 17 18-5-2-9-6-12-11-5 6-13 10-22 11z" fill="#3b2318"/><circle cx="33.500" cy="42" r="2.300" fill="#23160f"/><circle cx="46.500" cy="42" r="2.300" fill="#23160f"/><path d="M33 49c4 5 10 5 14 0z" fill="#fff"/></svg>`;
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
