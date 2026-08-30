import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Source-level accessibility guards.
 *
 * These assert the *invariants* FinLens promises — a global focus indicator,
 * reduced-motion gating, labelled controls, pressed state on toggles — rather
 * than the presence of a particular utility class in a particular file, so a
 * refactor that keeps the guarantee does not fail the suite.
 */
const projectFile = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("FinLens accessibility baseline", () => {
  it("gates every animation behind prefers-reduced-motion", () => {
    const css = projectFile("../client/src/index.css");
    expect(css).toContain("prefers-reduced-motion");
    // Keyframe animations must live inside a no-preference block, never at the
    // top level where a reduced-motion user would still receive them.
    const animationRules = css.match(/animation:\s*finlens-[a-z-]+/g) ?? [];
    expect(animationRules.length).toBeGreaterThan(0);
    for (const rule of animationRules) {
      const position = css.indexOf(rule);
      const enclosingGuard = css.lastIndexOf("prefers-reduced-motion: no-preference", position);
      expect(enclosingGuard, `${rule} must sit inside a reduced-motion guard`).toBeGreaterThan(-1);
    }
  });

  it("defines a visible keyboard focus indicator globally", () => {
    const css = projectFile("../client/src/index.css");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:/);
    // The focus ring must never be removed outright anywhere in the stylesheet.
    expect(css).not.toMatch(/outline:\s*(none|0)\s*;/);
  });

  it("labels the icon-only navigation and display controls", () => {
    const layout = projectFile("../client/src/components/DashboardLayout.tsx");
    // Icon-only buttons carry no text, so each needs an explicit accessible name.
    expect(layout).toContain("Toggle navigation");
    expect(layout).toContain("Change language");
    const themeSwitcher = projectFile("../client/src/components/ThemeSwitcher.tsx");
    expect(themeSwitcher).toContain("Change theme");
  });

  it("never gates an explanation behind an audience mode", () => {
    // FinLens used to split every explanation across a Beginner/Expert switch,
    // which meant the formula and the source were invisible to whoever had not
    // found the toggle -- and the disclaimers were invisible to everyone else.
    // Explanations are now unconditional, and this test keeps them that way.
    const infoTip = projectFile("../client/src/components/InfoTip.tsx");
    expect(infoTip).not.toContain("useInsightLevel");
    // The precise definition and the formula render alongside the plain reading
    // rather than behind a condition.
    expect(infoTip).toContain("{precise}");
    expect(infoTip).toContain("{entry.formula}");

    for (const path of [
      "../client/src/components/DashboardLayout.tsx",
      "../client/src/components/CommandPalette.tsx",
      "../client/src/pages/Report.tsx",
      "../client/src/pages/Markets.tsx",
      "../client/src/pages/Intelligence.tsx",
      "../client/src/pages/Analysis.tsx",
    ]) {
      expect(projectFile(path), `${path} must not re-introduce the audience mode`).not.toContain("useInsightLevel");
    }
  });

  it("exposes pressed state on filter and study toggles", () => {
    for (const path of [
      "../client/src/pages/Screener.tsx",
      "../client/src/pages/Markets.tsx",
      "../client/src/components/MarketCharts.tsx",
    ]) {
      expect(projectFile(path), `${path} toggles must expose aria-pressed`).toContain("aria-pressed");
    }
  });

  it("keeps wide tables inside a horizontally scrollable container", () => {
    // A table wider than the viewport must scroll within its own panel rather
    // than forcing the page body to scroll sideways.
    for (const path of ["../client/src/pages/Screener.tsx", "../client/src/pages/Peers.tsx", "../client/src/pages/Workspace.tsx"]) {
      const source = projectFile(path);
      if (!source.includes("<table")) continue;
      expect(source, `${path} must wrap its table in overflow-x-auto`).toContain("overflow-x-auto");
    }
  });

  it("makes the price chart keyboard navigable", () => {
    const chart = projectFile("../client/src/components/MarketCharts.tsx");
    expect(chart).toContain("tabIndex={0}");
    expect(chart).toContain("onKeyDown");
    expect(chart).toContain("ArrowRight");
    expect(chart).toContain("ArrowLeft");
  });

  it("does not disable pinch zoom", () => {
    const html = projectFile("../client/index.html");
    // Check the viewport directive itself rather than the whole file, so a
    // comment mentioning the anti-pattern does not read as the anti-pattern.
    const viewport = html.match(/<meta\s+name="viewport"\s+content="([^"]*)"/)?.[1];
    expect(viewport, "index.html must declare a viewport meta").toBeTruthy();
    expect(viewport).not.toContain("maximum-scale");
    expect(viewport).not.toContain("user-scalable=no");
  });
});
