#!/usr/bin/env bun
/**
 * Generates the monoline docs illustrations in public/illustrations/.
 *
 * Style: railway signalling schematics. Grey rails, 45-degree switches,
 * station ticks. Motion is route lighting: each route draws along the track
 * at one constant speed, Ok in green and Err in red, then fades. Pure CSS, so
 * the files animate as <img> on GitHub, npm and the docs site. With
 * prefers-reduced-motion (or no CSS animation) every route shows fully drawn.
 *
 * Run: bun scripts/gen-illustrations.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dirname, "..", "public", "illustrations");

const C = { rail: "#8b919a", ok: "#10b981", err: "#ef4444" } as const;
const SPEED = 240; // px per second, the same in every diagram
const HOLD = 1.1; // seconds a finished route stays lit
const FADE = 0.5;

type Pt = readonly [number, number];
type Seg = { pts: readonly Pt[]; color: keyof typeof C };
type Route = { start: number; segs: readonly Seg[] };
type Label = { x: number; y: number; text: string; anchor?: "start" | "middle" | "end" };
type Spec = {
  name: string;
  title: string;
  width: number;
  height: number;
  rails: readonly (readonly Pt[])[];
  /** Rails that are never read, drawn dashed. */
  idle?: readonly (readonly Pt[])[];
  ticks?: readonly Pt[];
  stops?: readonly Pt[];
  labels: readonly Label[];
  routes: readonly Route[];
  period?: number;
};

