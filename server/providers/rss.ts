/**
 * Minimal RSS 2.0 / Atom reader.
 *
 * FinLens only needs title, link, publication time, summary, and publisher from
 * a handful of well-formed feeds, so a focused extractor is preferred over
 * adding an XML dependency. It is deliberately tolerant: a malformed entry is
 * skipped rather than failing the whole feed.
 */

import { fetchText } from "./http";

export type FeedEntry = {
  title: string;
  link: string;
  publishedAt: string;
  summary: string | null;
  publisher: string;
};

/**
 * Unwraps CDATA sections.
 *
 * This has to run BEFORE any tag stripping. `<![CDATA[Some headline]]>` matches
 * the tag pattern `<[^>]*>` in its entirety -- there is no `>` inside it -- so
 * stripping first deletes the headline along with its wrapper, leaving an empty
 * title and causing `parseFeed` to drop the entry. That silently emptied 23 of
 * the 84 registered feeds, including every Indonesian source.
 */
const unwrapCdata = (value: string): string => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

const decodeEntities = (value: string): string =>
  unwrapCdata(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&");

/**
 * Plain text from a feed field.
 *
 * CDATA first, then markup, then entities -- and markup once more, because a
 * feed that escaped its HTML (`&lt;p&gt;`) only reveals those tags after the
 * entities are decoded. Without the second pass those tags reach the card.
 */
const stripTags = (value: string): string =>
  decodeEntities(unwrapCdata(value).replace(/<[^>]*>/g, " "))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Reads the text content of the first `<tag>` inside an entry block. */
function tagText(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? stripTags(match[1]) : null;
}

/** Atom links carry the URL in an attribute rather than as element text. */
function atomLink(block: string): string | null {
  const match = block.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i);
  return match ? decodeEntities(match[1]).trim() : null;
}

function toIsoDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function parseFeed(xml: string, publisherFallback: string): FeedEntry[] {
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];
  return blocks.flatMap(block => {
    const title = tagText(block, "title");
    const link = tagText(block, "link") || atomLink(block);
    if (!title || !link) return [];

    const publishedAt =
      toIsoDate(tagText(block, "pubDate")) ??
      toIsoDate(tagText(block, "published")) ??
      toIsoDate(tagText(block, "updated")) ??
      toIsoDate(tagText(block, "dc:date"));
    if (!publishedAt) return [];

    const summary = tagText(block, "description") ?? tagText(block, "summary") ?? tagText(block, "content");
    // RSS `<source>` names the originating publication when a feed aggregates several.
    const publisher = tagText(block, "source") ?? publisherFallback;

    return [{
      title,
      link,
      publishedAt,
      summary: summary && summary !== title ? summary.slice(0, 600) : null,
      publisher,
    }];
  });
}

export async function readFeed(url: string, publisherFallback: string, headers?: Record<string, string>): Promise<FeedEntry[]> {
  return parseFeed(await fetchText(url, { headers }), publisherFallback);
}
