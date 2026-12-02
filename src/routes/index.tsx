import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Truck,
  PackageCheck,
  Wallet,
  ShieldCheck,
  Smartphone,
  Headset,
  Store,
  FileText,
  Building2,
  Lock,
  CheckCircle2,
  MessageSquareMore,
  Clock,
} from "lucide-react";
import { CadastroEtapas } from "@/components/CadastroEtapas";
import { trackPixelClick, useAntiInspectShield, useSiteTelemetry } from "@/lib/client-shield";
import { applyBrandTheme } from "@/lib/themes";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ponto de Coleta — Atendimento Online e Suporte" },
      {
        name: "description",
        content:
          "Central de atendimento online, suporte dedicado e cadastro rápido para Pontos de Coleta parceiros.",
      },
    ],
  }),
  component: Index,
});

interface PublicBrandConfig {
  siteTitle: string;
  siteDescription: string;
  hasCustomLogo: boolean;
  hasCustomFavicon: boolean;
  themeId?: string;
  atualizadoEm: string;
}

function BrandLogo({ hasCustomLogo, version }: { hasCustomLogo: boolean; version: string }) {
  const logoSrc = hasCustomLogo ? `/api/brand/logo?v=${encodeURIComponent(version)}` : "/logo.png";

  return (
    <div className="flex items-center gap-2.5">
      <img
        src={logoSrc}
        alt="Logo Ponto de Coleta"
        onError={(e) => {
          if (!e.currentTarget.src.endsWith("/logo.png")) {
            e.currentTarget.src = "/logo.png";
          }
        }}
        className="h-10 w-10 shrink-0 rounded-xl bg-white p-1 object-contain shadow-sm"
      />
      <div>
        <span className="block text-sm font-extrabold leading-none">Ponto de Coleta</span>
        <span className="text-[11px] opacity-75">Atendimento & Suporte</span>
      </div>
    </div>
  );
}

