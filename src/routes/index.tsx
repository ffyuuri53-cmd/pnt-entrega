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
  ChevronDown,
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

const FAQ_ITEMS = [
  {
    q: "Como funciona um Ponto de Coleta na minha loja?",
    a: "Você recebe pacotes de compradores e transportadoras parceiras no balcão da sua loja, armazena em espaço organizado e registra entregas e retiradas rapidamente pelo celular.",
  },
  {
    q: "Preciso pagar alguma taxa ou investir em equipamentos?",
    a: "Não há taxa de adesão. Você precisa apenas de uma loja física no térreo, CNPJ ativo, espaço para guardar os pacotes e um celular com internet.",
  },
  {
    q: "Como funciona o atendimento online e suporte ao parceiro?",
    a: "Após concluir o pré-cadastro em 3 etapas, nossa equipe entra em contato diretamente pelo WhatsApp ou telefone com protocolo imediato e suporte dedicado.",
  },
  {
    q: "Em quanto tempo meu ponto começa a operar após o cadastro?",
    a: "Nossa equipe analisa os dados da loja e entra em contato em horário comercial para concluir o credenciamento e liberar o acesso ao sistema.",
  },
] as const;

function BrandLogo({
  hasCustomLogo,
  version,
  darkText = false,
}: {
  hasCustomLogo: boolean;
  version: string;
  darkText?: boolean;
}) {
  const logoSrc = hasCustomLogo ? `/api/brand/logo?v=${encodeURIComponent(version)}` : "/logo.png";

  return (
    <div className="flex items-center gap-3">
      <img
        src={logoSrc}
        alt="Logo Ponto de Coleta"
        onError={(e) => {
          if (!e.currentTarget.src.endsWith("/logo.png")) {
            e.currentTarget.src = "/logo.png";
          }
        }}
        className="h-10 w-auto max-w-[160px] shrink-0 object-contain"
      />
      <span
        aria-hidden="true"
        className={`hidden h-7 w-px sm:block ${darkText ? "bg-black/15" : "bg-white/15"}`}
      />
      <div className={darkText ? "text-brand-foreground" : ""}>
        <span className="block text-[15px] font-extrabold leading-tight tracking-[-0.015em] sm:text-base">
          Ponto de Coleta
        </span>
        <span
          className={`mt-0.5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] ${
            darkText ? "text-brand-foreground/75" : "text-ink-foreground/75"
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${darkText ? "bg-emerald-700" : "bg-emerald-400"}`}
          />
          Atendimento & Suporte
        </span>
      </div>
    </div>
  );
}

