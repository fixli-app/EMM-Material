import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RadarChart from "@/components/RadarChart";

describe("wide radar labels", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("draws every part of long labels inside the wider canvas", () => {
    const fillText = vi.fn();
    const measureText = (text: string) => ({ width: text.length * 5 } as TextMetrics);
    const context: Partial<CanvasRenderingContext2D> = {
      scale: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      fill: vi.fn(),
      restore: vi.fn(),
      arc: vi.fn(),
      fillText,
      measureText,
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as CanvasRenderingContext2D);

    const labels = ["μmax", "High-frequency loss @0.1T/20kHz", "TRS", "Low-frequency loss @0.5T/60Hz"];
    const { getByLabelText } = render(
      <RadarChart size={300} wideLabels labels={labels} datasets={[{ label: "Test", data: [50, 50, 50, 50], color: "blue" }]} />,
    );
    const canvas = getByLabelText("Radar chart") as HTMLCanvasElement;
    const calls = fillText.mock.calls;

    expect(calls.map(([text]) => text).join(" ")).toBe(labels.join(" "));
    calls.forEach(([text, x, y]) => {
      const halfWidth = measureText(text).width / 2;
      expect(x - halfWidth).toBeGreaterThanOrEqual(0);
      expect(x + halfWidth).toBeLessThanOrEqual(canvas.width);
      expect(y).toBeGreaterThanOrEqual(5);
      expect(y).toBeLessThanOrEqual(canvas.height - 5);
    });
  });
});
