import { onlineMonitor as webMonitor } from "../online.web";

describe("onlineMonitor (web)", () => {
  const original = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: original,
    });
  });

  it("navigator.onLine이 false면 오프라인이다", () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: false },
    });
    expect(webMonitor.getStatus().isOnline).toBe(false);
  });

  it("online/offline 이벤트를 구독한다", () => {
    const listeners: Record<string, Array<() => void>> = { online: [], offline: [] };
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    });
    const win = {
      addEventListener: (type: string, fn: () => void) => {
        listeners[type]?.push(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        listeners[type] = (listeners[type] ?? []).filter((x) => x !== fn);
      },
    };
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: win,
    });

    const seen: boolean[] = [];
    const unsub = webMonitor.subscribe(({ isOnline }) => seen.push(isOnline));

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: false },
    });
    listeners.offline?.forEach((fn) => fn());
    expect(seen.at(-1)).toBe(false);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    });
    listeners.online?.forEach((fn) => fn());
    expect(seen.at(-1)).toBe(true);

    unsub();
  });
});
