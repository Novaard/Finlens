/**
 * Development probe: reads the live news pipeline for a reader profile.
 *
 * Run with `npx tsx scripts/probe-news.ts ID US`. Prints what was linked and
 * what was not, which is the fastest way to see whether feed changes actually
 * reach the reader.
 */

import { getNews } from "../server/marketData";
import { describeInstrument } from "../server/instrumentIdentity";
import { closeConnection } from "../server/db/connection";

const markets = process.argv.slice(2).filter(Boolean);

async function main() {
  const feed = await getNews({ markets: markets.length ? markets : ["ID", "US"], limit: 20 });
  console.log(`feeds read: ${feed.coverage?.feedsRead ?? "?"}`);
  console.log(`publishers: ${feed.sources?.length ?? 0}`);
  console.log(`articles:   ${feed.items.length}`);
  if (feed.coverage?.marketsWithoutLocalFeed.length) {
    console.log(`no local feed for: ${feed.coverage.marketsWithoutLocalFeed.join(", ")}`);
  }
  console.log("");
  for (const item of feed.items.slice(0, 15)) {
    console.log(
      `[${String(item.relevance).padStart(3)}] ${item.source} (${item.language ?? "?"}) | ${item.markets.join(",") || "-"} | ${item.topics.join(",") || "-"}`,
    );
    console.log(`      ${item.title.slice(0, 110)}`);
    if (item.linkedInstruments.length) {
      console.log(`      -> ${item.linkedInstruments.map(link => `${link.name} (${link.id})`).join("; ")}`);
    }
  }

  console.log("\nidentity samples:");
  for (const symbol of ["BBCA.JK", "AAPL", "^JKSE", "EURUSD=X", "GC=F", "BTC-USD", "7203.T", "ASML.AS"]) {
    const identity = describeInstrument(symbol);
    console.log(`  ${symbol.padEnd(10)} -> ${identity.id.padEnd(34)} ${identity.venue} / ${identity.currency ?? "?"}`);
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeConnection());
