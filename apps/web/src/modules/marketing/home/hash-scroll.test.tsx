// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HashScroll } from "./hash-scroll";

describe("HashScroll", () => {
  let frames: FrameRequestCallback[] = [];

  beforeEach(() => {
    frames = [];
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    window.location.hash = "#faq";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    window.location.hash = "";
  });

  it("re-lands once when layout really moves the target", () => {
    const target = document.createElement("section");
    target.id = "faq";
    let read = 0;
    target.getBoundingClientRect = () =>
      DOMRect.fromRect({ y: read++ < 3 ? 500 : 640 });
    const scrollIntoView = vi.fn<() => void>();
    target.scrollIntoView = scrollIntoView;
    document.body.append(target);

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<HashScroll />));
    for (let i = 0; i < 80 && frames.length > 0; i++) {
      frames.shift()?.(i * 16);
    }

    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });

  it("does not re-land on sub-pixel jitter of a target that did not move", () => {
    const target = document.createElement("section");
    target.id = "faq";
    const tops = [500, 500.4, 499.8, 500.25, 499.9, 500.1];
    let read = 0;
    target.getBoundingClientRect = () =>
      DOMRect.fromRect({ y: tops[read++ % tops.length] });
    const scrollIntoView = vi.fn<() => void>();
    target.scrollIntoView = scrollIntoView;
    document.body.append(target);

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<HashScroll />));

    for (let i = 0; i < 80 && frames.length > 0; i++) {
      const next = frames.shift();
      next?.(i * 16);
    }

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });
});