const d = (pts: readonly Pt[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
const len = (pts: readonly Pt[]) =>
  pts.slice(1).reduce((sum, [x, y], i) => {
    const [px, py] = pts[i] as Pt;
    return sum + Math.hypot(x - px, y - py);
  }, 0);
const pct = (t: number, period: number) => `${((t / period) * 100).toFixed(2)}%`;
const routeEnd = (r: Route) => r.start + r.segs.reduce((s, g) => s + len(g.pts), 0) / SPEED;

const render = (spec: Spec): string => {
  const period = spec.period ?? Math.max(...spec.routes.map(routeEnd)) + HOLD + FADE + 0.8;
  const css: string[] = [];
  const paths: string[] = [];
  let n = 0;
  for (const route of spec.routes) {
    const end = routeEnd(route);
    let walked = 0;
    for (const seg of route.segs) {
      const L = Math.round(len(seg.pts) * 10) / 10;
      const t0 = route.start + walked / SPEED;
      const t1 = t0 + L / SPEED;
      walked += L;
      const k = `r${n++}`;
      css.push(
        `@keyframes ${k}{0%,${pct(t0, period)}{opacity:0;stroke-dashoffset:${L}}` +
          `${pct(t0 + 0.01, period)}{opacity:1;stroke-dashoffset:${L}}` +
          `${pct(t1, period)},${pct(end + HOLD, period)}{opacity:1;stroke-dashoffset:0}` +
          `${pct(end + HOLD + FADE, period)},100%{opacity:0;stroke-dashoffset:0}}` +
          `.${k}{stroke-dasharray:${L} ${L + 4};animation:${k} ${period.toFixed(2)}s linear infinite}`,
      );
      paths.push(`<path class="route ${k}" stroke="${C[seg.color]}" d="${d(seg.pts)}"/>`);
    }
  }
  const tick = ([x, y]: Pt) => `<path d="M${x} ${y - 7} V${y + 7}"/>`;
  const stop = ([x, y]: Pt) => `<path d="M${x} ${y - 9} V${y + 9}"/>`;
  const label = (l: Label) =>
    `<text x="${l.x}" y="${l.y}" text-anchor="${l.anchor ?? "middle"}">${l.text}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${spec.width} ${spec.height}" width="${spec.width}" height="${spec.height}" role="img" aria-label="${spec.title}">
<title>${spec.title}</title>
<style>
text{font:500 13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;fill:#52525b}
@media (prefers-color-scheme:dark){text{fill:#a1a1aa}}
.rails,.route{fill:none;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.rails{stroke:${C.rail}}
.idle{stroke-dasharray:2 7}
.route{stroke-width:3.5}
${css.join("\n")}
@media (prefers-reduced-motion:reduce){.route{animation:none;opacity:1;stroke-dashoffset:0}}
</style>
<g class="rails">${spec.rails.map((r) => `<path d="${d(r)}"/>`).join("")}${(spec.ticks ?? []).map(tick).join("")}${(spec.stops ?? []).map(stop).join("")}</g>
<g class="rails idle">${(spec.idle ?? []).map((r) => `<path d="${d(r)}"/>`).join("")}</g>
${paths.join("\n")}
${spec.labels.map(label).join("\n")}
</svg>
`;
};

// ── The railway: map, flatMap (switch down), map, recover (switch up) ─────────
const OK = 56;
const ERR = 128;
const railway: Spec = {
  name: "railway",
  title:
    "Two tracks: Ok values pass every step; flatMap can divert to Err, which skips the Ok steps until recover switches back",
  width: 720,
  height: 172,
  rails: [
    [
      [56, OK],
      [688, OK],
    ],
    [
      [56, ERR],
      [688, ERR],
    ],
    [
      [264, OK],
      [336, ERR],
    ],
    [
      [520, ERR],
      [592, OK],
    ],
  ],
  ticks: [
    [160, OK],
    [440, OK],
    [416, ERR],
  ],
  stops: [
    [688, OK],
    [688, ERR],
  ],
  labels: [
    { x: 40, y: OK + 4, text: "Ok", anchor: "end" },
    { x: 40, y: ERR + 4, text: "Err", anchor: "end" },
    { x: 160, y: OK - 18, text: "map" },
    { x: 264, y: OK - 18, text: "flatMap" },
    { x: 440, y: OK - 18, text: "map" },
    { x: 592, y: OK - 18, text: "recover" },
    { x: 416, y: ERR + 30, text: "mapErr" },
  ],
  routes: [
    {
      start: 0,
      segs: [
        {
          pts: [
            [56, OK],
            [688, OK],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 3.6,
      segs: [
        {
          pts: [
            [56, OK],
            [264, OK],
          ],
          color: "ok",
        },
        {
          pts: [
            [264, OK],
            [336, ERR],
            [520, ERR],
          ],
          color: "err",
        },
        {
          pts: [
            [520, ERR],
            [592, OK],
            [688, OK],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 7.4,
      segs: [
        {
          pts: [
            [56, OK],
            [264, OK],
          ],
          color: "ok",
        },
        {
          pts: [
            [264, OK],
            [336, ERR],
            [688, ERR],
          ],
          color: "err",
        },
      ],
    },
  ],
};

// ── The four track operators ──────────────────────────────────────────────────
type Track = { y: number; color: Seg["color"] };
const okTrack: Track = { y: 48, color: "ok" };
const errTrack: Track = { y: 112, color: "err" };

/** `op` acts on the track `on`. If it `switches`, it can also move a value to the other track. */
const panel = (x0: number, op: string, on: Track, switches: boolean) => {
  const other = on === okTrack ? errTrack : okTrack;
  const station: Pt = [x0 + 60, on.y];
  const landing: Pt = [x0 + 124, other.y];
  const track = ({ y, color }: Track): Seg => ({
    pts: [
      [x0 + 16, y],
      [x0 + 152, y],
    ],
    color,
  });
  const switched: Route = {
    start: 2.4,
    segs: [
      { pts: [[x0 + 16, on.y], station], color: on.color },
      { pts: [station, landing, [x0 + 152, other.y]], color: other.color },
    ],
  };
  const routes: Route[] = [
    { start: 0, segs: [track(on)] },
    { start: switches ? 4.8 : 2.4, segs: [track(other)] },
    ...(switches ? [switched] : []),
  ];
  const label: Label = { x: x0 + 84, y: 150, text: op };
  const rails = [
    track(okTrack).pts,
    track(errTrack).pts,
    ...(switches ? [[station, landing]] : []),
  ];
  return { rails, routes, tick: station, label };
};

const panels = [
  panel(40, "map", okTrack, false),
  panel(216, "flatMap", okTrack, true),
  panel(392, "mapErr", errTrack, false),
  panel(568, "recover", errTrack, true),
];
const operators: Spec = {
  name: "operators",
  title:
    "map and flatMap act on the Ok track, flatMap can switch to Err; mapErr and recover act on the Err track, recover can switch back to Ok",
  width: 736,
  height: 164,
  rails: panels.flatMap((p) => p.rails),
  ticks: panels.map((p) => p.tick),
  labels: [
    { x: 40, y: 52, text: "Ok", anchor: "end" },
    { x: 40, y: 116, text: "Err", anchor: "end" },
    ...panels.map((p) => p.label),
  ],
  routes: panels.flatMap((p) => p.routes),
};

// ── combine stops at the first Err; validateAll reads every input ─────────────
const lanes = (y0: number) => [y0, y0 + 24, y0 + 48] as const;
const junction = (y0: number): Pt[][] => {
  const [l1, l2, l3] = lanes(y0);
  return [
    [
      [148, l1],
      [420, l1],
      [444, l2],
    ],
    [
      [148, l2],
      [600, l2],
    ],
    [
      [148, l3],
      [420, l3],
      [444, l2],
    ],
  ];
};
const combineRow = 40;
const validateRow = 148;
const [c1, c2] = lanes(combineRow);
const [v1, v2, v3] = lanes(validateRow);
const collect: Spec = {
  name: "combine-vs-validate",
  title:
    "combine reads inputs in order and stops at the first Err; validateAll reads every input and collects all errors",
  width: 624,
  height: 236,
  rails: [
    ...junction(combineRow).slice(0, 2),
    ...junction(validateRow),
    [
      [444, v2 + 6],
      [600, v2 + 6],
    ],
  ],
  idle: junction(combineRow).slice(2),
  stops: [
    [600, c2],
    [600, v2 + 3],
  ],
  labels: [
    { x: 24, y: c2 + 4, text: "combine", anchor: "start" },
    { x: 24, y: v2 + 4, text: "validateAll", anchor: "start" },
  ],
  routes: [
    {
      start: 0,
      segs: [
        {
          pts: [
            [148, c1],
            [420, c1],
            [444, c2],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 1.2,
      segs: [
        {
          pts: [
            [148, c2],
            [420, c2],
          ],
          color: "err",
        },
        {
          pts: [
            [420, c2],
            [600, c2],
          ],
          color: "err",
        },
      ],
    },
    {
      start: 0,
      segs: [
        {
          pts: [
            [148, v1],
            [420, v1],
            [444, v2],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 1.2,
      segs: [
        {
          pts: [
            [148, v2],
            [600, v2],
          ],
          color: "err",
        },
      ],
    },
    {
      start: 2.4,
      segs: [
        {
          pts: [
            [148, v3],
            [420, v3],
            [444, v2],
          ],
          color: "err",
        },
        {
          pts: [
            [444, v2 + 6],
            [600, v2 + 6],
          ],
          color: "err",
        },
      ],
    },
  ],
};

// ── Sequential vs parallel: same work, constant speed, so time is length ──────
const seqY = 48;
const parY = [124, 148, 172] as const;
const timing: Spec = {
  name: "sequential-vs-parallel",
  title:
    "For deferred loads, combineTuple runs three loads one after another; combineTupleParallel runs them at the same time and finishes when the longest one does",
  width: 680,
  height: 216,
  rails: [
    [
      [232, seqY],
      [632, seqY],
    ],
    [
      [232, parY[0]],
      [392, parY[0]],
    ],
    [
      [232, parY[1]],
      [332, parY[1]],
    ],
    [
      [232, parY[2]],
      [372, parY[2]],
    ],
    [
      [392, parY[0] - 4],
      [392, parY[2] + 4],
    ],
  ],
  idle: [
    [
      [392, parY[1]],
      [632, parY[1]],
    ],
  ],
  ticks: [
    [392, seqY],
    [492, seqY],
  ],
  stops: [[632, seqY]],
  labels: [
    { x: 24, y: seqY + 4, text: "combineTuple", anchor: "start" },
    { x: 24, y: parY[1] + 4, text: "combineTupleParallel", anchor: "start" },
  ],
  routes: [
    {
      start: 0,
      segs: [
        {
          pts: [
            [232, seqY],
            [632, seqY],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 0,
      segs: [
        {
          pts: [
            [232, parY[0]],
            [392, parY[0]],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 0,
      segs: [
        {
          pts: [
            [232, parY[1]],
            [332, parY[1]],
          ],
          color: "ok",
        },
      ],
    },
    {
      start: 0,
      segs: [
        {
          pts: [
            [232, parY[2]],
            [372, parY[2]],
          ],
          color: "ok",
        },
      ],
    },
  ],
};

mkdirSync(OUT, { recursive: true });
for (const spec of [railway, operators, collect, timing]) {
  writeFileSync(join(OUT, `${spec.name}.svg`), render(spec));
  console.log(`wrote public/illustrations/${spec.name}.svg`);
}
