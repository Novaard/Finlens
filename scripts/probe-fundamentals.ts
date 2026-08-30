/**
 * Development probe for the fundamental metric matrix.
 *
 * `npx tsx scripts/probe-fundamentals.ts BBCA.JK AAPL` prints, per symbol, how
 * many metrics came from a provider, how many FinLens computed, and which ones
 * it still cannot state. That coverage split is the whole point of the matrix,
 * so it is the thing worth looking at after any provider change.
 */

import { getFundamentals } from "../server/marketData";
import { closeConnection } from "../server/db/connection";

const symbols = process.argv.slice(2).filter(Boolean);

async function main() {
  for (const symbol of symbols.length ? symbols : ["BBCA.JK", "AAPL"]) {
    try {
      const data = (await getFundamentals(symbol)) as any;
      const matrix = data.matrix;
      if (!matrix) {
        console.log(`\n${symbol}: no matrix on this response (source: ${data.source})`);
        continue;
      }
      const { reported, derived, unavailable, total } = matrix.coverage;
      console.log(`\n=== ${symbol} (${data.source}) currency=${matrix.currency}`);
      console.log(`coverage: ${reported} reported, ${derived} derived, ${unavailable} unavailable of ${total}`);
      for (const group of matrix.groups) {
        const shown = group.metrics
          .filter((metric: any) => metric.value !== null)
          .map((metric: any) => `${metric.key}=${Number(metric.value).toPrecision(4)}${metric.origin === "derived" ? "*" : ""}`);
        console.log(`  ${group.label.en}: ${shown.join(", ") || "(nothing available)"}`);
      }
      const gaps = matrix.groups
        .flatMap((group: any) => group.metrics)
        .filter((metric: any) => metric.origin === "unavailable")
        .map((metric: any) => metric.key);
      if (gaps.length) console.log(`  unavailable: ${gaps.join(", ")}`);
    } catch (error) {
      console.log(`\n${symbol}: ${error instanceof Error ? error.message : error}`);
    }
  }
  console.log("\n(* = computed by FinLens from reported statement lines)");
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeConnection());
