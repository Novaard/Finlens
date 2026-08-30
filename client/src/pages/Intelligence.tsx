import { InfoTip, PlainNote } from "@/components/InfoTip";
import { PageHeader, Panel, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMarketProfile } from "@/contexts/MarketProfileContext";
import { formatDateTime, formatRelative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowDownWideNarrow, ArrowUpRight, Clock3, FileSearch, Filter, Globe2, Link2, Tags } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";

const CATEGORIES = ["all", "macro", "geopolitics", "central-bank", "earnings"] as const;
type Category = (typeof CATEGORIES)[number];

const CATEGORY_LABEL: Record<Category, { id: string; en: string }> = {
  all: { id: "Semua", en: "All" },
  macro: { id: "Makro", en: "Macro" },
  geopolitics: { id: "Geopolitik", en: "Geopolitics" },
  "central-bank": { id: "Bank sentral", en: "Central bank" },
  earnings: { id: "Laba emiten", en: "Earnings" },
};

const SENTIMENT_CLASS: Record<string, string> = {
  positive: "bg-bull-muted text-bull",
  negative: "bg-bear-muted text-bear",
  neutral: "bg-warn-muted text-warn",
};

export default function Intelligence() {
  const [category, setCategory] = useState<Category>("all");
  const [topic, setTopic] = useState<string | null>(null);
  const [onlyMyMarkets, setOnlyMyMarkets] = useState(false);
  // Newest first is the default: the first question of a news feed is what just
  // happened. Relevance ordering stays available for reading by importance.
  const [sort, setSort] = useState<"newest" | "relevance">("newest");
  const { locale, isIndonesian } = useLanguage();
  const { ordered, entryOf } = useMarketProfile();
  const language = isIndonesian ? "id" : "en";

  // The reader's markets decide which feeds are read and how stories are
  // ranked. They do not filter anything out unless the reader asks, so a
  // globally important story still reaches someone with a narrow profile.
  const news = trpc.intelligence.news.useQuery(
    {
      category,
      markets: ordered,
      filterMarkets: onlyMyMarkets ? ordered : [],
      topics: topic ? [topic] : [],
      sort,
    },
    { refetchInterval: 15 * 60_000, placeholderData: previous => previous },
  );
  const filters = trpc.intelligence.newsFilters.useQuery(undefined, { staleTime: Infinity });
  const items = news.data?.items ?? [];

  /**
   * Splits the feed into dated runs while preserving the server's order.
   *
   * Grouping is applied only for chronological ordering; under relevance
   * ordering a date heading would imply a sequence the list does not follow.
   */
  const dayGroups = useMemo(() => {
    if (sort !== "newest") return [{ key: "all", label: null as string | null, articles: items }];

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayMs = 86_400_000;

    const labelFor = (published: string) => {
      const day = new Date(published);
      if (Number.isNaN(day.getTime())) return isIndonesian ? "Tanggal tidak diketahui" : "Undated";
      day.setHours(0, 0, 0, 0);
      const distance = Math.round((today.getTime() - day.getTime()) / dayMs);
      if (distance <= 0) return isIndonesian ? "Hari ini" : "Today";
      if (distance === 1) return isIndonesian ? "Kemarin" : "Yesterday";
      return new Date(published).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
    };

    const groups: Array<{ key: string; label: string | null; articles: typeof items }> = [];
    for (const article of items) {
      const label = labelFor(article.publishedAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.articles.push(article);
      else groups.push({ key: label, label, articles: [article] });
    }
    return groups;
  }, [items, sort, isIndonesian, locale]);

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Pemantauan berbasis bukti" : "Evidence-linked monitoring"}
        title={isIndonesian ? "Feed intelijen pasar" : "Market intelligence feed"}
        description={
          isIndonesian
            ? "Setiap berita membawa kategori, arah sentimen, relevansi, instrumen terkait, dan penjelasan dampaknya."
            : "Every story carries a category, sentiment direction, relevance, linked instruments, and an impact explanation."
        }
        updatedAt={news.data?.refreshedAt}
        loading={news.isFetching}
        error={news.isError}
      />

      <PlainNote className="px-1">
        {isIndonesian
          ? "Mulai dari bagian “Mengapa ini penting”, lalu lihat instrumen yang terkait. Sentimen dihitung dari kata kunci pada judul, jadi perlakukan sebagai petunjuk kasar."
          : "Start with “Why this matters”, then look at the linked instruments. Sentiment is keyword-derived from the headline, so treat it as a rough hint."}
      </PlainNote>

      <Panel className="flex flex-wrap items-center gap-1.5 p-2">
        <Filter className="ml-1 size-3.5 text-muted-foreground" aria-hidden="true" />
        {CATEGORIES.map(item => (
          <button
            key={item}
            type="button"
            onClick={() => setCategory(item)}
            aria-pressed={category === item}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              category === item
                ? "bg-primary/12 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {CATEGORY_LABEL[item][language]}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1 rounded-md border border-border p-0.5">
          {(
            [
              ["newest", isIndonesian ? "Terbaru" : "Newest", Clock3],
              ["relevance", isIndonesian ? "Relevansi" : "Relevance", ArrowDownWideNarrow],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              onClick={() => setSort(value)}
              aria-pressed={sort === value}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition-colors",
                sort === value ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {ordered.length > 0 && (
          <button
            type="button"
            onClick={() => setOnlyMyMarkets(value => !value)}
            aria-pressed={onlyMyMarkets}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs font-medium transition-colors",
              onlyMyMarkets ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
            )}
          >
            <Globe2 className="size-3.5" aria-hidden="true" />
            {isIndonesian ? "Hanya pasar saya" : "Only my markets"}
          </button>
        )}
      </Panel>

      {/* Topic tags come from the linker's own vocabulary, so the UI can never
          offer a filter that would match nothing. */}
      {filters.data?.topics?.length ? (
        <Panel className="flex flex-wrap items-center gap-1.5 p-2">
          <Tags className="ml-1 size-3.5 text-muted-foreground" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setTopic(null)}
            aria-pressed={topic === null}
            className={cn(
              "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
              topic === null ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
            )}
          >
            {isIndonesian ? "Semua topik" : "All topics"}
          </button>
          {filters.data.topics.map(entry => (
            <button
              key={entry}
              type="button"
              onClick={() => setTopic(current => (current === entry ? null : entry))}
              aria-pressed={topic === entry}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                topic === entry ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {filters.data?.topicLabels?.[entry]?.[language] ?? entry.replace(/-/g, " ")}
            </button>
          ))}
        </Panel>
      ) : null}

      {news.data?.coverage && (
        <p className="px-1 text-[10px] leading-relaxed text-muted-foreground">
          {isIndonesian
            ? `${news.data.coverage.feedsRead} feed dibaca pada pembaruan ini, dari ${filters.data?.feedCount ?? "?"} sumber yang terdaftar.`
            : `${news.data.coverage.feedsRead} feeds read on this refresh, from ${filters.data?.feedCount ?? "?"} registered sources.`}
          {news.data.coverage.marketsWithoutLocalFeed.length > 0 && (
            <>
              {" "}
              {isIndonesian
                ? `Belum ada sumber lokal gratis untuk ${news.data.coverage.marketsWithoutLocalFeed.join(", ")}; liputan wilayah tetap ditampilkan.`
                : `No free local source exists yet for ${news.data.coverage.marketsWithoutLocalFeed.join(", ")}; regional coverage is still shown.`}
            </>
          )}
        </p>
      )}

      {news.isError ? (
        <Panel>
          <StateBlock
            variant="error"
            title={isIndonesian ? "Feed berita tidak tersedia" : "The news feed is unavailable"}
            description={
              isIndonesian
                ? "Semua penyedia berita gagal merespons pada pembaruan ini."
                : "Every news provider failed to respond on this refresh."
            }
            action={
              <Button size="sm" variant="outline" onClick={() => news.refetch()}>
                {isIndonesian ? "Coba lagi" : "Retry"}
              </Button>
            }
          />
        </Panel>
      ) : news.isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-56 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : !items.length ? (
        <Panel>
          <StateBlock
            variant="empty"
            title={isIndonesian ? "Belum ada artikel" : "No articles yet"}
            description={
              // Name the filters that are actually on. Blaming the category
              // when a topic or market filter emptied the list sends the reader
              // to change the wrong control.
              [
                category !== "all" &&
                  (isIndonesian
                    ? `kategori ${CATEGORY_LABEL[category].id.toLowerCase()}`
                    : `the ${CATEGORY_LABEL[category].en.toLowerCase()} category`),
                topic &&
                  (isIndonesian
                    ? `topik ${(filters.data?.topicLabels?.[topic]?.id ?? topic).toLowerCase()}`
                    : `the ${(filters.data?.topicLabels?.[topic]?.en ?? topic).toLowerCase()} topic`),
                onlyMyMarkets && (isIndonesian ? "hanya pasar Anda" : "your markets only"),
              ].filter(Boolean).length
                ? isIndonesian
                  ? `Tidak ada berita yang cocok dengan filter aktif: ${[
                      category !== "all" && `kategori ${CATEGORY_LABEL[category].id.toLowerCase()}`,
                      topic && `topik ${(filters.data?.topicLabels?.[topic]?.id ?? topic).toLowerCase()}`,
                      onlyMyMarkets && "hanya pasar Anda",
                    ].filter(Boolean).join(", ")}.`
                  : `No stories match the active filters: ${[
                      category !== "all" && `the ${CATEGORY_LABEL[category].en.toLowerCase()} category`,
                      topic && `the ${(filters.data?.topicLabels?.[topic]?.en ?? topic).toLowerCase()} topic`,
                      onlyMyMarkets && "your markets only",
                    ].filter(Boolean).join(", ")}.`
                : isIndonesian
                  ? "Tidak ada penyedia berita yang merespons pada pembaruan ini."
                  : "No news provider responded on this refresh."
            }
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCategory("all");
                  setTopic(null);
                  setOnlyMyMarkets(false);
                }}
              >
                {isIndonesian ? "Hapus semua filter" : "Clear every filter"}
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-4">
          {dayGroups.map(group => (
            <section key={group.key} className="space-y-2">
              {group.label && (
                <h2 className="sticky top-14 z-10 -mx-1 flex items-center gap-2 bg-background/90 px-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground backdrop-blur">
                  <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                  {group.label}
                  <span className="font-mono text-[10px] font-normal normal-case tracking-normal opacity-70">
                    {group.articles.length} {isIndonesian ? "berita" : "stories"}
                  </span>
                </h2>
              )}
              <div className="finlens-stagger grid gap-3 lg:grid-cols-2">
                {group.articles.map(article => (
            <Panel key={`${article.url}:${article.publishedAt}`} className="flex min-w-0 flex-col p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                  {article.category}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                    SENTIMENT_CLASS[article.sentiment],
                  )}
                >
                  {article.sentiment}
                  <InfoTip term="sentiment" className="size-3" />
                </span>
                <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                  {isIndonesian ? "Relevansi" : "Relevance"} {article.relevance}/100
                  <InfoTip term="relevance" />
                </span>
              </div>

              {/* h3: the article sits under its day heading, which is the h2. */}
              <h3 className="mt-2.5 text-sm font-semibold leading-snug">{article.title}</h3>

              {article.description && (
                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{article.description}</p>
              )}

              <div className="mt-2.5 rounded-lg border border-primary/15 bg-primary/[0.06] p-2.5">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                  <FileSearch className="size-3" aria-hidden="true" />
                  {isIndonesian ? "Mengapa ini penting" : "Why this matters"}
                </p>
                <p className="mt-1 text-xs leading-relaxed">{article.whyItMatters}</p>
              </div>

              {(article.linkedInstruments.length > 0 || article.markets.length > 0) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1">
                  {article.linkedInstruments.length > 0 && (
                    <Link2 className="mr-0.5 size-3 text-muted-foreground" aria-hidden="true" />
                  )}
                  {/* The instrument name, not the raw ticker: a reader should
                      not have to know that BBCA.JK is Bank Central Asia. */}
                  {article.linkedInstruments.map(link => (
                    <Link
                      key={link.id}
                      href={`/markets?symbol=${encodeURIComponent(link.symbol)}`}
                      title={`${link.name} (${link.symbol})`}
                      className="inline-flex min-h-6 items-center rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {link.name}
                    </Link>
                  ))}
                  {article.markets.slice(0, 4).map(code => (
                    <span
                      key={code}
                      title={entryOf(code)?.name[language] ?? code}
                      className="inline-flex min-h-6 items-center rounded border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-medium">{article.source}</p>
                  <time
                    dateTime={article.publishedAt}
                    title={formatDateTime(article.publishedAt, locale)}
                    className="mt-0.5 block text-[10px] text-muted-foreground"
                  >
                    {formatRelative(article.publishedAt, locale)}
                  </time>
                </div>
                <a
                  href={article.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-6 shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isIndonesian ? "Buka sumber" : "Open source"}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              </div>
                  </Panel>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
