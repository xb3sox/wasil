// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FlowStepNav } from "./flow-step-nav";

import type { FlowStep } from "../lib/create-flow";

const steps: { id: FlowStep; label: string }[] = [
  { id: "start", label: "Your business" },
  { id: "knowledge", label: "Knowledge" },
  { id: "preview", label: "Test" },
  { id: "live", label: "Go live" },
];

const render = (props: { busy: boolean; hasAgent?: boolean }) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <FlowStepNav
      label="Setup steps"
      steps={steps}
      current="knowledge"
      hasAgent={props.hasAgent ?? true}
      busy={props.busy}
      goToLabel={(index) => `Go to step ${index}:`}
      numberLabel={(index) => `Step ${index}:`}
      onGoTo={() => undefined}
    />,
  );
  return [...host.querySelectorAll("button")];
};

describe("FlowStepNav", () => {
  it("links every other step once there is an agent", () => {
    const buttons = render({ busy: false });
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Go to step 1:1Your business",
      "Go to step 3:3Test",
      "Go to step 4:4Go live",
    ]);
    expect(buttons.every((b) => !b.disabled)).toBe(true);
  });

  it("disables every step link while the current step is busy", () => {
    const buttons = render({ busy: true });
    expect(buttons).toHaveLength(3);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it("only links the first step before an agent exists", () => {
    const buttons = render({ busy: false, hasAgent: false });
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Go to step 1:1Your business",
    ]);
  });
});
