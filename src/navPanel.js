import { el } from "./raceUi.js";
import { distText, drawLane, drawTurn, shortWords } from "./navGuide.js";
import "./navPanel.css";

// The sat nav on the screen, in the corner instead of the little map while
// you're on the way somewhere: the next turn and its lanes, the map from
// behind your car, and how long to go. Tap it for the big map.

const RATE = 1 / 12; // seconds between drawings of the map

export class NavPanel {
  constructor({ view, settings, onTap }) {
    this.view = view;
    this.settings = settings;
    this.timer = 0;
    this.el = el(
      "button",
      "nav-panel",
      `<span class="nav-top"><canvas class="nav-turn"></canvas><span><b></b><small></small></span></span>
       <canvas class="nav-lanes" hidden></canvas>
       <canvas class="nav-map"></canvas>
       <span class="nav-foot"><span><b></b><small>arrive</small></span><span><b></b><small></small></span><span><b></b><small></small></span></span>`,
    );
    this.el.setAttribute("aria-label", "Sat nav: tap to open the map");
    this.el.hidden = true;
    this.minimap = document.getElementById("minimap");
    this.minimap.before(this.el);
    this.el.addEventListener("click", onTap);
    const $ = (s) => this.el.querySelector(s);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = (node, w, h) => {
      node.width = w * this.dpr;
      node.height = h * this.dpr;
      node.style.width = `${w}px`;
      node.style.height = `${h}px`;
      const c = node.getContext("2d");
      c.scale(this.dpr, this.dpr);
      return c;
    };
    this.turn = canvas($(".nav-turn"), 44, 44);
    this.lanesEl = $(".nav-lanes");
    this.lanes = canvas(this.lanesEl, 220, 30);
    this.map = canvas($(".nav-map"), 220, 146);
    this.dist = $(".nav-top b");
    this.words = $(".nav-top small");
    this.foot = [...this.el.querySelectorAll(".nav-foot > span")].map((s) => [s.querySelector("b"), s.querySelector("small")]);
    this.shown = "";
  }

  // `nav`: the sat nav's state (navGuide.js), or null to put it away; `at`,
  // `guide`, `night`, `speed`: for the map.
  update(dt, nav, { at, guide, night, speed }) {
    if (this.el.hidden !== !nav) {
      this.el.hidden = !nav;
      this.minimap.hidden = !!nav;
      this.timer = 0;
    }
    if (!nav) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = RATE;
    const mph = this.settings.units === "mph";
    const { next, metres, lanes } = nav;
    const mins = Math.max(1, Math.round(nav.seconds / 60));
    const [far, unit] = distText(nav.left, mph).split(" ");
    // (The words and arrows only when they change.)
    const now = [distText(metres, mph), shortWords(nav), nav.arrive, mins, far, unit].join("|") + (lanes ? lanes.map((l) => `${l.way}${l.on}`).join() : "");
    if (now !== this.shown) {
      this.shown = now;
      this.dist.textContent = distText(metres, mph);
      this.words.textContent = shortWords(nav);
      [[nav.arrive, "arrive"], [mins, "min"], [far, unit]].forEach(([b, s], i) => {
        this.foot[i][0].textContent = b;
        this.foot[i][1].textContent = s;
      });
      this.turn.clearRect(0, 0, 44, 44);
      drawTurn(this.turn, next, 22, 22, 42);
      this.lanesEl.hidden = !lanes;
      if (lanes) {
        const c = this.lanes;
        const w = 34;
        c.clearRect(0, 0, 220, 30);
        lanes.forEach((l, i) => {
          const x = 110 + (i - lanes.length / 2) * w;
          drawLane(c, l, x, 3, w, 24);
          if (i) {
            c.fillStyle = "rgba(255, 255, 255, 0.35)";
            for (let y = 3; y < 28; y += 8) c.fillRect(x - 0.75, y, 1.5, 5);
          }
        });
      }
    }
    this.view.draw(this.map, { x: 0, y: 0, w: 220, h: 146 }, { at, route: guide.route, progress: guide.progress, next, metres, destination: guide, night, speed });
  }
}
