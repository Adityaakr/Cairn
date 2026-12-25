"use client";

import { useEffect, useRef } from "react";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

/** A drifting field of soft shapes, read once per dot and drawn as a grid of small squares. */
const FRAG = `
precision highp float;
uniform vec2 size;
uniform float time, cell;
uniform vec3 mouse;

float bump(vec2 p, vec2 c, float r) { vec2 d = p - c; return exp(-dot(d, d) / (r * r)); }

void main() {
  vec2 id = floor(gl_FragCoord.xy / cell);
  vec2 at = (id + .5) * cell;
  vec2 p = (at - .5 * size) / size.y;
  float wide = size.x / size.y;
  float t = time * .1;
  p += .05 * vec2(sin(p.y * 5. + t * 1.7) + sin(p.x * 3.7 + t), cos(p.x * 4.3 + t * 1.3) + cos(p.y * 3.1 + t * 2.));

  float k = clamp(wide / 1.46, .62, 1.);
  float a = bump(p, vec2(wide * (.45 + .04 * sin(t * 1.3)), .32 + .08 * cos(t)), .60 * k);
  float b = bump(p, vec2(wide * (.26 + .05 * cos(t * .9)), .48 + .05 * sin(t * 1.4)), .42 * k);
  float c = bump(p, vec2(wide * (-.30 + .05 * sin(t * .7)), .20 + .06 * cos(t * 1.1)), .40 * k);
  float hand = mouse.z * bump(p, (mouse.xy - .5) * vec2(wide, 1.), .2);
  float glow = clamp(a * .95 + b * .5 + c * .12 + hand * .8, 0., 1.3);

  vec3 night = vec3(.028, .032, .085), teal = vec3(.155, .345, .372), sand = vec3(.42, .375, .29);
  vec3 ink = mix(night, teal, smoothstep(.05, 1., glow));
  ink = mix(ink, sand, .35 * hand);

  vec2 q = abs(fract(gl_FragCoord.xy / cell) - .5);
  float edge = mix(.20, .30, smoothstep(0., .9, glow));
  float on = step(max(q.x, q.y), edge);
  gl_FragColor = vec4(mix(vec3(.0235, .0235, .055), ink, on), 1.);
}`;

export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(gl.getAttribLocation(prog, "p"));
    gl.vertexAttribPointer(gl.getAttribLocation(prog, "p"), 2, gl.FLOAT, false, 0, 0);
    const at = (n: string) => gl.getUniformLocation(prog, n);
    const [size, time, cell, mouse] = [at("size"), at("time"), at("cell"), at("mouse")];

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const hand = { x: 0.5, y: 0.5, z: 0, tx: 0.5, ty: 0.5, tz: 0 };
    let frame = 0;
    let last = 0;
    let seen = true;

    const draw = (now: number) => {
      hand.x += (hand.tx - hand.x) * 0.12;
      hand.y += (hand.ty - hand.y) * 0.12;
      hand.z += (hand.tz - hand.z) * 0.08;
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(cell, 4 * scale());
      gl.uniform1f(time, still.matches ? 4 : now / 1000 + 4);
      gl.uniform3f(mouse, hand.x, hand.y, hand.z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.on = "";
    };
    const scale = () => Math.max(1, Math.min(2, Math.round(devicePixelRatio)));
    const loop = (now: number) => {
      frame = 0;
      // Thirty frames a second is plenty for something this slow.
      if (now - last > 32) {
        last = now;
        draw(now);
      }
      if (seen && !still.matches && !document.hidden) frame = requestAnimationFrame(loop);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(loop);
    };
    const fit = new ResizeObserver(() => {
      canvas.width = Math.round(canvas.clientWidth * scale());
      canvas.height = Math.round(canvas.clientHeight * scale());
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw(performance.now());
    });
    fit.observe(canvas);
    const near = new IntersectionObserver(([e]) => {
      seen = e?.isIntersecting ?? false;
      if (seen) wake();
    });
    near.observe(canvas);
    const onMove = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      hand.tx = (e.clientX - box.left) / box.width;
      hand.ty = 1 - (e.clientY - box.top) / box.height;
      hand.tz = e.clientY < box.bottom ? 1 : 0;
    };
    addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(frame);
      fit.disconnect();
      near.disconnect();
      removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  return <canvas className="field" ref={ref} aria-hidden="true" />;
}

/** The mountain, printed as dots on a tilted grid. Blue on the left half and yellow on the right. */
export function DotStrip({ angle = 12, gap = 15, reach = 0.62 }: { angle?: number; gap?: number; reach?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const pic = new Image();
    let live = true;
    const paint = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!live || !pic.naturalWidth || !w || !h) return;
      const dpr = Math.min(2, devicePixelRatio);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(dpr, dpr);
      const half = w / 2;
      // Each half shows the same slice of the picture, so the peak appears twice.
      const read = document.createElement("canvas");
      read.width = Math.ceil(half);
      read.height = h;
      const rc = read.getContext("2d", { willReadFrequently: true })!;
      const tall = (half * pic.naturalHeight) / pic.naturalWidth;
      rc.drawImage(pic, 0, Math.min(0, (h - tall) * reach), half, Math.max(h, tall));
      const data = rc.getImageData(0, 0, read.width, h).data;
      const rad = (angle * Math.PI) / 180;
      const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
      const span = Math.hypot(half, h);
      for (const [side, colour] of [[0, "147,215,226"], [1, "234,204,156"]] as const) {
        for (let u = -span; u < span; u += gap) {
          for (let v = -span; v < span; v += gap) {
            const x = half / 2 + u * cos - v * sin;
            const y = h / 2 + u * sin + v * cos;
            if (x < 0 || y < 0 || x >= half || y >= h) continue;
            const i = ((y | 0) * read.width + (x | 0)) * 4;
            const light = (data[i]! * 0.299 + data[i + 1]! * 0.587 + data[i + 2]! * 0.114) / 255;
            const r = 0.45 + 2.5 * Math.max(0, 0.72 - light) ** 1.15;
            const pale = r < 0.75;
            ctx.fillStyle = pale ? `rgba(${colour},.62)` : `rgb(${colour})`;
            ctx.beginPath();
            ctx.arc(x + side * half, y, r, 0, 7);
            ctx.fill();
          }
        }
      }
    };
    pic.onload = paint;
    pic.src = "/art/mountain-small.webp";
    const fit = new ResizeObserver(paint);
    fit.observe(canvas);
    return () => {
      live = false;
      fit.disconnect();
    };
  }, [angle, gap, reach]);
  return <canvas className="strip" ref={ref} aria-hidden="true" />;
}
