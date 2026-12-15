// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Banner,
  Button,
  Gauge,
  IconButton,
  Meter,
  StateKind,
  StateView,
  Switch,
  TextField,
  toneForPercent,
} from "../src/ui";

afterEach(cleanup);

describe("usage tone", () => {
  it.each([
    [0, "ok"],
    [69.9, "ok"],
    [70, "warn"],
    [89, "warn"],
    [90, "danger"],
    [100, "danger"],
  ])("given %s percent, when the tone is chosen, then it is %s", (percent, tone) => {
    expect(toneForPercent(percent)).toBe(tone);
  });
});

describe("meter and gauge", () => {
  it("given a measured value, when rendered, then the native meter carries the value and the text shows it", () => {
    render(<Meter label="Week" percent={41.6} unmeasuredText="Not measured" />);

    expect((screen.getByRole("meter", { name: "Week" }) as HTMLMeterElement).value).toBe(41.6);
    expect(screen.getByText("42%")).toBeDefined();
  });

  it("given no measurement, when rendered, then no meter and no number are shown, only the unmeasured text", () => {
    render(<Meter label="Week" percent={null} unmeasuredText="Not measured" />);

    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.getByText("Not measured")).toBeDefined();
  });

  it("given a value out of range, when the gauge renders, then it is held between 0 and 100", () => {
    render(<Gauge label="Five hours" percent={180} unmeasuredText="Not measured" />);

    expect((screen.getByRole("meter", { name: "Five hours" }) as HTMLMeterElement).value).toBe(100);
  });

  it("given an unmeasured gauge, when rendered, then screen readers hear the label with the unmeasured text", () => {
    render(<Gauge label="Five hours" percent={null} unmeasuredText="Not measured" />);

    expect(screen.getByText("Five hours: Not measured")).toBeDefined();
  });
});

describe("controls", () => {
  it("given a loading button, when clicked, then the action does not run and the button says it is busy", () => {
    const action = vi.fn();
    render(
      <Button loading onClick={action}>
        Save
      </Button>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-busy")).toBe("true");
  });

  it("given an icon button, when rendered, then it has an accessible name and a tooltip", () => {
    render(<IconButton icon="refresh" label="Measure now" />);

    expect(screen.getByRole("button", { name: "Measure now" }).getAttribute("title")).toBe("Measure now");
  });

  it("given a switch, when toggled, then it reports the new state through its role", () => {
    const changes: boolean[] = [];
    render(<Switch label="Auto" checked={false} onChange={(value) => changes.push(value)} />);

    fireEvent.click(screen.getByRole("switch", { name: "Auto" }));

    expect(changes).toEqual([true]);
  });

  it("given a field with an error, when rendered, then it is invalid and described by the message", () => {
    render(<TextField label="Name" error="Already taken" />);

    const input = screen.getByLabelText("Name");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Already taken",
    );
  });
});

describe("states and banners", () => {
  it("given an error state, when rendered, then it is announced as an alert with its title", () => {
    render(<StateView kind={StateKind.Error} title="Something went wrong" />);

    expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
  });

  it("given a loading state, when rendered, then it is marked busy and names the progress", () => {
    render(<StateView kind={StateKind.Loading} title="Loading" />);

    expect(screen.getByRole("status", { name: "Loading" })).toBeDefined();
  });

  it("given a warning banner and an info banner, when rendered, then only the warning interrupts", () => {
    render(
      <div>
        <Banner tone="warning">old numbers</Banner>
        <Banner>switched</Banner>
      </div>,
    );

    expect(screen.getByRole("alert").textContent).toContain("old numbers");
    expect(screen.getByRole("status").textContent).toContain("switched");
  });
});
