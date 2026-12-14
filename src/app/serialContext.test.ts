import { describe, expect, it } from "vitest";
import {
  getAutoConnectPort,
  type SerialPortInfo,
} from "@/app/serialContext";

const port = (label: string): SerialPortInfo => ({
  port: {} as SerialPort,
  label,
});

describe("serial auto-connect port selection", () => {
  it("selects the only available port", () => {
    const candidate = port("USB Device");

    expect(getAutoConnectPort([candidate])).toBe(candidate);
  });

  it("does not guess when no ports or multiple ports are available", () => {
    expect(getAutoConnectPort([])).toBeNull();
    expect(getAutoConnectPort([port("USB Device 1"), port("USB Device 2")])).toBeNull();
  });
});
