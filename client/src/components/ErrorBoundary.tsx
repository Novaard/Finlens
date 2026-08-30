import { cn } from "@/lib/utils";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Shown instead of the full-screen treatment when a single panel fails. */
  compact?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  /** Short identifier a reader can quote when reporting the failure. */
  errorId: string | null;
  occurredAt: string | null;
}

/**
 * Locale without the language context.
 *
 * The boundary deliberately sits ABOVE `LanguageProvider` so it can still catch
 * a crash inside that provider. It therefore cannot call `useLanguage`, and
 * reads the persisted choice directly — guarded, because `localStorage` throws
 * outright when site data is blocked.
 */
function isIndonesianLocale(): boolean {
  try {
    return (localStorage.getItem("finlens-locale") ?? "id-ID") !== "en-US";
  } catch {
    return true;
  }
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorId: null, occurredAt: null };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Previously the boundary recorded nothing at all, so a crash left no trace
    // anywhere once the reader closed the tab.
    const errorId = Math.random().toString(36).slice(2, 8).toUpperCase();
    const occurredAt = new Date().toISOString();
    this.setState({ errorId, occurredAt });
    console.error(
      `[FinLens] render crash ${errorId} at ${window.location.pathname}\n`,
      error,
      errorInfo.componentStack,
    );
  }

  private reset = () => {
    this.setState({ hasError: false, error: null, errorId: null, occurredAt: null });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const isIndonesian = isIndonesianLocale();
    const { compact } = this.props;

    return (
      <div
        className={cn(
          "flex items-center justify-center bg-background p-6",
          compact ? "min-h-64" : "min-h-screen",
        )}
        role="alert"
      >
        <div className="panel w-full max-w-xl p-6 text-center">
          <AlertTriangle className="mx-auto mb-4 size-10 text-destructive" aria-hidden="true" />

          <h2 className="text-base font-semibold text-foreground">
            {isIndonesian ? "Terjadi kesalahan tak terduga" : "An unexpected error occurred"}
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {isIndonesian
              ? "Bagian ini gagal dirender. Data pasar Anda tidak terpengaruh — yang gagal hanyalah tampilannya."
              : "This view failed to render. Your market data is unaffected — only the display failed."}
          </p>

          {this.state.errorId && (
            <p className="mt-3 font-mono text-[11px] text-muted-foreground">
              {isIndonesian ? "Kode kesalahan" : "Error reference"}{" "}
              <span className="text-foreground">{this.state.errorId}</span>
              {this.state.occurredAt && ` · ${new Date(this.state.occurredAt).toLocaleTimeString()}`}
              {` · ${window.location.pathname}`}
            </p>
          )}

          {/* The raw stack is a development aid, not something to put in front
              of a reader; it is collapsed and only rendered in dev builds. */}
          {import.meta.env.DEV && this.state.error?.stack && (
            <details className="mt-3 text-left">
              <summary className="cursor-pointer text-[11px] text-muted-foreground">
                {isIndonesian ? "Detail teknis" : "Technical detail"}
              </summary>
              <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-muted p-3 text-[10px] leading-relaxed whitespace-break-spaces text-muted-foreground">
                {this.state.error.stack}
              </pre>
            </details>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {/* Reloading re-enters the same deterministic crash, so the primary
                action clears the boundary and the secondary leaves the route. */}
            <button
              type="button"
              onClick={this.reset}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {isIndonesian ? "Coba render ulang" : "Try rendering again"}
            </button>
            <button
              type="button"
              onClick={() => {
                this.reset();
                window.location.assign("/");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-accent"
            >
              <Home className="size-3.5" aria-hidden="true" />
              {isIndonesian ? "Kembali ke ringkasan" : "Back to overview"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
