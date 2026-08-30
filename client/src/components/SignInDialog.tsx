import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { Loader2, LogIn, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

/** Mirrors the server rule in `auth.register`. */
const MIN_PASSWORD_LENGTH = 10;

/**
 * Sign in or create a local FinLens account.
 *
 * The account is stored in this installation's own database — there is no
 * external identity provider and nothing leaves the machine.
 */
export function SignInDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isIndonesian } = useLanguage();
  const { login, register, pending } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === "register";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (isRegister && password.length < MIN_PASSWORD_LENGTH) {
      setError(
        isIndonesian
          ? `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`
          : `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
      return;
    }

    try {
      if (isRegister) await register({ email, password, name: name.trim() || undefined });
      else await login({ email, password });

      toast.success(
        isRegister
          ? isIndonesian ? "Akun dibuat. Selamat datang." : "Account created. Welcome."
          : isIndonesian ? "Berhasil masuk." : "Signed in.",
      );
      onOpenChange(false);
      setPassword("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isRegister
              ? isIndonesian ? "Buat akun FinLens" : "Create a FinLens account"
              : isIndonesian ? "Masuk ke FinLens" : "Sign in to FinLens"}
          </DialogTitle>
          <DialogDescription>
            {isIndonesian
              ? "Akun disimpan di database instalasi ini. Tidak ada layanan pihak ketiga dan tidak ada data yang keluar dari perangkat Anda."
              : "Your account lives in this installation's own database. No third-party service is involved and nothing leaves your machine."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3">
          {isRegister && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-name" className="text-xs">
                {isIndonesian ? "Nama tampilan" : "Display name"}{" "}
                <span className="text-muted-foreground">({isIndonesian ? "opsional" : "optional"})</span>
              </Label>
              <Input
                id="auth-name"
                value={name}
                onChange={event => setName(event.target.value)}
                autoComplete="name"
                className="h-9"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="auth-email" className="text-xs">
              {isIndonesian ? "Email" : "Email"}
            </Label>
            <Input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={event => setEmail(event.target.value)}
              autoComplete="email"
              className="h-9"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auth-password" className="text-xs">
              {isIndonesian ? "Kata sandi" : "Password"}
            </Label>
            <Input
              id="auth-password"
              type="password"
              required
              value={password}
              onChange={event => setPassword(event.target.value)}
              autoComplete={isRegister ? "new-password" : "current-password"}
              className="h-9"
            />
            {isRegister && (
              <p className="text-[11px] text-muted-foreground">
                {isIndonesian
                  ? `Minimal ${MIN_PASSWORD_LENGTH} karakter. Panjang lebih menentukan daripada campuran simbol.`
                  : `At least ${MIN_PASSWORD_LENGTH} characters. Length matters more than a mix of symbols.`}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-bear-muted px-2.5 py-2 text-xs text-bear">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
            ) : isRegister ? (
              <UserPlus className="mr-1.5 size-4" aria-hidden="true" />
            ) : (
              <LogIn className="mr-1.5 size-4" aria-hidden="true" />
            )}
            {isRegister
              ? isIndonesian ? "Buat akun" : "Create account"
              : isIndonesian ? "Masuk" : "Sign in"}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(isRegister ? "login" : "register");
            setError(null);
          }}
          className={cn("text-center text-xs text-muted-foreground transition-colors hover:text-foreground")}
        >
          {isRegister
            ? isIndonesian ? "Sudah punya akun? Masuk" : "Already have an account? Sign in"
            : isIndonesian ? "Belum punya akun? Buat akun" : "No account yet? Create one"}
        </button>
      </DialogContent>
    </Dialog>
  );
}