function Index() {
  useSiteTelemetry("/");
  useAntiInspectShield();

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [brand, setBrand] = useState<PublicBrandConfig>({
    siteTitle: "Ponto de Coleta — Atendimento Online e Suporte",
    siteDescription:
      "Central de atendimento online, suporte dedicado e cadastro rápido para Pontos de Coleta parceiros.",
    hasCustomLogo: false,
    hasCustomFavicon: false,
    atualizadoEm: "1",
  });

  useEffect(() => {
    const syncPublicConfig = () => {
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
    };

    syncPublicConfig();
    window.addEventListener("focus", syncPublicConfig);
    const timer = setInterval(syncPublicConfig, 30_000);
    return () => {
      window.removeEventListener("focus", syncPublicConfig);
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="min-h-dvh bg-background font-sans text-foreground antialiased">
      {/* Barra superior signature amarela */}
      <header className="sticky top-0 z-30 border-b border-black/10 bg-brand text-brand-foreground shadow-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <BrandLogo hasCustomLogo={brand.hasCustomLogo} version={brand.atualizadoEm} darkText />
          <nav className="hidden items-center gap-5 text-xs font-semibold sm:flex">
            <a href="#como-funciona" className="opacity-85 transition hover:opacity-100">
              Como funciona
            </a>
            <a href="#beneficios" className="opacity-85 transition hover:opacity-100">
              Benefícios
            </a>
            <a href="#duvidas" className="opacity-85 transition hover:opacity-100">
              Dúvidas
            </a>
            <a href="#suporte" className="opacity-85 transition hover:opacity-100">
              Suporte
            </a>
          </nav>
          <a
            href="#cadastro"
            onClick={() => trackPixelClick("cta_header")}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:opacity-95"
          >
            Cadastrar
          </a>
        </div>
      </header>

      <main>
        {/* Hero fotográfico estilo editorial com scrim */}
        <section className="relative overflow-hidden bg-ink text-white">
          <img
            src={`/api/brand/hero?v=${encodeURIComponent(brand.atualizadoEm)}`}
            alt="Atendente de ponto de coleta recebendo e entregando pacotes"
            onError={(e) => {
              if (!e.currentTarget.src.endsWith("/images/hero-ponto-coleta.jpg")) {
                e.currentTarget.src = "/images/hero-ponto-coleta.jpg";
              }
            }}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25" />

          <div className="relative mx-auto max-w-5xl px-5 py-14 sm:py-20">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/35 bg-brand/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brand backdrop-blur-xs">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />
                Pontos de Coleta · Atendimento Online
              </span>
              <h1 className="mt-4 text-3xl font-extrabold leading-[1.12] tracking-[-0.02em] text-white drop-shadow-xs sm:text-[40px]">
                {brand.siteTitle}
              </h1>
              <p className="mt-3.5 max-w-lg text-[15px] leading-relaxed text-white/90 sm:text-base">
                {brand.siteDescription}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#cadastro"
                  onClick={() => trackPixelClick("cta_hero")}
                  className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-lg transition hover:opacity-95 active:scale-[0.98]"
                >
                  Quero ser um Ponto Parceiro
                </a>
                <a
                  href="#suporte"
                  className="inline-flex items-center justify-center rounded-lg border border-white/25 bg-white/10 px-4 py-3 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                >
                  Falar com suporte
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Seção editorial com ilustração (referência imagem 1 e 2) */}
        <section id="como-funciona" className="bg-background py-14 sm:py-16">
          <div className="mx-auto grid max-w-5xl items-center gap-8 px-5 md:grid-cols-2">
            <div className="flex justify-center">
              <img
                src="/images/agencia-ilustracao.png"
                alt="Ilustração de loja parceira com atendente e pacotes"
                className="w-full max-w-[360px] object-contain"
              />
            </div>
            <div>
              <div className="h-1 w-8 rounded-full bg-brand" />
              <h2 className="mt-4 text-2xl font-extrabold leading-snug tracking-tight sm:text-3xl">
                Agora as lojas do seu bairro são Pontos de Coleta
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Podem ser assistências técnicas, lojas de roupa, papelarias ou mercados que, além de
                funcionarem como lojas,{" "}
                <strong className="font-semibold text-foreground">
                  entregam e recebem pacotes
                </strong>{" "}
                com atendimento online e suporte dedicado em cada etapa.
              </p>
              <div className="mt-5 flex flex-wrap gap-3 text-xs font-semibold text-foreground/85">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5">
                  <Smartphone className="size-3.5 text-primary" /> Operação pelo celular
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5">
                  <Headset className="size-3.5 text-primary" /> Suporte online direto
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Benefícios & Operação */}
        <section id="beneficios" className="bg-muted/35 py-14">
          <div className="mx-auto max-w-5xl px-5">
            <div className="text-center">
              <div className="mx-auto h-1 w-8 rounded-full bg-brand" />
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight">
                Vantagens para o seu negócio
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Estrutura simples, renda extra por pacote e mais movimento na loja.
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-3">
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
                  className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs transition hover:shadow-md"
                >
                  <span className="grid size-11 place-items-center rounded-xl bg-brand text-brand-foreground">
                    <I className="size-5" />
                  </span>
                  <h3 className="mt-4 text-base font-bold">{t}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{d}</p>
                </div>
              ))}
            </div>

            {/* Operação + Requisitos em 2 colunas */}
            <div id="requisitos" className="mt-8 grid gap-6 md:grid-cols-2">
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                <img
                  src={`/api/brand/operacao?v=${encodeURIComponent(brand.atualizadoEm)}`}
                  alt="Atendente bipando pacote com celular"
                  onError={(e) => {
                    if (!e.currentTarget.src.endsWith("/images/operacao-pacotes.jpg")) {
                      e.currentTarget.src = "/images/operacao-pacotes.jpg";
                    }
                  }}
                  className="aspect-[16/10] w-full object-cover"
                />
                <div className="p-5">
                  <h3 className="text-lg font-extrabold">Tudo para operar com tranquilidade</h3>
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
                        <I className="mx-auto mb-1 size-4 text-primary" />
                        <span className="text-[11px] font-bold">{t}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                <div className="p-5">
                  <h3 className="text-lg font-extrabold">Requisitos básicos</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Confira se a sua loja atende aos critérios para credenciamento:
                  </p>
                  <ul className="mt-4 space-y-2.5">
                    {[
                      { i: Store, t: "Loja física visível no térreo" },
                      { i: FileText, t: "CNPJ ativo e emissão de nota" },
                      { i: Smartphone, t: "Celular com acesso à internet" },
                      { i: Building2, t: "Espaço organizado para pacotes" },
                    ].map(({ i: I, t }) => (
                      <li
                        key={t}
                        className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5 text-xs font-medium"
                      >
                        <I className="size-4 shrink-0 text-primary" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <img
                  src={`/api/brand/fachada?v=${encodeURIComponent(brand.atualizadoEm)}`}
                  alt="Fachada de loja parceira"
                  onError={(e) => {
                    if (!e.currentTarget.src.endsWith("/images/fachada-parceiro.jpg")) {
                      e.currentTarget.src = "/images/fachada-parceiro.jpg";
                    }
                  }}
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Faixa amarela curva de conversão (referência imagem 4) */}
        <section className="relative bg-brand pt-12 pb-20 text-center text-brand-foreground">
          <div className="mx-auto max-w-2xl px-5">
            <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
              Cadastre sua loja e comece a receber pacotes
            </h2>
            <p className="mt-2 text-sm opacity-85">
              É prático, rápido e conta com atendimento online em cada etapa.
            </p>
            <a
              href="#cadastro"
              onClick={() => trackPixelClick("cta_hero")}
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-md transition hover:opacity-95"
            >
              Ir para o cadastro
            </a>
          </div>
          <svg
            viewBox="0 0 1440 70"
            preserveAspectRatio="none"
            className="pointer-events-none absolute bottom-0 left-0 h-10 w-full text-background"
          >
            <path fill="currentColor" d="M0,70 C480,0 960,0 1440,70 L1440,70 L0,70 Z" />
          </svg>
        </section>

        {/* FAQ Accordion (referência imagem 4) */}
        <section id="duvidas" className="bg-background py-12">
          <div className="mx-auto max-w-3xl px-5">
            <div className="text-center">
              <div className="mx-auto h-1 w-8 rounded-full bg-brand" />
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight">
                Dúvidas? Vamos te contar um pouco mais
              </h2>
            </div>

            <div className="mt-8 divide-y divide-border border-y border-border">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold transition hover:text-primary"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`size-4 shrink-0 text-primary transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Atendimento Online, Suporte & Cadastro 3 etapas */}
        <section id="cadastro" className="bg-muted/35 py-14">
          <div className="mx-auto grid max-w-5xl items-start gap-8 px-5 lg:grid-cols-12">
            <div id="suporte" className="space-y-4 lg:col-span-5">
              <div className="h-1 w-8 rounded-full bg-brand" />
              <h2 className="text-2xl font-extrabold tracking-tight">
                Atendimento Online & Suporte
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Preencha o formulário ao lado em 3 passos simples. Nosso sistema gera seu protocolo
                na hora e direciona para o atendimento online.
              </p>

              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
                    <Clock className="size-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold">Resposta ágil com protocolo</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Atendimento dedicado em horário comercial com acompanhamento completo.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
                    <MessageSquareMore className="size-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold">Canal direto com a equipe</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Dúvidas de coleta, operação e credenciamento resolvidas online.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <CadastroEtapas />
            </div>
          </div>
        </section>
      </main>

      {/* Footer limpo e organizado */}
      <footer className="border-t border-border bg-ink px-5 py-8 text-ink-foreground">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrandLogo hasCustomLogo={brand.hasCustomLogo} version={brand.atualizadoEm} />
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
              <Lock className="size-3" /> Ambiente Seguro
            </span>
          </div>

          <nav className="mt-5 flex flex-wrap items-center gap-5 border-y border-ink-foreground/10 py-3 text-xs font-medium opacity-85">
            <a href="#como-funciona" className="hover:text-brand">
              Como funciona
            </a>
            <a href="#beneficios" className="hover:text-brand">
              Benefícios
            </a>
            <a href="#requisitos" className="hover:text-brand">
              Requisitos
            </a>
            <a href="#duvidas" className="hover:text-brand">
              Dúvidas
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
        </div>
      </footer>
    </div>
  );
}
