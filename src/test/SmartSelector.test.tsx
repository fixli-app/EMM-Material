import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SmartSelector from "@/components/SmartSelector";

vi.mock("@/components/RadarChart", () => ({
  default: ({ labels }: { labels: string[] }) => <div data-testid="radar-labels">{labels.join("|")}</div>,
}));

const renderSelector = (path = "/selector?step=application") => render(
  <MemoryRouter initialEntries={[path]}>
    <SmartSelector onCompare={() => {}} compareList={[]} />
  </MemoryRouter>,
);

describe("application-specific frequency losses", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.stubGlobal("IntersectionObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("hides high- and low-frequency loss filters for every non-passive application", () => {
    renderSelector();
    const applications = [
      "Traction Motors",
      "Light Mobility Motors",
      "Electric Pumps",
      "Compressors, Fans & Blowers",
      "Robotics & Compact Motors",
      "Drones",
      "Solenoids & Actuators",
    ];

    applications.forEach((name) => {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }));
      expect(screen.queryByRole("button", { name: /^High-frequency loss/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Low-frequency loss/ })).toBeNull();
      expect(screen.getAllByRole("button", { name: /^Core loss @1T\/(100Hz|400Hz|1kHz)/ })).toHaveLength(3);
      fireEvent.click(screen.getByRole("button", { name: "Application" }));
    });
  }, 30000);

  it("retains frequency loss filters for passive components and the manual path", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Passive Components/ }));
    expect(screen.getAllByRole("button", { name: /^High-frequency loss/ })).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /^Low-frequency loss/ })).toHaveLength(2);
    expect(screen.queryAllByRole("button", { name: /^Core loss @1T\/(100Hz|400Hz|1kHz)/ })).toHaveLength(0);
    const passive10k = screen.getByRole("button", { name: "High-frequency loss @0.1T/10kHz Measured core loss in W/kg; lower is better" });
    expect(passive10k.parentElement?.querySelector('[role="slider"]')).toBeNull();
    fireEvent.click(passive10k);
    expect(passive10k.parentElement?.querySelector('[role="slider"]')?.getAttribute("aria-valuenow")).toBe("50");

    fireEvent.click(screen.getByRole("button", { name: "Application" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip, fine-tune properties yourself" }));
    expect(screen.getAllByRole("button", { name: /^High-frequency loss/ })).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /^Low-frequency loss/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /^Core loss @1T\/(100Hz|400Hz|1kHz)/ })).toHaveLength(3);
    const manual10k = screen.getByRole("button", { name: "High-frequency loss @0.1T/10kHz Measured core loss in W/kg; lower is better" });
    expect(manual10k.parentElement?.querySelector('[role="slider"]')).toBeNull();
    fireEvent.click(manual10k);
    expect(manual10k.parentElement?.querySelector('[role="slider"]')?.getAttribute("aria-valuenow")).toBe("50");
  });

  it("ignores removed passive core losses in restored filters and charts", () => {
    sessionStorage.setItem("hoganas-selector-state", JSON.stringify({
      applicationId: "transformers",
      step: "properties",
      hasUserFineTuned: true,
      weights: [
        { key: "coreLossLow", value: 100, active: true },
        { key: "coreLoss400", value: 100, active: true },
        { key: "coreLossHigh", value: 100, active: true },
        { key: "saturationInduction", value: 80, active: true },
      ],
    }));
    renderSelector("/selector?step=properties");
    expect(screen.getByText(/properties active/).textContent).toContain("1 properties active");
    expect(screen.getByTestId("radar-labels").textContent).not.toMatch(/Core loss @1T\/(100Hz|400Hz|1kHz)/);
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    expect(screen.getByTestId("radar-labels").textContent).not.toMatch(/Core loss @1T\/(100Hz|400Hz|1kHz)/);
  });

  it("excludes previously saved frequency filters from non-passive results", () => {
    sessionStorage.setItem("hoganas-selector-state", JSON.stringify({
      applicationId: "robotics-compact",
      step: "properties",
      hasUserFineTuned: true,
      weights: [
        { key: "coreLossHigh20k", value: 100, active: true },
        { key: "saturationInduction", value: 80, active: true },
      ],
    }));
    renderSelector("/selector?step=properties");
    expect(screen.getByText(/properties active/).textContent).toContain("1 properties active");
    expect(screen.getByTestId("radar-labels").textContent).not.toMatch(/frequency loss/i);

    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    expect(screen.getByTestId("radar-labels").textContent).not.toMatch(/frequency loss/i);
    expect(screen.queryByText(/^High-frequency loss/)).toBeNull();
  });
});