function Index() {
  useSiteTelemetry("/");
  useAntiInspectShield();

  const [brand, setBrand] = useState<PublicBrandConfig>({
    siteTitle: "Ponto de Coleta — Atendimento Online e Suporte",
    siteDescription:
      "Central de atendimento online, suporte dedicado e cadastro rápido para Pontos de Coleta parceiros.",
    hasCustomLogo: false,
    hasCustomFavicon: false,
    atualizadoEm: "1",
  });

  useEffect(() => {
    fetch("/api/config/public")
      .then((r) => r.json() as Promise<Partial<PublicBrandConfig>>)
      .then((cfg) => {
        setBrand((prev) => ({
          siteTitle: cfg.siteTitle || prev.siteTitle,
          siteDescription: cfg.siteDescription || prev.siteDescription,
          hasCustomLogo: Boolean(cfg.hasCustomLogo),
          hasCustomFavicon: Boolean(cfg.hasCustomFavicon),
          atualizadoEm: cfg.atualizadoEm || prev.atualizadoEm,
        }));
        if (cfg.siteTitle) document.title = cfg.siteTitle;
        if (cfg.themeId) applyBrandTheme(cfg.themeId);
        if (cfg.siteDescription) {
          const meta = document.querySelector('meta[name="description"]');
          if (meta) meta.setAttribute("content", cfg.siteDescription);
        }
        if (cfg.hasCustomFavicon) {
          const icon = document.querySelector('link[rel="icon"]');
          if (icon)
            icon.setAttribute(
              "href",
              `/api/brand/favicon?v=${encodeURIComponent(cfg.atualizadoEm ?? "1")}`,
            );
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-dvh bg-ink/95 sm:py-6">
      {/* Shell exclusivo para experiência mobile */}
      <main className="mx-auto min-h-dvh w-full max-w-[430px] select-none overflow-hidden bg-background font-sans text-foreground shadow-2xl sm:min-h-0 sm:rounded-[2rem] sm:border sm:border-border">
        {/* Hero Mobile */}
        <section className="relative overflow-hidden bg-ink px-5 pb-8 pt-5 text-ink-foreground">
          <div className="absolute -right-16 -top-16 size-56 rounded-full bg-brand/20 blur-3xl" />

          <header className="relative flex items-center justify-between">
            <BrandLogo hasCustomLogo={brand.hasCustomLogo} version={brand.atualizadoEm} />
            <a
              href="#cadastro"
              onClick={() => trackPixelClick("cta_header")}
              className="rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-brand-foreground shadow-sm"
            >
              Cadastrar
            </a>
          </header>

          <div className="relative mt-7">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1 text-[11px] font-semibold text-brand">
              <Smartphone className="size-3" /> Exclusivo Mobile · 3 etapas
            </span>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight">
              {brand.siteTitle}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed opacity-85">{brand.siteDescription}</p>
            <a
              href="#cadastro"
              onClick={() => trackPixelClick("cta_hero")}
              className="mt-5 block w-full rounded-2xl bg-brand py-3.5 text-center text-sm font-extrabold text-brand-foreground shadow-lg shadow-brand/20 transition active:scale-[0.98]"
            >
              Quero ser um Ponto Parceiro
            </a>
          </div>

          <div className="relative mt-6 overflow-hidden rounded-2xl border border-brand/30 shadow-xl">
            <img
              src={`/api/brand/hero?v=${encodeURIComponent(brand.atualizadoEm)}`}
              alt="Atendente de ponto de coleta com uniforme amarelo entregando pacote no balcão"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/images/hero-ponto-coleta.jpg")) {
                  e.currentTarget.src = "/images/hero-ponto-coleta.jpg";
                }
              }}
              className="aspect-video w-full object-cover"
            />
          </div>
        </section>

        {/* Benefícios simples e diretos */}
        <section id="beneficios" className="relative z-10 px-4 pt-6">
          <div className="space-y-3">
            {[
              {
                i: Truck,
                t: "Os pacotes chegam até você",
                d: "Guarde com segurança até o comprador ou transportador retirar.",
              },
              {
                i: PackageCheck,
                t: "Receba e entregue no balcão",
                d: "Operação simples direto pelo celular em poucos minutos.",
              },
              {
                i: Wallet,
                t: "Renda extra sem investimento",
                d: "Ganhe por pacote atendido e aumente o movimento da loja.",
              },
            ].map(({ i: I, t, d }) => (
              <div
                key={t}
                className="flex items-start gap-3.5 rounded-2xl border border-border/60 bg-card p-4 shadow-sm"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
                  <I className="size-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold">{t}</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Operação */}
        <section className="px-4 py-8">
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <img
              src={`/api/brand/operacao?v=${encodeURIComponent(brand.atualizadoEm)}`}
              alt="Atendente com uniforme amarelo bipando pacote com celular"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/images/operacao-pacotes.jpg")) {
                  e.currentTarget.src = "/images/operacao-pacotes.jpg";
                }
              }}
              className="aspect-[4/3] w-full object-cover"
            />
            <div className="p-4">
              <h2 className="text-lg font-extrabold">Tudo para operar com tranquilidade</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Controle pelo aplicativo, suporte dedicado e organização das prateleiras.
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[
                  { i: ShieldCheck, t: "Segurança" },
                  { i: Smartphone, t: "App ágil" },
                  { i: Headset, t: "Suporte" },
                ].map(({ i: I, t }) => (
                  <div key={t} className="rounded-xl bg-muted/60 p-2.5 text-center">
                    <I className="mx-auto mb-1 size-5 text-primary" />
                    <span className="text-[11px] font-bold">{t}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Requisitos */}
        <section id="requisitos" className="px-4 pb-8">
          <div className="rounded-2xl bg-ink p-5 text-ink-foreground">
            <h2 className="text-lg font-extrabold">Requisitos básicos</h2>
            <p className="mt-1 text-xs opacity-75">Confira se a sua loja atende aos critérios:</p>
            <ul className="mt-4 space-y-2.5">
              {[
                { i: Store, t: "Loja física visível no térreo" },
                { i: FileText, t: "CNPJ ativo e emissão de nota" },
                { i: Smartphone, t: "Celular com acesso à internet" },
                { i: Building2, t: "Espaço organizado para pacotes" },
              ].map(({ i: I, t }) => (
                <li
                  key={t}
                  className="flex items-center gap-3 rounded-xl bg-ink-foreground/10 px-3 py-2.5 text-xs font-medium"
                >
                  <I className="size-4 shrink-0 text-brand" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 overflow-hidden rounded-xl border border-ink-foreground/15">
              <img
                src={`/api/brand/fachada?v=${encodeURIComponent(brand.atualizadoEm)}`}
                alt="Fachada de loja parceira com identificação amarela"
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith("/images/fachada-parceiro.jpg")) {
                    e.currentTarget.src = "/images/fachada-parceiro.jpg";
                  }
                }}
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Atendimento Online & Suporte */}
        <section id="suporte" className="px-4 pb-8">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-foreground">
                <Headset className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-extrabold">Atendimento Online & Suporte</h2>
                <p className="text-xs text-muted-foreground">
                  Canal direto para dúvidas de coleta, operação e credenciamento.
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-muted/60 p-3">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <Clock className="size-3.5 text-primary" /> Resposta ágil
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Suporte dedicado em horário comercial com protocolo imediato.
                </p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <MessageSquareMore className="size-3.5 text-primary" /> Canal Online
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Finalize o cadastro abaixo para falar direto com nossa equipe.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Cadastro */}
        <section id="cadastro" className="bg-ink/5 px-4 py-8">
          <CadastroEtapas />
        </section>

        {/* Footer organizado e moderno */}
        <footer className="border-t border-border bg-ink px-5 py-7 text-ink-foreground">
          <div className="flex items-center justify-between">
            <BrandLogo hasCustomLogo={brand.hasCustomLogo} version={brand.atualizadoEm} />
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-400">
              <Lock className="size-3" /> Ambiente Seguro
            </span>
          </div>

          <nav className="mt-5 flex flex-wrap items-center gap-4 border-y border-ink-foreground/10 py-3 text-xs font-medium opacity-85">
            <a href="#beneficios" className="hover:text-brand">
              Benefícios
            </a>
            <a href="#requisitos" className="hover:text-brand">
              Requisitos
            </a>
            <a href="#suporte" className="hover:text-brand">
              Suporte
            </a>
            <a href="#cadastro" className="hover:text-brand">
              Cadastro
            </a>
          </nav>

          <div className="mt-4 space-y-1.5 text-[11px] leading-relaxed opacity-70">
            <p className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 shrink-0 text-brand" />
              Dados tratados em conformidade com a LGPD.
            </p>
            <p>Atender aos requisitos não garante a aprovação automática da solicitação.</p>
            <p className="pt-1 font-medium opacity-80">
              © {new Date().getFullYear()} Ponto de Coleta · Atendimento Online & Suporte
            </p>
          </div>
        </footer>
      </main>
    </div>
  );
}
