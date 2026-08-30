import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guards against a bilingual copy pair reaching the reader as text.
 *
 * FinLens carries user-facing copy as `{ id, en }` pairs. TypeScript catches
 * the client half of this — passing such an object where React wants a
 * `ReactNode` is a type error — but it cannot catch the server half, because
 * `${someObject}` inside a template literal is perfectly legal TypeScript and
 * silently produces the string "[object Object]".
 *
 * That is not hypothetical. Making the macro regime bilingual turned
 * `regime.label` into a pair while `getSummaryReport` still interpolated it
 * directly, so the second line of the daily brief read
 * "Regime makro: [object Object]. [object Object]" in the running app. The
 * router test did not catch it, because its mock returns a plain string for
 * the regime.
 */
const SERVER_ROOT = fileURLToPath(new URL(".", import.meta.url));

/**
 * Reads a source file with line endings normalised.
 *
 * The working tree is CRLF. Without this, the function slice below never finds
 * its terminator, silently swallows the rest of the file, and the test fails
 * against code that is perfectly correct — which is exactly what it did.
 */
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

/**
 * Field names that are an `{ id, en }` pair everywhere they appear.
 *
 * Deliberately narrow. `label`, `description`, `method`, and `hint` are all
 * overloaded in this codebase — a FRED series label, a provider host name, a
 * region id — so listing them bare would produce false positives, and a test
 * that cries wolf gets deleted rather than fixed.
 */
const BILINGUAL_FIELDS = ["explanation", "caveat", "methodology", "interpretation", "basis", "disclaimer", "marketTone"];

/**
 * Qualified paths whose last segment is too common to list on its own.
 *
 * `regime.label` is a pair even though a bare `label` usually is not, and it is
 * the exact path that shipped "[object Object]" to the daily brief.
 */
const BILINGUAL_PATHS = ["regime\\.label", "regime\\.explanation"];

describe("bilingual copy", () => {
  it("never interpolates a bilingual pair into a template literal", () => {
    // Matches `${x.explanation}` but not `${x.explanation.id}`, `.en`, or
    // `[language]`, because the closing brace must follow the name immediately.
    const suspects = [...BILINGUAL_FIELDS.map(field => `\\.${field}`), ...BILINGUAL_PATHS.map(path => `\\.${path}`)];
    const offenders: string[] = [];

    for (const path of sourceFiles(SERVER_ROOT)) {
      read(path)
        .split("\n")
        .forEach((line, index) => {
          for (const suspect of suspects) {
            if (!new RegExp(`\\$\\{[^}]*${suspect}\\}`).test(line)) continue;
            offenders.push(`${path.slice(SERVER_ROOT.length)}:${index + 1} — ${line.trim().slice(0, 110)}`);
            break;
          }
        });
    }

    expect(
      offenders,
      `A bilingual pair interpolated as text renders "[object Object]" to the reader:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  it("declares both languages on every copy pair the daily brief returns", () => {
    // The brief is assembled entirely in `getSummaryReport`, and every string it
    // returns is a pair. Checking this one function is worth more than a
    // codebase-wide heuristic, because `id` doubles as an identifier key
    // throughout the server and cannot be told apart from Indonesian by regex.
    const source = read(join(SERVER_ROOT, "marketData.ts"));
    const report = source.slice(source.indexOf("export async function getSummaryReport"));
    const terminator = report.indexOf("\n}\n");
    expect(terminator, "could not find the end of getSummaryReport").toBeGreaterThan(0);

    const body = report.slice(0, terminator);
    const idKeys = (body.match(/\bid:\s*[`"']/g) ?? []).length;
    const enKeys = (body.match(/\ben:\s*[`"']/g) ?? []).length;

    expect(idKeys).toBeGreaterThan(0);
    expect(enKeys, "every Indonesian string in the daily brief needs an English partner").toBe(idKeys);
  });
});
