"use client";

/**
 * Landing hero: the copy at the optical centre and one object under it, drawn on a canvas.
 *
 * The object is the example deal running in a 18-second loop: the Otorga account drops onto a
 * Trustless Work escrow and measures the 72-hour review window; a keeper (anyone, no keys) calls
 * approve_milestone too early and is refused (#105 WindowOpen); after 72 h of silence the call is
 * allowed and the escrow pays the developer. A strip of four steps under it follows the loop and
 * scrubs it; "Call it now" makes the keeper call at the current hour, with the real recorded
 * testnet transaction for the outcome.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { REPO } from "@/lib/data";
import { type Dict, fmt } from "@/lib/i18n";

import s from "./Hero.module.css";

type HeroText = Dict["hero"];
type Tx = { refused?: string; approve?: string; release?: string };
type Result = { kind: "calling" | "refused" | "allowed"; h: number } | null;

const T = { drop: 0.9, w0: 1.1, w1: 10.1, end: 18, c1: 0, c2: 0, rel: 0, v1: 0 };
T.c1 = T.w0 + (41 / 72) * 9 - 1.25;
T.c2 = T.w1 - 0.2;
T.rel = T.w1 + 1.4;
T.v1 = T.c1 + 0.85 + 0.4;
const PAID = T.rel + 3.2;
const ANCHORS = [T.drop + 0.15, T.c1 - 0.3, T.v1 + 0.35, PAID];
const stepAt = (t: number) => (t < T.w0 + 0.4 ? 0 : t < T.v1 ? 1 : t < T.w1 ? 2 : 3);

const NAV = 72;
const HELD = 169.38;
const PAIDOUT = 168.87;

export default function Hero({ t, tx }: { t: HeroText; tx: Tx }) {
  const hero = useRef<HTMLElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const L = useRef<Record<string, HTMLElement | null>>({});
  const engine = useRef<{ seek: (s: number) => void; call: () => void } | null>(null);
  const [step, setStep] = useState(3);
  const [result, setResult] = useState<Result>(null);
  const [hourNow, setHourNow] = useState(72);
  const text = useRef(t);
  text.current = t;
  const txRef = useRef(tx);
  txRef.current = tx;

  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext("2d")!;
    const heroEl = hero.current!;
    const copyEl = copy.current!;
    const barEl = bar.current!;
    const el = (id: string) => L.current[id]!;
    const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
    const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
    const win = (tt: number, a: number, b: number) => clamp((tt - a) / (b - a));
    const C = Math.cos(Math.PI / 6);
    const S = 0.5;

    type Dot = { x: number; y: number; f: number; e: number; h: number; s: number };
    let W = 0;
    let H = 0;
    let DPR = 1;
    let k = 1;
    let ox = 0;
    let oy = 0;
    let narrow = false;
    let lattice: HTMLCanvasElement | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let G: any = {};
    const X = (x: number) => ox + x * k;
    const Y = (y: number) => oy + y * k;

    const iso = (cx: number, by: number, l: number, d: number, x: number, y: number, z: number) =>
      [cx + (x - l - (y - d)) * C, by + (x - l + (y - d)) * S - z] as const;
    function box(cx: number, by: number, l: number, d: number, hh: number, g: number): Dot[] {
      const out: Dot[] = [];
      for (let r = 0, v = g * 0.45; v < d; v += g * 0.87, r++)
        for (let u = r % 2 ? g * 0.5 : g * 0.1; u < l; u += g) {
          const [x, y] = iso(cx, by, l, d, u, v, hh);
          out.push({ x, y, f: 0, e: u < g * 0.6 || u > l - g * 0.6 || v < g * 0.6 || v > d - g * 0.6 ? 1 : 0, h: 1, s: (u + v) / (l + d) });
        }
      for (let r = 0, w = g * 0.45; w < hh; w += g * 0.87, r++)
        for (let u = r % 2 ? g * 0.5 : g * 0.1; u < l; u += g) {
          const [x, y] = iso(cx, by, l, d, u, d, w);
          out.push({ x, y, f: 1, e: u < g * 0.6 || u > l - g * 0.6 || w > hh - g * 0.6 ? 1 : 0, h: w / hh, s: u / l });
        }
      for (let r = 0, w = g * 0.45; w < hh; w += g * 0.87, r++)
        for (let v = r % 2 ? g * 0.5 : g * 0.1; v < d; v += g) {
          const [x, y] = iso(cx, by, l, d, l, v, w);
          out.push({ x, y, f: 2, e: v < g * 0.6 || v > d - g * 0.6 || w > hh - g * 0.6 ? 1 : 0, h: w / hh, s: 1 - v / d });
        }
      return out;
    }

    function build() {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = heroEl.clientWidth;
      H = heroEl.clientHeight;
      cv.width = Math.round(W * DPR);
      cv.height = Math.round(H * DPR);
      narrow = W < 861;
      // copy centre at 39% of the viewport, but never closer than 96px from the nav to the h1
      if (!narrow) {
        const h1 = copyEl.querySelector("h1");
        const lead = h1 ? h1.offsetTop : 0;
        const minTop = NAV + 100 - lead;
        const vh = Math.min(H, window.innerHeight);
        copyEl.style.top = `${Math.max(0.39 * vh, minTop + copyEl.offsetHeight / 2)}px`;
      } else copyEl.style.top = "";
      const spread = narrow ? 200 : 470;
      const boxW = spread * 2 + 300;
      // design units the object needs: labels included (narrow stacks them above and below)
      const boxH = narrow ? 450 : 272;
      // place the object from the measured copy block and the step strip
      const hr = heroEl.getBoundingClientRect();
      const cr = copyEl.getBoundingClientRect();
      const br = barEl.getBoundingClientRect();
      const copyBottom = cr.bottom - hr.top;
      const bandTop = copyBottom + (narrow ? 12 : 22);
      const bandBottom = br.top - hr.top - (narrow ? 6 : 12);
      k = Math.max(0.3, Math.min((W - (narrow ? 20 : 80)) / boxW, (bandBottom - bandTop) / boxH, 1.25));
      ox = W / 2 - 620 * k;
      oy = bandTop + (narrow ? 58 * k : 0) + Math.max(0, (bandBottom - bandTop - boxH * k) / (narrow ? 2 : 3));
      const yw = 136;
      const l = 128;
      const d = 128;
      const hh = 104;
      const eBy = yw + l * S + hh / 2 + 8;
      const kS = 44;
      const kBy = yw + kS * S + kS / 2;
      const rL = 74;
      const rH = 14;
      const rBy = yw + rL * S + rH / 2 + 26;
      const cxK = 620 - spread;
      const cxR = 620 + spread;
      G = {
        yw, l, d, hh, eBy, cxK, cxR, kS, kBy, rL, rH, rBy,
        esc: box(620, eBy, l, d, hh, 7.2),
        kee: box(cxK, kBy, kS, kS, kS, 6.4),
        rcv: box(cxR, rBy, rL, rL, rH, 6.4),
        eL: 620 - l * C,
        eR: 620 + d * C,
        kR: cxK + kS * C,
        rLx: cxR - rL * C,
      };
      const top = iso(620, eBy, l, d, l / 2, d / 2, hh);
      G.mx = top[0];
      G.myTop = top[1];
      G.R = 40;
      G.rx = G.R * 1.2247;
      G.ry = G.R * 0.7071;
      G.mh = 15;
      G.ring = Array.from({ length: 72 }, (_, i) => {
        const a = -Math.PI / 2 + (i / 72) * Math.PI * 2;
        return [Math.cos(a), Math.sin(a)];
      });
      G.mside = [];
      for (let j = 0; j < 3; j++) for (let i = 0; i <= 30; i++) G.mside.push([Math.cos((i / 30) * Math.PI), Math.sin((i / 30) * Math.PI), (j + 1) / 3]);
      G.mdisc = [];
      [0.28, 0.55, 0.8].forEach((r, j) => {
        const n = [8, 16, 24][j];
        for (let i = 0; i < n; i++) G.mdisc.push([r * Math.cos((i / n) * Math.PI * 2 + j), r * Math.sin((i / n) * Math.PI * 2 + j)]);
      });
      G.w1 = [];
      for (let x = G.kR + 10; x < G.eL - 6; x += 9) G.w1.push(x);
      G.w2 = [];
      for (let x = G.eR + 8; x < G.rLx - 8; x += 9) G.w2.push(x);
      // the lattice behind everything, kept clear around the copy
      lattice = document.createElement("canvas");
      lattice.width = cv.width;
      lattice.height = cv.height;
      const lc = lattice.getContext("2d")!;
      lc.scale(DPR, DPR);
      const p = 15;
      const cxC = (cr.left + cr.right) / 2 - hr.left;
      const cyC = (cr.top + cr.bottom) / 2 - hr.top;
      const ax = (cr.width / 2) * 0.92 + 40;
      const ay = cr.height / 2 + 50;
      for (let r = 0, y = 6; y < H; y += p * 0.87, r++)
        for (let x = (r % 2 ? p / 2 : 0) + 4; x < W; x += p) {
          const dx = (x - cxC) / ax;
          const dy = (y - cyC) / ay;
          const m = clamp((Math.sqrt(dx * dx + dy * dy) - 0.82) / 0.55);
          if (m <= 0) continue;
          const v = 0.07 + 0.04 * Math.max(0, 1 - Math.abs(y - (oy + 230 * k)) / (260 * k));
          lc.fillStyle = `rgba(236,235,230,${(v * m).toFixed(3)})`;
          lc.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
        }
      place();
      draw(t, performance.now());
      labels(t);
    }

    function pos(id: string, x: number, y: number) {
      const e = el(id);
      e.style.left = `${X(x).toFixed(1)}px`;
      e.style.top = `${Y(y).toFixed(1)}px`;
    }
    function place() {
      const labs = el("labs");
      labs.dataset.narrow = narrow ? "1" : "";
      // small scale: the escrow's label goes under it so it cannot run into the keeper's
      const compact = !narrow && k < 0.8;
      for (const id of ["mod", "esc", "ver"]) el(id).dataset.align = narrow || (compact && id === "esc") ? "c" : id === "ver" ? "l" : "r";
      if (compact) {
        pos("keeper", G.cxK, G.kBy + 14);
        pos("fn1", (G.kR + G.eL) / 2, G.yw - 30);
        pos("mod", G.mx - G.rx - 40, G.myTop - G.mh - 70);
        pos("ver", G.mx + G.rx + 34, G.myTop - G.mh - 52);
        pos("esc", 620, G.eBy + 10);
        pos("fn2", (G.eR + G.rLx) / 2, G.yw - 30);
        pos("rcv", G.cxR, G.rBy + 14);
        return;
      }
      if (narrow) {
        pos("keeper", G.cxK, G.kBy + 14);
        pos("mod", 620, G.myTop - G.mh - 132);
        pos("ver", 620, G.eBy + 92);
        pos("esc", 620, G.eBy + 34);
        pos("rcv", G.cxR, G.rBy + 14);
        pos("fn1", (G.kR + G.eL) / 2, G.yw - 64);
        pos("fn2", (G.eR + G.rLx) / 2, G.yw - 64);
        return;
      }
      pos("keeper", G.cxK, G.kBy + 14);
      pos("fn1", (G.kR + G.eL) / 2, G.yw - 30);
      pos("mod", G.mx - G.rx - 40, G.myTop - G.mh - 70);
      pos("ver", G.mx + G.rx + 34, G.myTop - G.mh - 52);
      pos("esc", G.eL - 22, G.eBy - 58);
      pos("fn2", (G.eR + G.rLx) / 2, G.yw - 30);
      pos("rcv", G.cxR, G.rBy + 14);
    }

    type Part = { x: number; y: number; vx: number; vy: number; life: number; age: number; col: string };
    let parts: Part[] = [];
    let manual: { t0: number }[] = [];
    function spark(x: number, y: number, n: number, spd: number, col: string, life: number) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = spd * (0.35 + Math.random() * 0.8);
        parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7, life, age: 0, col });
      }
    }

    let t = 0;
    let last = performance.now();
    let paused = false;
    let visible = true;
    const hourAt = (tt: number) => clamp((tt - T.w0) / (T.w1 - T.w0)) * 72;

    function dot(x: number, y: number, r: number, a: number, col: string) {
      if (a <= 0.005) return;
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(X(x), Y(y), r, 0, 6.2832);
      ctx.fill();
    }

    const calls = () =>
      [
        { t0: T.c1, kind: "approve", fast: false },
        { t0: T.c2, kind: "approve", fast: false },
        { t0: T.rel, kind: "release", fast: true },
      ].concat(manual.map((m) => ({ t0: m.t0, kind: "approve", fast: false, manual: true })));
    const arrive = (c: { t0: number; fast: boolean }) => c.t0 + (c.fast ? 0.6 : 0.85) + 0.4;

    function packets(tt: number) {
      const out: { wire?: number; x?: number; a: number; query?: boolean; q?: number }[] = [];
      for (const c of calls()) {
        const dur = c.fast ? 0.6 : 0.85;
        const a = win(tt, c.t0, c.t0 + dur);
        if (tt >= c.t0 && tt < c.t0 + dur + 0.45) {
          out.push({ wire: 1, x: G.kR + 8 + (G.eL - G.kR - 8) * ease(a), a: a < 1 ? 1 : 0 });
          const q = win(tt, c.t0 + dur, c.t0 + dur + 0.4);
          if (q > 0) out.push({ query: true, q, a: 1 });
        }
      }
      return out;
    }
    function verdictAt(tt: number) {
      let flash = 0;
      let ok = 0;
      for (const c of calls()) {
        const at = arrive(c);
        if (tt < at) continue;
        if (hourAt(at) < 72) flash = Math.max(flash, 1 - win(tt, at, at + 0.5));
        else ok = Math.max(ok, 1 - win(tt, T.end - 0.8, T.end));
      }
      return { flash, ok };
    }

    const bc = new Map<number, Dot[]>();
    const boxCache = (cx: number, by: number, l: number, d: number, hh: number) => {
      const key = Math.round(hh * 2);
      if (!bc.has(key)) bc.set(key, box(cx, by, l, d, Math.max(1, hh), 6.4));
      return bc.get(key)!;
    };

    function draw(tt: number, now: number) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (lattice) ctx.drawImage(lattice, 0, 0, W, H);
      const fadeOut = 1 - win(tt, T.end - 0.6, T.end);
      const h = hourAt(tt);
      const r0 = Math.max(0.9, 1.05 * k);
      const sh = now / 1000;
      const grey = "rgb(236,235,230)";
      const acc = "rgb(255,90,50)";
      const warm = "rgb(255,214,200)";
      const pay0 = T.rel + 0.85;
      const pay1 = T.rel + 2.75;
      const fill = 1 - ease(win(tt, pay0, pay1)) * fadeOut + (tt > T.end - 0.6 ? 1 - fadeOut : 0);
      for (const d of G.esc as Dot[]) {
        const wave = 0.5 + 0.5 * Math.sin(sh * 1.1 - d.s * 6);
        let a = d.f === 0 ? 0.2 + 0.38 * fill : d.h <= fill ? (d.f === 1 ? 0.46 : 0.3) : d.f === 1 ? 0.14 : 0.1;
        a += d.e * 0.22 + wave * 0.07;
        dot(d.x, d.y, r0, a, grey);
      }
      const kAct = Math.max(
        0,
        ...calls().map((c) => win(tt, c.t0 - 0.15, c.t0) * (1 - win(tt, c.t0 + 0.5, c.t0 + 0.9))),
      );
      for (const d of G.kee as Dot[]) dot(d.x, d.y, r0, (d.f === 0 ? 0.5 : d.f === 1 ? 0.34 : 0.22) + d.e * 0.2, kAct > 0.02 && d.f === 0 ? acc : grey);
      const got = ease(win(tt, pay0 + 0.3, pay1 + 0.2)) * fadeOut;
      for (const d of G.rcv as Dot[]) dot(d.x, d.y, r0, (d.f === 0 ? 0.4 : d.f === 1 ? 0.3 : 0.2) + d.e * 0.18, grey);
      if (got > 0.01) for (const d of boxCache(G.cxR, G.rBy - G.rH, G.rL - 18, G.rL - 18, 40 * got)) dot(d.x, d.y, r0, (d.f === 0 ? 0.85 : d.f === 1 ? 0.6 : 0.42) + d.e * 0.1, acc);
      const pk = packets(tt);
      for (const x of G.w1 as number[]) {
        let a = 0.22;
        for (const p of pk) if (p.wire === 1) a += Math.max(0, 1 - Math.abs(x - p.x!) / 40) * 0.5;
        dot(x, G.yw, r0 * 0.9, a, grey);
      }
      for (const x of G.w2 as number[]) dot(x, G.yw, r0 * 0.9, 0.22, grey);
      const dropK = ease(win(tt, 0.1, T.drop));
      const mA = dropK * fadeOut;
      const mx = G.mx;
      const my = G.myTop - G.mh + (1 - dropK) * -70;
      const v = verdictAt(tt);
      if (v.ok > 0) {
        const g = ctx.createRadialGradient(X(mx), Y(my), 0, X(mx), Y(my), 110 * k);
        g.addColorStop(0, `rgba(255,90,50,${0.22 * v.ok})`);
        g.addColorStop(1, "rgba(255,90,50,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(X(mx) - 120 * k, Y(my) - 120 * k, 240 * k, 240 * k);
      }
      for (const [c, si, z] of G.mside as number[][]) dot(mx + G.rx * c, my + G.ry * si + G.mh * z, r0, (0.32 + 0.12 * z) * mA, grey);
      for (const [c, si] of G.mdisc as number[][]) dot(mx + G.rx * c, my + G.ry * si, r0 * 0.9, 0.22 * mA, grey);
      const hrs = Math.floor(h * fadeOut);
      (G.ring as number[][]).forEach(([c, si], i) => {
        const on = i < hrs;
        const a = on ? 0.95 : 0.3;
        dot(mx + G.rx * c, my + G.ry * si, r0 * (i % 24 === 0 ? 1.5 : 1.15), (a + (v.flash > 0 && !on ? v.flash * 0.6 : 0)) * mA, on ? acc : v.flash > 0 ? warm : grey);
      });
      for (const p of pk) {
        if (p.wire === 1) for (let j = 0; j < 9; j++) dot(p.x! - j * 7, G.yw + Math.sin(j * 1.7 + sh * 9) * 1.2, r0 * (1.3 - j * 0.09), (1 - j / 9) * p.a, acc);
        if (p.query)
          for (let j = 0; j < 8; j++) {
            const q = clamp(p.q! - j * 0.06);
            const x = G.eL + 10 + (mx - G.rx * 0.7 - G.eL - 10) * q;
            const y = G.yw - 4 + (my + 6 - G.yw + 4) * q;
            dot(x, y, r0 * 1.1, (1 - j / 8) * p.a * (q > 0 && q < 1 ? 1 : 0), acc);
          }
      }
      if (tt > pay0 && tt < pay1 + 0.6)
        for (let i = 0; i < 46; i++) {
          const q = win(tt, pay0 + i * 0.036, pay0 + i * 0.036 + 0.75);
          if (q <= 0 || q >= 1) continue;
          dot(G.eR + 6 + (G.rLx - 12 - G.eR) * ease(q), G.yw + Math.sin(i * 2.3) * 2.2, r0 * 1.15, 0.9 * (1 - q * 0.3), acc);
        }
      for (const p of parts) dot(p.x, p.y, r0 * 1.1, (1 - p.age / p.life) * 0.9, p.col === "acc" ? acc : warm);
      ctx.globalAlpha = 1;
    }

    let shownStep = -1;
    let shownBucket = -1;
    function labels(tt: number) {
      const tx = text.current;
      const h = hourAt(tt);
      const fo = 1 - win(tt, T.end - 0.6, T.end);
      const hh = Math.floor(h * fo);
      el("modh").textContent = fmt(tx.hours, { h: hh });
      el("callh").textContent = `${hh} h`;
      el("escamt").textContent = (HELD * (1 - ease(win(tt, T.rel + 0.85, T.rel + 2.75)))).toFixed(2);
      el("rcvamt").textContent = `+${(PAIDOUT * ease(win(tt, T.rel + 1.15, T.rel + 2.95))).toFixed(2)}`;
      let f1 = 0;
      let txt1 = "approve_milestone()";
      for (const c of calls()) {
        const o = win(tt, c.t0 - 0.05, c.t0 + 0.15) * (1 - win(tt, c.t0 + 1.6, c.t0 + 1.9));
        if (o > f1) {
          f1 = o;
          txt1 = c.kind === "release" ? "release_milestone_funds()" : "approve_milestone()";
        }
      }
      el("fn1").textContent = txt1;
      el("fn1").style.opacity = String(f1);
      el("fn2").style.opacity = String(win(tt, T.rel + 0.8, T.rel + 1) * fo);
      let v: { passed: boolean; hh: number; o: number } | null = null;
      for (const c of calls()) {
        const at = arrive(c);
        if (tt < at) continue;
        const passed = hourAt(at) >= 72;
        // a refusal the visitor asked for stays up longer than the scheduled one
        const until = passed ? T.end - 0.5 : at + ("manual" in c ? 5 : 1.9);
        if (tt < until) v = { passed, hh: Math.floor(hourAt(at)), o: win(tt, at, at + 0.15) * (passed ? fo : 1 - win(tt, until - 0.35, until)) };
      }
      const ver = el("ver");
      const a1 = el("vlink") as HTMLAnchorElement;
      const a2 = el("vlink2") as HTMLAnchorElement;
      if (v) {
        const paid = v.passed && tt > T.rel + 1.4;
        el("vtxt").textContent = v.passed ? (paid ? tx.released : tx.allowed) : fmt(tx.refused, { h: v.hh });
        a1.href = (v.passed ? tx_.approve : tx_.refused) ?? REPO;
        a1.textContent = v.passed ? tx.txApprove : tx.tx;
        a2.href = tx_.release ?? REPO;
        a2.style.display = paid ? "" : "none";
        ver.dataset.ok = v.passed ? "1" : "";
        ver.style.opacity = String(v.o);
        const on = v.o > 0.5;
        ver.style.pointerEvents = on ? "auto" : "none";
        a1.tabIndex = on ? 0 : -1;
        a2.tabIndex = on && paid ? 0 : -1;
      } else {
        ver.style.opacity = "0";
        ver.style.pointerEvents = "none";
        a1.tabIndex = -1;
        a2.tabIndex = -1;
      }
      const st = stepAt(tt);
      if (st !== shownStep) {
        shownStep = st;
        setStep(st);
      }
      // the button's accessible name carries the hour; refresh it every 6 h of the window
      const bucket = Math.floor(hh / 6);
      if (bucket !== shownBucket) {
        shownBucket = bucket;
        setHourNow(hh);
      }
    }

    function stepParts(dt: number) {
      for (const p of parts) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.965;
        p.vy *= 0.965;
      }
      parts = parts.filter((p) => p.age < p.life);
    }
    function events(prev: number, tt: number) {
      for (const c of calls()) {
        const at = arrive(c);
        if (prev < at && tt >= at) {
          const passed = hourAt(at) >= 72;
          if (!passed) {
            spark(G.mx, G.myTop - G.mh, 70, 210, "acc", 1.3);
            spark(G.eL + 6, G.yw, 22, 110, "warm", 0.9);
          } else spark(G.mx, G.myTop - G.mh, 16, 40, "acc", 0.7);
          if ("manual" in c) setResult({ kind: passed ? "allowed" : "refused", h: Math.floor(hourAt(at)) });
        }
      }
    }

    function seek(s: number) {
      parts = [];
      manual = [];
      setResult(null);
      const from = Math.max(0, s - 1.6);
      for (let x = from; x < s; x += 1 / 60) {
        events(x, x + 1 / 60);
        stepParts(1 / 60);
      }
      t = s;
      last = performance.now();
      draw(t, performance.now());
      labels(t);
    }

    function call() {
      if (t > T.end - 2.5) {
        // the loop is fading out: replay the paid state and make the call there
        seek(PAID - 1.4);
        if (!paused) {
          manual.push({ t0: t });
          setResult({ kind: "calling", h: 72 });
          return;
        }
      }
      const t0 = Math.max(t, T.w0);
      const at = t0 + 0.85 + 0.4;
      if (paused) {
        // no motion: show the outcome at once
        manual.push({ t0: t - 1.26 });
        const passed = hourAt(t) >= 72;
        setResult({ kind: passed ? "allowed" : "refused", h: Math.floor(hourAt(t)) });
        draw(t, performance.now());
        labels(t);
        return;
      }
      manual.push({ t0 });
      setResult({ kind: "calling", h: Math.floor(hourAt(at)) });
    }

    const tx_ = txRef.current;
    engine.current = { seek, call };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      paused = true;
      t = PAID;
    }
    build();
    void document.fonts?.ready.then(build);
    let rz = 0;
    const onResize = () => {
      cancelAnimationFrame(rz);
      rz = requestAnimationFrame(build);
    };
    window.addEventListener("resize", onResize);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      last = performance.now();
    });
    io.observe(heroEl);

    let raf = 0;
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!paused && visible && !document.hidden) {
        const prev = t;
        t += dt;
        if (t >= T.end) {
          t = 0;
          manual = [];
          parts = [];
          setResult(null);
        } else events(prev, t);
        stepParts(dt);
        draw(t, now);
        labels(t);
      }
      raf = requestAnimationFrame(frame);
    }
    if (!reduce) raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(rz);
      window.removeEventListener("resize", onResize);
      io.disconnect();
      engine.current = null;
    };
  }, []);

  const reg = (id: string) => (e: HTMLElement | null) => {
    L.current[id] = e;
  };

  return (
    <section className={s.hero} ref={hero} aria-label={t.title}>
      <canvas ref={canvas} className={s.canvas} role="img" aria-label={t.figure} />
      <div className={s.copy} ref={copy}>
        <p className={`${s.kicker} rv`} style={{ ["--d" as string]: "0.05s" }}>
          <i aria-hidden />
          {t.kicker}
          <i aria-hidden />
        </p>
        <h1 className={`${s.title} rv`} style={{ ["--d" as string]: "0.12s" }}>
          {t.title}
        </h1>
        <p className={`${s.sub} rv`} style={{ ["--d" as string]: "0.2s" }}>
          {t.lede}
        </p>
        <div className={`${s.ctas} rv`} style={{ ["--d" as string]: "0.28s" }}>
          <Link className="btn btnPrimary" href="/try">
            {t.try}
          </Link>
          <a className="btn" href={REPO} target="_blank" rel="noreferrer">
            {t.code}
          </a>
        </div>
        <p className={`${s.running} rv`} style={{ ["--d" as string]: "0.34s" }}>
          <i aria-hidden />
          {t.running}
        </p>
      </div>

      <div className={s.band} aria-hidden />

      <div className={`${s.labs} rv`} ref={reg("labs")} style={{ ["--d" as string]: "0.4s" }}>
        <div className={s.lab} data-align="c" ref={reg("keeper")} aria-hidden>
          <div className={s.t}>{t.keeper}</div>
          <div className={s.m}>{t.keeperSub}</div>
        </div>
        <div className={`${s.lab} ${s.fn}`} data-align="c" ref={reg("fn1")} aria-hidden>
          approve_milestone()
        </div>
        <div className={s.lab} data-align="r" ref={reg("mod")} aria-hidden>
          <div className={s.t}>{t.account}</div>
          <div className={s.m} ref={reg("modh")}>
            {fmt(t.hours, { h: 72 })}
          </div>
          <div className={s.m}>{t.speed}</div>
        </div>
        <div className={`${s.lab} ${s.verdict}`} data-align="l" ref={reg("ver")} aria-hidden={result ? undefined : true}>
          <span ref={reg("vtxt")}>{t.released}</span>
          <a ref={reg("vlink")} href={tx.approve ?? REPO} target="_blank" rel="noreferrer" tabIndex={-1}>
            {t.txApprove}
          </a>
          <a ref={reg("vlink2")} href={tx.release ?? REPO} target="_blank" rel="noreferrer" tabIndex={-1}>
            {t.txRelease}
          </a>
        </div>
        <div className={s.lab} data-align="r" ref={reg("esc")} aria-hidden>
          <div className={s.t}>{t.escrow}</div>
          <div className={s.m}>
            <span ref={reg("escamt")}>0.00</span> {t.held}
          </div>
        </div>
        <div className={`${s.lab} ${s.fn}`} data-align="c" ref={reg("fn2")} aria-hidden>
          release_milestone_funds()
        </div>
        <div className={s.lab} data-align="c" ref={reg("rcv")} aria-hidden>
          <div className={s.t}>{t.dev}</div>
          <div className={s.m}>
            <span ref={reg("rcvamt")}>+{PAIDOUT.toFixed(2)}</span> {t.fee}
          </div>
        </div>
      </div>

      <div className={s.bar} ref={bar}>
        <ol className={s.steps} aria-label={t.stepsLabel}>
          {t.steps.map((label, i) => (
            <li key={i}>
              <button type="button" aria-current={step === i ? "step" : undefined} onClick={() => engine.current?.seek(ANCHORS[i])} data-testid={`hero-step-${i}`}>
                <span className={s.idx}>0{i + 1}</span>
                <span>{label}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className={s.call}>
          <button
            type="button"
            className={s.callBtn}
            onClick={() => engine.current?.call()}
            aria-label={fmt(t.callAria, { h: hourNow })}
            aria-describedby="hero-call-result"
            title={t.callIdle}
            data-testid="hero-call"
          >
            <span>{t.call}</span>
            <span className={s.callSep} aria-hidden>
              ·
            </span>
            <b ref={reg("callh")}>72 h</b>
          </button>
        </div>
        <p id="hero-call-result" className="srOnly" aria-live="polite">
          {!result && t.callIdle}
          {result?.kind === "calling" && fmt(t.calling, { h: result.h })}
          {result?.kind === "refused" && fmt(t.callRefused, { h: result.h })}
          {result?.kind === "allowed" && t.callAllowed}
        </p>
      </div>
    </section>
  );
}
