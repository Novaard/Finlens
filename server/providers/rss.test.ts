import { describe, expect, it } from "vitest";
import { parseFeed } from "./rss";

/**
 * The CDATA case is the one that matters.
 *
 * `<![CDATA[…]]>` contains no `>`, so the tag pattern `<[^>]*>` matches the
 * whole construct including its text. Stripping tags before unwrapping CDATA
 * therefore deleted the headline, `parseFeed` dropped the entry for having no
 * title, and 23 of the 84 registered feeds silently produced nothing.
 */
const rssWithCdata = `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Laba BCA naik 12% pada kuartal II]]></title>
    <link><![CDATA[https://example.com/bca?a=1&amp;b=2]]></link>
    <pubDate>Sat, 30 Aug 2026 01:00:00 GMT</pubDate>
    <description><![CDATA[<p>Bank mencatat kenaikan <b>pendapatan bunga</b>.</p>]]></description>
  </item>
</channel></rss>`;

describe("parseFeed", () => {
  it("keeps a CDATA-wrapped title and link", () => {
    const entries = parseFeed(rssWithCdata, "Kontan");
    expect(entries).toHaveLength(1);
    expect(entries[0].title).toBe("Laba BCA naik 12% pada kuartal II");
    expect(entries[0].link).toBe("https://example.com/bca?a=1&b=2");
  });

  it("strips markup inside CDATA rather than leaking tags into the summary", () => {
    const [entry] = parseFeed(rssWithCdata, "Kontan");
    expect(entry.summary).toBe("Bank mencatat kenaikan pendapatan bunga .");
    expect(entry.summary).not.toContain("<");
    expect(entry.summary).not.toContain("]]>");
  });

  it("strips markup that was escaped as entities", () => {
    // A feed that escapes its HTML only reveals the tags after entity decoding,
    // so the tag pass has to run again afterwards.
    const escaped = `<rss><channel><item>
      <title>Fed holds rates</title>
      <link>https://example.com/fed</link>
      <pubDate>Sat, 30 Aug 2026 01:00:00 GMT</pubDate>
      <description>&lt;p&gt;The FOMC left the range &lt;i&gt;unchanged&lt;/i&gt;.&lt;/p&gt;</description>
    </item></channel></rss>`;
    const [entry] = parseFeed(escaped, "Wire");
    expect(entry.summary).not.toContain("<p>");
    expect(entry.summary).toContain("unchanged");
  });

  it("reads an Atom entry whose link is an attribute", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
      <title>ECB decision</title>
      <link rel="alternate" href="https://example.com/ecb"/>
      <updated>2026-08-30T01:00:00Z</updated>
      <summary>Rates unchanged.</summary>
    </entry></feed>`;
    const [entry] = parseFeed(atom, "ECB");
    expect(entry.link).toBe("https://example.com/ecb");
    expect(entry.title).toBe("ECB decision");
  });

  it("skips an entry with no title or no date rather than emitting a blank card", () => {
    const broken = `<rss><channel>
      <item><link>https://example.com/a</link><pubDate>Sat, 30 Aug 2026 01:00:00 GMT</pubDate></item>
      <item><title>No date here</title><link>https://example.com/b</link></item>
    </channel></rss>`;
    expect(parseFeed(broken, "Wire")).toHaveLength(0);
  });
});
