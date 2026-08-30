import { PageHeader, Panel, StateBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { ALL_NAV_ITEMS } from "@/components/navigation";
import { Compass, Home } from "lucide-react";
import { Link, useLocation } from "wouter";

/**
 * The 404 route.
 *
 * This page never adopted the design system: it painted a slate-and-white card
 * with a blue button regardless of the active palette, so on the default
 * near-black theme it flipped the whole viewport to white. It was also the only
 * page in FinLens with no Indonesian copy.
 *
 * It now renders inside the normal chrome, on tokens, in both languages — and
 * offers somewhere to go rather than only a way back.
 */
export default function NotFound() {
  const [location] = useLocation();
  const { isIndonesian } = useLanguage();
  const language = isIndonesian ? "id" : "en";

  return (
    <div className="finlens-enter space-y-3">
      <PageHeader
        eyebrow={isIndonesian ? "Halaman tidak ditemukan" : "Page not found"}
        title="404"
        description={
          isIndonesian
            ? "Alamat yang Anda buka tidak ada di FinLens. Mungkin tautannya sudah berubah, atau ada salah ketik pada alamatnya."
            : "The address you opened does not exist in FinLens. The link may have changed, or the address may contain a typo."
        }
      />

      <Panel>
        <StateBlock
          variant="empty"
          title={isIndonesian ? `Tidak ada halaman di ${location}` : `Nothing is routed at ${location}`}
          description={
            isIndonesian
              ? "Pilih salah satu tujuan di bawah, atau kembali ke ringkasan pasar."
              : "Pick a destination below, or go back to the market overview."
          }
          action={
            <Button size="sm" asChild>
              <Link href="/">
                <Home className="mr-1.5 size-4" aria-hidden="true" />
                {isIndonesian ? "Ke ringkasan" : "Go to overview"}
              </Link>
            </Button>
          }
        />
      </Panel>

      <Panel className="p-3">
        <h2 className="eyebrow mb-2 inline-flex items-center gap-1.5">
          <Compass className="size-3.5" aria-hidden="true" />
          {isIndonesian ? "Semua halaman" : "Every page"}
        </h2>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {ALL_NAV_ITEMS.map(item => (
            <Link
              key={item.path}
              href={item.path}
              className="panel-sunken flex items-start gap-2.5 px-2.5 py-2 transition-colors hover:bg-accent"
            >
              <item.icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs font-medium">{item.label[language]}</span>
                <span className="block text-[10px] leading-snug text-muted-foreground">{item.hint[language]}</span>
              </span>
            </Link>
          ))}
        </div>
      </Panel>
    </div>
  );
}
