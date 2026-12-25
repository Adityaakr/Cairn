"use client";

import { useEffect } from "react";

const NOISE = "!@#$%^&*()_+-=[]{}|;";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shuffles a label back into place, letter by letter. Its width is held so nothing around it moves. */
function scramble(el: HTMLElement) {
  const node = el.firstChild;
  if (!(node instanceof Text) || el.dataset.busy) return;
  const text = node.data;
  el.dataset.busy = "1";
  el.style.cssText += `display:inline-block;width:${el.getBoundingClientRect().width}px;white-space:nowrap;overflow:visible`;
  const start = performance.now();
  const step = (now: number) => {
    const done = Math.floor(((now - start) / 800) * text.length);
    if (done >= text.length || node.data.length === 0) {
      node.data = text;
      el.removeAttribute("style");
      delete el.dataset.busy;
      return;
    }
    node.data = [...text].map((c, i) => (i < done || c === " " ? c : NOISE[Math.floor(Math.random() * NOISE.length)])).join("");
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Two effects the whole site shares: things rise in as they are reached, and labels scramble on hover. */
export function Fx() {
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-in", "");
          seen.unobserve(e.target);
        }
      },
      { rootMargin: "120px 0px -4% 0px" },
    );
    const watch = (root: ParentNode) => {
      for (const el of root.querySelectorAll("[data-r]:not([data-in])")) seen.observe(el);
    };
    watch(document);
    // A new page, or a refreshed list, brings new things to watch.
    const added = new MutationObserver((all) => {
      for (const m of all) for (const n of m.addedNodes) if (n instanceof HTMLElement) {
        if (n.matches("[data-r]:not([data-in])")) seen.observe(n);
        watch(n);
      }
    });
    added.observe(document.body, { childList: true, subtree: true });

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm() || !(e.target instanceof Element)) return;
      const host = e.target.closest("[data-scramble]");
      if (!host || (e.relatedTarget instanceof Node && host.contains(e.relatedTarget))) return;
      const label = host.querySelector<HTMLElement>(":scope > span");
      if (label) scramble(label);
    };
    document.addEventListener("pointerover", onOver);
    return () => {
      seen.disconnect();
      added.disconnect();
      document.removeEventListener("pointerover", onOver);
    };
  }, []);
  return null;
}
