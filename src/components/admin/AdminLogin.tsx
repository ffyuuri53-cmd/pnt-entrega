import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "./AdminUi";

interface AdminLoginProps {
  onSuccess: () => void;
}

export function AdminLogin({ onSuccess }: AdminLoginProps) {
  const [accessKey, setAccessKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("pp_panel_theme") === "dark";
    setIsDark(saved);
    document.documentElement.classList.toggle("dark", saved);
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      window.localStorage.setItem("pp_panel_theme", next ? "dark" : "light");
      return next;
    });
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accessKey.trim()) {
      setError("Informe a senha de acesso.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/gerenciamento/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessKey: accessKey.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Não foi possível autenticar.");
        return;
      }
      onSuccess();
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-ink px-4 py-10 text-ink-foreground">
      <div className="absolute right-4 top-4">
        <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
      </div>
      <div className="w-full max-w-md rounded-3xl border border-border/70 bg-card p-6 text-foreground shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.2)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/api/brand/logo"
              alt="Logo Ponto de Coleta"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/logo.png")) {
                  e.currentTarget.src = "/logo.png";
                }
              }}
              className="h-10 w-10 shrink-0 rounded-xl bg-white p-1 object-contain shadow-sm"
            />
            <div>
              <h1 className="text-base font-extrabold leading-tight">Painel de Gerenciamento</h1>
              <p className="text-xs text-muted-foreground">Ponto de Coleta · Gestão & Suporte</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="size-3.5" /> Protegido
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="mgmt-key"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted-foreground"
            >
              Senha de Acesso Única
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="mgmt-key"
                type="password"
                autoComplete="current-password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Digite sua senha de acesso"
                className="w-full rounded-xl border border-input bg-background py-2.5 pl-9 pr-3 text-sm outline-none ring-brand/40 transition focus:border-primary focus:ring-2"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md transition hover:opacity-95 disabled:opacity-60"
          >
            <Lock className="size-4" />
            {loading ? "Validando acesso..." : "Acessar Gerenciamento"}
          </button>
        </form>

        <div className="mt-5 border-t border-border pt-4 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Voltar para o site público
          </Link>
        </div>
      </div>
    </div>
  );
}
