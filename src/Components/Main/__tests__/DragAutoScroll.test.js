import React, { act } from "react";
import { createRoot } from "react-dom/client";
import DragAutoScroll, {
  computeEdgeScrollDelta,
  findScrollableAncestor,
} from "../DragAutoScroll";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockUseDragLayer = jest.fn();

jest.mock("react-dnd", () => ({
  useDragLayer: (...args) => mockUseDragLayer(...args),
}));

describe("computeEdgeScrollDelta", () => {
  test("scrolls upward when pointer is in top edge zone and accelerates near edge", () => {
    const gentle = computeEdgeScrollDelta(100, 0, 800, 120, 100, 16.67);
    const fast = computeEdgeScrollDelta(5, 0, 800, 120, 100, 16.67);

    expect(gentle).toBeLessThan(0);
    expect(fast).toBeLessThan(gentle);
  });

  test("scrolls downward when pointer is in bottom edge zone and accelerates near edge", () => {
    const gentle = computeEdgeScrollDelta(720, 0, 800, 120, 100, 16.67);
    const fast = computeEdgeScrollDelta(795, 0, 800, 120, 100, 16.67);

    expect(gentle).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(gentle);
  });

  test("returns 0 when pointer is safely inside the middle of the viewport", () => {
    expect(computeEdgeScrollDelta(400, 0, 800, 120, 100, 16.67)).toBe(0);
  });
});

describe("DragAutoScroll component", () => {
  let container;
  let root;
  let rafQueue;
  let originalScrollBy;
  let originalRaf;
  let originalCancelRaf;
  let originalElementFromPoint;
  let originalInnerHeight;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    rafQueue = [];
    originalScrollBy = window.scrollBy;
    originalRaf = window.requestAnimationFrame;
    originalCancelRaf = window.cancelAnimationFrame;
    originalElementFromPoint = document.elementFromPoint;
    originalInnerHeight = window.innerHeight;

    window.scrollBy = jest.fn();
    window.requestAnimationFrame = jest.fn((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    window.cancelAnimationFrame = jest.fn();
    document.elementFromPoint = jest.fn(() => null);
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: 800,
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.removeChild(container);

    window.scrollBy = originalScrollBy;
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
    document.elementFromPoint = originalElementFromPoint;
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: originalInnerHeight,
    });
  });

  const flushFrame = (timestamp) => {
    const cb = rafQueue.shift();
    if (cb) {
      act(() => {
        cb(timestamp);
      });
    }
  };

  test("scrolls window upward while dragging near the top edge and ignores Chrome (0,0) end event", () => {
    mockUseDragLayer.mockReturnValue({ isDragging: true });
    act(() => {
      root.render(<DragAutoScroll />);
    });

    const dragOverTop = new Event("dragover", { bubbles: true });
    Object.defineProperty(dragOverTop, "clientX", { value: 200 });
    Object.defineProperty(dragOverTop, "clientY", { value: 20 });
    window.dispatchEvent(dragOverTop);

    flushFrame(100);
    expect(window.scrollBy).toHaveBeenCalledTimes(1);
    expect(window.scrollBy.mock.calls[0][0]).toBe(0);
    expect(window.scrollBy.mock.calls[0][1]).toBeLessThan(0);

    // Chrome bogus (0, 0) dragover must not overwrite pointer or cause sudden jumps
    window.scrollBy.mockClear();
    const dragOverMiddle = new Event("dragover", { bubbles: true });
    Object.defineProperty(dragOverMiddle, "clientX", { value: 200 });
    Object.defineProperty(dragOverMiddle, "clientY", { value: 400 });
    window.dispatchEvent(dragOverMiddle);

    const bogusZero = new Event("dragover", { bubbles: true });
    Object.defineProperty(bogusZero, "clientX", { value: 0 });
    Object.defineProperty(bogusZero, "clientY", { value: 0 });
    window.dispatchEvent(bogusZero);

    flushFrame(116.67);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test("scrolls scrollable tree container when hovering near its top edge", () => {
    mockUseDragLayer.mockReturnValue({ isDragging: true });

    const sidebar = document.createElement("div");
    sidebar.style.overflowY = "auto";
    Object.defineProperty(sidebar, "scrollHeight", { value: 1200, configurable: true });
    Object.defineProperty(sidebar, "clientHeight", { value: 400, configurable: true });
    sidebar.scrollTop = 300;
    sidebar.getBoundingClientRect = () => ({
      top: 80,
      bottom: 480,
      left: 0,
      right: 360,
      width: 360,
      height: 400,
    });
    const child = document.createElement("span");
    sidebar.appendChild(child);
    document.body.appendChild(sidebar);

    expect(findScrollableAncestor(child)).toBe(sidebar);
    document.elementFromPoint.mockReturnValue(child);

    try {
      act(() => {
        root.render(<DragAutoScroll />);
      });

      const dragOverSidebarTop = new Event("dragover", { bubbles: true });
      Object.defineProperty(dragOverSidebarTop, "clientX", { value: 100 });
      Object.defineProperty(dragOverSidebarTop, "clientY", { value: 95 });
      window.dispatchEvent(dragOverSidebarTop);

      flushFrame(100);
      expect(sidebar.scrollTop).toBeLessThan(300);
      expect(window.scrollBy).not.toHaveBeenCalled();
    } finally {
      document.body.removeChild(sidebar);
    }
  });

  test("stops scrolling when drag ends", () => {
    mockUseDragLayer.mockReturnValue({ isDragging: true });
    act(() => {
      root.render(<DragAutoScroll />);
    });

    const dragOverBottom = new Event("dragover", { bubbles: true });
    Object.defineProperty(dragOverBottom, "clientX", { value: 200 });
    Object.defineProperty(dragOverBottom, "clientY", { value: 790 });
    window.dispatchEvent(dragOverBottom);

    mockUseDragLayer.mockReturnValue({ isDragging: false });
    act(() => {
      root.render(<DragAutoScroll />);
    });

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });
});
