import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SmartSelector from "@/components/SmartSelector";
import Compare from "@/pages/Compare";
import { getPropertyDisplayValue, getScoreProperty, materials } from "@/data/materials";
import { saveComparedMaterials } from "@/lib/materialStorage";

vi.mock("@/components/RadarChart", () => ({
  default: ({ labels, datasets, showSingleDatasetLegend }: { labels: string[]; datasets: { label: string; data: number[] }[]; showSingleDatasetLegend?: boolean }) => (
    <div data-testid="radar-labels" data-lengths={datasets.map((dataset) => dataset.data.length).join(",")} data-datasets={JSON.stringify(datasets)} data-single-legend={showSingleDatasetLegend}>{labels.join("|")}</div>
  ),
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

  it("defaults passive μin to the minimum without substituting μmax data", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Passive Components/ }));
    const option = screen.getByRole("button", { name: "μin DC Bias performance improves with lower initial permeability." });
    expect(option.parentElement?.querySelector('[role="slider"]')?.getAttribute("aria-valuenow")).toBe("10");
    expect(screen.queryByText(/μin data is not available in the selector/)).toBeNull();
    expect(screen.queryByText(/Datasheet μmax values range/)).toBeNull();
    const material = materials.find((item) => item.id === "somaloy-110i-5p")!;
    expect(getScoreProperty(material, "permeability", "transformers")).toBeUndefined();
    expect(getPropertyDisplayValue(material, "permeability", "transformers")).toBeUndefined();
    expect(getPropertyDisplayValue(material, "permeability")?.value).toBe(material.datasheet!.magnetic.maximumRelativePermeability);
  });

  it("keeps passive recommendations unranked when μin is the only active requirement", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Passive Components/ }));
    fireEvent.click(screen.getByRole("button", { name: /^High-frequency loss @0.1T\/20kHz/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Low-frequency loss @0.5T\/50Hz/ }));
    fireEvent.click(screen.getByRole("button", { name: /^B @10kA\/m/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    expect(screen.getByText("3 recommended grades")).toBeTruthy();
    expect(screen.queryByText(/Ranked by requirement fit/)).toBeNull();
    expect(screen.queryByText(/μin is not included in ranking/)).toBeNull();
    expect(screen.getByTestId("radar-labels").textContent).toContain("μin");
    expect(screen.queryByText("No materials match your criteria")).toBeNull();
  });

  it("does not change passive ranking when μin is toggled", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Passive Components/ }));
    fireEvent.click(screen.getByRole("button", { name: /^μin/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    const rankedNames = () => screen.getAllByLabelText(/^Match rank \d/).map((badge) =>
      badge.closest(".group")?.querySelector("h3")?.textContent,
    );
    const withoutInitialPermeability = rankedNames();
    expect(withoutInitialPermeability.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Requirements" }));
    fireEvent.click(screen.getByRole("button", { name: /^μin/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    expect(rankedNames()).toEqual(withoutInitialPermeability);
  });

  it("keeps μmax unchanged for other applications", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Robotics & Compact Motors/ }));
    expect(screen.getByRole("button", { name: "μmax Maximum relative permeability from datasheet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^μin/ })).toBeNull();
  });

  it.each([
    { tuned: false, value: 70, expected: "10" },
    { tuned: true, value: 80, expected: "80" },
  ])("restores passive μin priority without overwriting fine-tuned settings", ({ tuned, value, expected }) => {
    sessionStorage.setItem("hoganas-selector-state", JSON.stringify({
      applicationId: "transformers",
      step: "properties",
      hasUserFineTuned: tuned,
      weights: [{ key: "permeability", value, active: true }],
    }));
    renderSelector("/selector?step=properties");
    const option = screen.getByRole("button", { name: /^μin/ });
    expect(option.parentElement?.querySelector('[role="slider"]')?.getAttribute("aria-valuenow")).toBe(expected);
  });

  it.each(["Simple geometry", "Complex geometry"])("shows solenoid induction at 1200 A/m for %s", (geometry) => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Solenoids & Actuators/ }));
    expect(screen.getByRole("button", { name: /^B @1200 A\/m/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: geometry }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    expect(screen.getByText("≈0.70 T")).toBeTruthy();
    expect(screen.getByText("1.36 T")).toBeTruthy();
    expect(screen.getByTestId("radar-labels").textContent).toContain("B @1200 A/m");
  });

  it("compares PASC and Somaloy on the same field basis", () => {
    const compared = materials.filter((material) => ["pasc-phosphorus", "somaloy-500-1p"].includes(material.id));
    localStorage.setItem("hoganas-selected-application", "solenoids-actuators");
    saveComparedMaterials(compared);
    render(<MemoryRouter><Compare /></MemoryRouter>);
    const row = screen.getByRole("cell", { name: "B @1200 A/m" }).closest("tr")!;
    expect(within(row).getByText("≈0.70 T")).toBeTruthy();
    expect(within(row).getByText("1.36 T")).toBeTruthy();
    expect(screen.getByText(/interpolation from the Somaloy finite-element magnetising curve/)).toBeTruthy();
    expect(screen.getByTestId("radar-labels").textContent).toContain("B @1200 A/m");
  });

  it("ranks solenoid materials using induction at 1200 A/m when fine-tuned", () => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", { name: /^Solenoids & Actuators/ }));
    fireEvent.click(screen.getByRole("button", { name: /^μmax/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    const pascCard = screen.getByRole("heading", { name: "PASC (ASC 100.29 + P)" }).closest<HTMLElement>(".group")!;
    const somaloyCard = screen.getByRole("heading", { name: /^Somaloy 500 1P/ }).closest<HTMLElement>(".group")!;
    expect(within(pascCard).getByLabelText("Match rank 1")).toBeTruthy();
    expect(within(somaloyCard).getByLabelText("Match rank 2")).toBeTruthy();
    expect(within(somaloyCard).getByText("≈0.70 T")).toBeTruthy();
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

  it.each(["passive", "manual"])("shows each frequency property once in %s radar charts", (path) => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", {
      name: path === "passive" ? /^Passive Components/ : "Skip, fine-tune properties yourself",
    }));
    if (path === "manual") {
      fireEvent.click(screen.getByRole("button", { name: /^High-frequency loss @0.1T\/20kHz/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Low-frequency loss @0.5T\/50Hz/ }));
    } else {
      fireEvent.click(screen.getByRole("button", { name: /^High-frequency loss @0.1T\/10kHz/ }));
    }

    const verifyChart = () => {
      const chart = screen.getByTestId("radar-labels");
      const labels = chart.textContent!.split("|");
      expect(labels).toContain("High-frequency loss @0.1T/20kHz");
      expect(labels).toContain("Low-frequency loss @0.5T/50Hz");
      expect(new Set(labels).size).toBe(labels.length);
      chart.getAttribute("data-lengths")!.split(",").forEach((length) => {
        expect(Number(length)).toBe(labels.length);
      });
    };

    verifyChart();
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));
    verifyChart();
  });

  it.each(["application", "manual"])("shows only requirement values in %s ranked results", (path) => {
    renderSelector();
    fireEvent.click(screen.getByRole("button", {
      name: path === "application" ? /^Robotics & Compact Motors/ : "Skip, fine-tune properties yourself",
    }));
    fireEvent.click(screen.getByRole("button", { name: /^Core loss @1T\/100Hz/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simple geometry" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show \d+ materials/ }));

    expect(screen.getByText("Requirements", { selector: "p" })).toBeTruthy();
    expect(screen.queryByText("Requirements vs. Best Match")).toBeNull();
    expect(screen.getByText(/Ranked by requirement fit/)).toBeTruthy();
    const chart = screen.getByTestId("radar-labels");
    const labels = chart.textContent!.split("|");
    const datasets: { label: string; data: number[] }[] = JSON.parse(chart.getAttribute("data-datasets")!);
    expect(datasets).toHaveLength(1);
    expect(datasets[0].label).toBe(path === "application" ? "Selected properties" : "Your requirements");
    expect(datasets[0].data[labels.indexOf("Core loss @1T/100Hz")]).toBe(50);
    expect(chart.getAttribute("data-single-legend")).toBe("true");
  });
});
