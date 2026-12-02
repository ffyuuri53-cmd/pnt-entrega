import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { applyBrandTheme, BRAND_THEMES, type BrandThemeId } from "@/lib/themes";
import {
  ConfirmModal,
  CustomSelect,
  ModernCheckCard,
  ThemeToggle,
  ToastStack,
  type ToastItem,
} from "./AdminUi";
import {
  Activity,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageCircle,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from "lucide-react";

type CadastroStatus = "pendente" | "em_analise" | "aprovado" | "rejeitado";
type TabKey = "overview" | "cadastros" | "marca" | "seguranca";
type AssetKind = "logo" | "favicon" | "hero" | "operacao" | "fachada";

const ASSET_META: Record<AssetKind, { label: string; fallback: string }> = {
  logo: { label: "Logo Principal (PNG/SVG)", fallback: "/logo.png" },
  favicon: { label: "Favicon Redondo (PNG/ICO)", fallback: "/favicon.png" },
  hero: { label: "Imagem Hero (Capa do Site)", fallback: "/images/hero-ponto-coleta.jpg" },
  operacao: { label: "Imagem Operação (Seção Meio)", fallback: "/images/operacao-pacotes.jpg" },
  fachada: { label: "Imagem Fachada (Requisitos)", fallback: "/images/fachada-parceiro.jpg" },
};

interface OverviewResponse {
  summary: {
    data: string;
    entradas: number;
    saidas: number;
    ativosAgora: number;
    tempoMedioSegundos: number;
    cadastrosHoje: number;
    taxaConversao: number;
    cliquesHoje?: number;
    totalCliques?: number;
    taxaCliqueConversao?: number;
    cliquesPorEvento?: Record<string, number>;
    porStatus: Record<CadastroStatus, number>;
    totalGeralCadastros: number;
    topUFs: Array<{ uf: string; total: number }>;
    porInteresse: Record<string, number>;
  };
  security: {
    totalEventos: number;
    totalBloqueados: number;
    ultimas24h: number;
    recentes: Array<{
      id: string;
      tipo: string;
      severidade: string;
      ipHash: string;
      rota: string;
      detalhe: string;
      bloqueado: boolean;
      em: string;
    }>;
  };
  visitas: Array<{
    id: string;
    rota: string;
    device: string;
    referrer: string;
    duracaoSegundos: number;
    converteu: boolean;
    entradaEm: string;
    saidaEm: string | null;
  }>;
  drafts?: Array<{
    sessionId: string;
    etapa: number;
    lead_nome: string;
    lead_telefone: string;
    lead_email: string;
    loja_nome: string;
    loja_cidade: string;
    loja_uf: string;
    lead_interesse: string;
    atualizadoEm: string;
  }>;
  config: {
    siteTitle: string;
    siteDescription: string;
    etapa3Modo: "whatsapp" | "agente_contato";
    whatsappNumero: string;
    logoFile: string;
    faviconFile: string;
    themeId?: BrandThemeId;
    whatsappMensagemTemplate?: string;
    mensagemAtendimento?: string;
    atualizadoEm: string;
  };
  storage?: {
    mode: "postgres" | "redis" | "supabase" | "ephemeral_tmp" | "local_file";
    persistent: boolean;
  };
}

interface CadastroItem {
  id: string;
  protocolo: string;
  status: CadastroStatus;
  criadoEm: string;
  atualizadoEm: string;
  origemIpHash: string;
  atendente_nome: string;
  atendente_matricula: string;
  atendente_telefone: string;
  loja_nome: string;
  loja_cnpj: string;
  loja_cep: string;
  loja_cidade: string;
  loja_uf: string;
  loja_perfil: "loja" | "logistica";
  lead_nome: string;
  lead_cpf: string;
  lead_email: string;
  lead_telefone: string;
  lead_interesse: "balcao" | "sacas" | "domicilio";
  lead_observacoes: string | null;
  consentimento: boolean;
  destinoEtapa3?: "whatsapp" | "agente_contato";
  historico: Array<{
    id: string;
    acao: string;
    deStatus: CadastroStatus | null;
    paraStatus: CadastroStatus;
    autor: string;
    nota?: string;
    em: string;
  }>;
}

interface AccessKeyItem {
  id: string;
  label: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
  ativa: boolean;
}

interface BotDiagnostics {
  tokenConfigured: boolean;
  chatIdConfigured: boolean;
  webhookSecretConfigured: boolean;
  pollingEnabled: boolean;
  botUsername: string | null;
  webhookUrl: string;
  pendingUpdateCount: number;
  lastErrorMessage: string | null;
}

const STATUS_BADGE: Record<CadastroStatus, { label: string; cls: string }> = {
  pendente: { label: "Pendente", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  em_analise: { label: "Em Análise", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  aprovado: { label: "Aprovado", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  rejeitado: { label: "Rejeitado", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

export function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<TabKey>("cadastros");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [cadastros, setCadastros] = useState<CadastroItem[]>([]);
  const [totalCadastros, setTotalCadastros] = useState(0);
  const [keys, setKeys] = useState<AccessKeyItem[]>([]);
  const [botDiag, setBotDiag] = useState<BotDiagnostics | null>(null);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [generatedPlainKey, setGeneratedPlainKey] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<CadastroStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDraft, setSelectedDraft] = useState<
    NonNullable<OverviewResponse["drafts"]>[number] | null
  >(null);
  const [nota, setNota] = useState("");
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isDark, setIsDark] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const [siteTitle, setSiteTitle] = useState("");
  const [siteDescription, setSiteDescription] = useState("");
  const [etapa3Modo, setEtapa3Modo] = useState<"whatsapp" | "agente_contato">("agente_contato");
  const [whatsappNumero, setWhatsappNumero] = useState("");
  const [whatsappMensagemTemplate, setWhatsappMensagemTemplate] = useState("");
  const [mensagemAtendimento, setMensagemAtendimento] = useState("");
  const [themeId, setThemeId] = useState<BrandThemeId>("ml-express");
  const [brandVersion, setBrandVersion] = useState("1");
  const [localPreviews, setLocalPreviews] = useState<Partial<Record<AssetKind, string>>>({});
  const brandInitialized = useRef(false);

  const assetSrc = (kind: AssetKind) =>
    localPreviews[kind] ?? `/api/brand/${kind}?v=${encodeURIComponent(brandVersion)}`;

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

  const showToast = (message: string, tone: ToastItem["tone"] = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    showToast(`${label} copiado.`);
  };

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/gerenciamento/overview");
    if (res.status === 401) {
      onLogout();
      return;
    }
    const data = (await res.json()) as OverviewResponse & { ok?: boolean };
    if (data.ok) {
      setOverview(data);
      if (!brandInitialized.current) {
        brandInitialized.current = true;
        setSiteTitle(data.config.siteTitle);
        setSiteDescription(data.config.siteDescription);
        setEtapa3Modo(data.config.etapa3Modo);
        setWhatsappNumero(data.config.whatsappNumero);
        setWhatsappMensagemTemplate(data.config.whatsappMensagemTemplate ?? "");
        setMensagemAtendimento(data.config.mensagemAtendimento ?? "");
        if (data.config.themeId) {
          setThemeId(data.config.themeId);
          applyBrandTheme(data.config.themeId);
        }
      }
      setBrandVersion(data.config.atualizadoEm);
    }
  }, [onLogout]);

  const loadCadastros = useCallback(async () => {
    const params = new URLSearchParams({
      status: statusFilter,
      limit: "25",
      ...(search.trim() ? { search: search.trim() } : {}),
    });
    const res = await fetch(`/api/gerenciamento/cadastros?${params.toString()}`);
    if (res.status === 401) {
      onLogout();
      return;
    }
    const data = (await res.json()) as {
      ok?: boolean;
      items?: CadastroItem[];
      total?: number;
    };
    if (data.ok) {
      setCadastros(data.items ?? []);
      setTotalCadastros(data.total ?? 0);
    }
  }, [onLogout, search, statusFilter]);

  const loadKeys = useCallback(async () => {
    const res = await fetch("/api/gerenciamento/keys");
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; keys?: AccessKeyItem[] };
      if (data.ok) setKeys(data.keys ?? []);
    }
  }, []);

  const loadBotDiag = useCallback(async () => {
    const res = await fetch("/api/gerenciamento/telegram/status");
    if (res.ok) {
      const data = (await res.json()) as BotDiagnostics & { ok?: boolean };
      if (data.ok) setBotDiag(data);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadCadastros(), loadKeys(), loadBotDiag()]);
    } finally {
      setLoading(false);
    }
  }, [loadBotDiag, loadCadastros, loadKeys, loadOverview]);

  async function handleActivateWebhook() {
    const res = await fetch("/api/gerenciamento/telegram/webhook", { method: "POST" });
    const data = (await res.json()) as { ok?: boolean; webhookUrl?: string; error?: string };
    if (res.ok && data.ok) {
      showToast(`Webhook ativado em ${data.webhookUrl}`);
      await loadBotDiag();
    } else {
      showToast(data.error ?? "Não foi possível ativar o webhook.", "error");
    }
  }

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => {
      void Promise.all([loadOverview(), loadCadastros()]);
    }, 8_000);
    return () => clearInterval(timer);
  }, [loadCadastros, loadOverview, refreshAll]);

  async function handleStatusChange(id: string, nextStatus: CadastroStatus) {
    const res = await fetch(`/api/gerenciamento/cadastros/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: nextStatus, nota: nota.trim() || undefined }),
    });
    if (res.ok) {
      setNota("");
      showToast(`Status atualizado para ${STATUS_BADGE[nextStatus].label}.`);
      await refreshAll();
    }
  }

  async function saveBrandPatch(
    patch: Partial<{
      siteTitle: string;
      siteDescription: string;
      etapa3Modo: "whatsapp" | "agente_contato";
      whatsappNumero: string;
      whatsappMensagemTemplate: string;
      mensagemAtendimento: string;
      themeId: BrandThemeId;
    }>,
    toastMsg = "Configuração salva e sincronizada.",
  ) {
    const res = await fetch("/api/gerenciamento/brand", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      config?: OverviewResponse["config"];
      error?: string;
    };
    if (res.ok && data.ok) {
      if (data.config) {
        const cfg = data.config;
        setSiteTitle(cfg.siteTitle);
        setSiteDescription(cfg.siteDescription);
        setEtapa3Modo(cfg.etapa3Modo);
        setWhatsappNumero(cfg.whatsappNumero);
        setWhatsappMensagemTemplate(cfg.whatsappMensagemTemplate ?? "");
        setMensagemAtendimento(cfg.mensagemAtendimento ?? "");
        if (cfg.themeId) {
          setThemeId(cfg.themeId);
          applyBrandTheme(cfg.themeId);
        }
        setBrandVersion(cfg.atualizadoEm);
        setOverview((prev) => (prev ? { ...prev, config: cfg } : prev));
      }
      showToast(toastMsg);
    } else {
      showToast(data.error ?? "Erro ao salvar configuração.", "error");
    }
  }

  async function handleSaveBrand(e: React.FormEvent) {
    e.preventDefault();
    await saveBrandPatch(
      {
        siteTitle,
        siteDescription,
        etapa3Modo,
        whatsappNumero,
        whatsappMensagemTemplate,
        mensagemAtendimento,
        themeId,
      },
      "Configurações de marca e atendimento sincronizadas.",
    );
  }

  async function handleAiSuggest() {
    const res = await fetch("/api/gerenciamento/brand/ai", { method: "POST" });
    const data = (await res.json()) as { ok?: boolean; title?: string; description?: string };
    if (res.ok && data.ok && data.title && data.description) {
      setSiteTitle(data.title);
      setSiteDescription(data.description);
      showToast("Sugestão inteligente aplicada. Clique em Salvar para publicar.");
    }
  }

  const uploadDataUrl = useCallback(
    async (kind: AssetKind, dataUrl: string) => {
      try {
        const res = await fetch("/api/gerenciamento/brand/upload", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind, dataUrl }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (res.ok && data.ok) {
          setLocalPreviews((prev) => ({ ...prev, [kind]: dataUrl }));
          showToast("Imagem atualizada e sincronizada no site.");
          setBrandVersion(String(Date.now()));
          await loadOverview();
        } else {
          showToast(
            data.error ?? "Falha ao enviar imagem (use PNG, JPG, WEBP ou SVG até 4 MB).",
            "error",
          );
        }
      } catch {
        showToast("Erro de rede ou imagem muito grande ao enviar.", "error");
      }
    },
    [loadOverview],
  );

  function handleFileInput(kind: AssetKind, file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") void uploadDataUrl(kind, reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handlePasteAsset(kind: AssetKind, e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleFileInput(kind, file);
          return;
        }
      }
    }
    const text = e.clipboardData?.getData("text/plain")?.trim() ?? "";
    if (text.startsWith("data:image/")) {
      e.preventDefault();
      void uploadDataUrl(kind, text);
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/gerenciamento/keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: newKeyLabel.trim() || "Operador" }),
    });
    const data = (await res.json()) as { ok?: boolean; plainKey?: string };
    if (res.ok && data.ok && data.plainKey) {
      setGeneratedPlainKey(data.plainKey);
      setNewKeyLabel("");
      showToast("Nova senha única criada. Copie agora!");
      await loadKeys();
    }
  }

  async function handleRevokeKey(id: string) {
    setConfirmState({
      open: true,
      title: "Revogar senha única?",
      description:
        "Esta senha deixará de funcionar imediatamente para novos logins no Painel de Gerenciamento.",
      confirmLabel: "Revogar senha",
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        void (async () => {
          const res = await fetch(`/api/gerenciamento/keys/${encodeURIComponent(id)}`, {
            method: "DELETE",
          });
          if (res.ok) {
            showToast("Senha revogada com sucesso.", "info");
            await loadKeys();
          } else {
            showToast("Não foi possível revogar a senha.", "error");
          }
        })();
      },
    });
  }

  async function handleTestBot(action: "ping" | "menu" | "pixel_test") {
    const res = await fetch("/api/gerenciamento/telegram/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      detail?: string;
      error?: string;
    };
    if (res.ok && data.ok) {
      showToast(data.detail ?? "Teste enviado para o Telegram!");
    } else {
      showToast(data.error ?? "Não foi possível testar o bot.", "error");
    }
  }

  async function handleLogoutClick() {
    await fetch("/api/gerenciamento/logout", { method: "POST" });
    onLogout();
  }

  const selected = cadastros.find((c) => c.id === selectedId) ?? cadastros[0] ?? null;

  const CARD_3D =
    "rounded-2xl border border-border/80 bg-card shadow-[0_10px_30px_-12px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)]";

  return (
    <div className="min-h-dvh bg-background text-foreground transition-colors">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-ink text-ink-foreground shadow-lg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src={`/api/brand/logo?v=${encodeURIComponent(brandVersion)}`}
              alt="Logo"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/logo.png")) {
                  e.currentTarget.src = "/logo.png";
                }
              }}
              className="h-9 w-auto max-w-[140px] shrink-0 object-contain"
            />
            <div>
              <h1 className="text-sm font-extrabold leading-tight">
                Painel de Gerenciamento · Ponto de Coleta
              </h1>
              <p className="text-[11px] opacity-75">
                Leads, Contatos, Marca & Segurança Sincronizada
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Sincronizar
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
            >
              <ExternalLink className="size-3.5" /> Site Público
            </Link>
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground shadow-md"
            >
              <LogOut className="size-3.5" /> Sair
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {(
            [
              { id: "cadastros", label: `Leads & Contatos (${totalCadastros})`, icon: Users },
              { id: "overview", label: "Visão Geral", icon: LayoutDashboard },
              { id: "marca", label: "Marca, Logo & SEO", icon: Palette },
              { id: "seguranca", label: "Senhas Únicas & Blindagem", icon: ShieldAlert },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                tab === id
                  ? "bg-brand text-brand-foreground"
                  : "text-ink-foreground/75 hover:bg-ink-foreground/10 hover:text-ink-foreground"
              }`}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {overview?.storage?.mode === "ephemeral_tmp" && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="space-y-1">
              <div className="font-extrabold">
                Modo Temporário na Vercel (sem banco compartilhado conectado)
              </div>
              <p className="leading-relaxed opacity-90">
                As funções serverless da Vercel não compartilham arquivos locais entre si. Para
                salvar leads, métricas e imagens de forma permanente e sincronizada, conecte{" "}
                <strong>Upstash Redis / Vercel KV</strong> (<code>KV_REST_API_URL</code> +{" "}
                <code>KV_REST_API_TOKEN</code>) ou <strong>Neon / Postgres</strong> (
                <code>DATABASE_URL</code>) nas Environment Variables da Vercel.
              </p>
            </div>
          </div>
        )}
        {tab === "overview" && overview && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Leads Hoje",
                  value: overview.summary.cadastrosHoje,
                  sub: `Total geral: ${overview.summary.totalGeralCadastros}`,
                  icon: FileCheck2,
                  iconCls: "bg-brand/20 text-brand-foreground dark:text-brand",
                },
                {
                  label: "Acessos Hoje",
                  value: overview.summary.entradas,
                  sub: `Ativos agora: ${overview.summary.ativosAgora}`,
                  icon: Activity,
                  iconCls: "bg-sky-500/15 text-sky-500",
                },
                {
                  label: "Cliques / Conversão",
                  value: `${overview.summary.cliquesHoje ?? 0} (${overview.summary.taxaCliqueConversao ?? overview.summary.taxaConversao}%)`,
                  sub: `Total cliques: ${overview.summary.totalCliques ?? 0} · Tempo médio: ${overview.summary.tempoMedioSegundos}s`,
                  icon: Users,
                  iconCls: "bg-emerald-500/15 text-emerald-500",
                },
                {
                  label: "Bloqueios de Segurança",
                  value: overview.security.totalBloqueados,
                  sub: `Últimas 24h: ${overview.security.ultimas24h}`,
                  icon: ShieldAlert,
                  iconCls: "bg-rose-500/15 text-rose-500",
                },
              ].map(({ label, value, sub, icon: Icon, iconCls }) => (
                <div key={label} className={`${CARD_3D} p-5 transition hover:-translate-y-0.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-muted-foreground">{label}</span>
                    <span className={`grid size-8 place-items-center rounded-xl ${iconCls}`}>
                      <Icon className="size-4" />
                    </span>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold tracking-tight">{value}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>
                </div>
              ))}
            </div>

            <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">Pixel de Cliques & Funil de Conversão</h2>
                <span className="rounded-full bg-brand/20 px-2.5 py-0.5 text-[11px] font-extrabold">
                  Conv. por clique:{" "}
                  {overview.summary.taxaCliqueConversao ?? overview.summary.taxaConversao}%
                </span>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-5">
                {[
                  { k: "cta_hero", label: "CTA Hero" },
                  { k: "cta_header", label: "CTA Topo" },
                  { k: "etapa_1_avancar", label: "Etapa 1 → 2" },
                  { k: "etapa_2_avancar", label: "Etapa 2 → 3" },
                  { k: "cadastro_enviado", label: "Concluído" },
                ].map(({ k, label }) => {
                  const val = overview.summary.cliquesPorEvento?.[k] ?? 0;
                  const max = Math.max(
                    1,
                    ...Object.values(overview.summary.cliquesPorEvento ?? { a: 1 }),
                  );
                  const pct = Math.round((val / max) * 100);
                  return (
                    <div key={k} className="rounded-xl bg-muted/40 p-3">
                      <div className="text-[11px] font-bold text-muted-foreground">{label}</div>
                      <div className="mt-1 text-lg font-extrabold">{val}</div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
                <h2 className="text-sm font-extrabold">Top Estados (UFs)</h2>
                <div className="mt-3 space-y-2">
                  {overview.summary.topUFs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem cadastros por UF ainda.</p>
                  ) : (
                    overview.summary.topUFs.map((item) => (
                      <div
                        key={item.uf}
                        className="flex items-center justify-between rounded-xl bg-muted/40 px-3 py-2 text-xs"
                      >
                        <span className="font-bold">{item.uf}</span>
                        <span className="rounded-full bg-brand/20 px-2.5 py-0.5 font-extrabold">
                          {item.total}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
                <h2 className="text-sm font-extrabold">Interesse por Modalidade</h2>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  {[
                    { k: "balcao", label: "Balcão" },
                    { k: "sacas", label: "Sacas" },
                    { k: "domicilio", label: "Domicílio" },
                  ].map(({ k, label }) => (
                    <div key={k} className="rounded-xl bg-muted/50 p-3 text-center">
                      <div className="text-[11px] font-bold text-muted-foreground">{label}</div>
                      <div className="mt-1 text-xl font-extrabold">
                        {overview.summary.porInteresse?.[k] ?? 0}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
                <h2 className="text-sm font-extrabold">Funil de Atendimento</h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(Object.keys(STATUS_BADGE) as CadastroStatus[]).map((st) => (
                    <div key={st} className="rounded-xl bg-muted/50 p-3">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[st].cls}`}
                      >
                        {STATUS_BADGE[st].label}
                      </span>
                      <div className="mt-1.5 text-xl font-extrabold">
                        {overview.summary.porStatus[st]}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold">Pontos de Entrada & Saída de Leads</h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-sky-600 dark:text-sky-300">
                      {overview.summary.ativosAgora} ativos
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                      {overview.visitas.filter((v) => Boolean(v.saidaEm)).length} saídas
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-600 dark:text-emerald-300">
                      {overview.visitas.filter((v) => v.converteu).length} conversões
                    </span>
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  {overview.visitas.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma entrada registrada ainda.
                    </p>
                  ) : (
                    overview.visitas.slice(0, 8).map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs"
                      >
                        <div>
                          <div>
                            <span className="font-bold">{v.rota}</span>{" "}
                            <span className="text-muted-foreground">
                              · {v.device} · Origem: {v.referrer}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Entrada: {new Date(v.entradaEm).toLocaleTimeString("pt-BR")} ·{" "}
                            {v.saidaEm
                              ? `Saída: ${new Date(v.saidaEm).toLocaleTimeString("pt-BR")}`
                              : "Ativo agora"}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">{v.duracaoSegundos}s</span>
                          {v.converteu ? (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                              Converteu
                            </span>
                          ) : v.saidaEm ? (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                              Saiu
                            </span>
                          ) : (
                            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                              Ativo
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">Cadastros em Andamento (Tempo Real)</h2>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-500">
                  {overview.drafts?.length ?? 0} preenchendo
                </span>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {!overview.drafts || overview.drafts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum lead preenchendo etapas no momento.
                  </p>
                ) : (
                  overview.drafts.map((d) => (
                    <button
                      key={d.sessionId}
                      type="button"
                      onClick={() => setSelectedDraft(d)}
                      className="rounded-xl border border-border/70 bg-muted/35 p-3 text-left text-xs transition hover:border-primary hover:bg-primary/5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold">{d.lead_nome || "Lead em digitação"}</span>
                        <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[10px] font-bold">
                          Etapa {d.etapa + 1}/3
                        </span>
                      </div>
                      {d.loja_nome && (
                        <div className="mt-1 font-medium text-foreground/85">{d.loja_nome}</div>
                      )}
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {[d.lead_telefone, d.loja_cidade ? `${d.loja_cidade}/${d.loja_uf}` : ""]
                          .filter(Boolean)
                          .join(" · ") || "Aguardando dados..."}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>
                          Atualizado às {new Date(d.atualizadoEm).toLocaleTimeString("pt-BR")}
                        </span>
                        <span className="font-bold text-primary">Ver ficha →</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className={`${CARD_3D} p-4 transition hover:-translate-y-0.5`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">Últimos Cadastros Concluídos</h2>
                <button
                  type="button"
                  onClick={() => setTab("cadastros")}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Ver todos ({totalCadastros}) →
                </button>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {cadastros.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum cadastro concluído registrado ainda.
                  </p>
                ) : (
                  cadastros.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setTab("cadastros");
                      }}
                      className="rounded-xl border border-border/70 bg-muted/35 p-3 text-left text-xs transition hover:border-primary hover:bg-primary/5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold">{c.protocolo}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[c.status].cls}`}
                        >
                          {STATUS_BADGE[c.status].label}
                        </span>
                      </div>
                      <div className="mt-1 font-bold">{c.lead_nome}</div>
                      <div className="text-[11px] text-foreground/80">
                        {c.loja_nome} · {c.loja_cidade}/{c.loja_uf}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[10px]">
                        <span
                          className={
                            c.destinoEtapa3 === "whatsapp"
                              ? "font-bold text-emerald-600 dark:text-emerald-300"
                              : "font-bold text-amber-600 dark:text-amber-300"
                          }
                        >
                          {c.destinoEtapa3 === "whatsapp" ? "📲 WhatsApp" : "⏳ Aguardando"}
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(c.criadoEm).toLocaleTimeString("pt-BR")}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "cadastros" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por protocolo, lead, loja ou cidade..."
                  className="w-full rounded-xl border border-input bg-card py-2 pl-9 pr-3 text-xs outline-none focus:border-primary"
                />
              </div>
              <CustomSelect
                value={statusFilter}
                onChange={(v) => setStatusFilter(v)}
                className="w-44"
                options={[
                  { value: "all", label: "Todos os status" },
                  { value: "pendente", label: "Pendente" },
                  { value: "em_analise", label: "Em Análise" },
                  { value: "aprovado", label: "Aprovado" },
                  { value: "rejeitado", label: "Rejeitado" },
                ]}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-5">
                {cadastros.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                    Nenhum lead cadastrado ainda.
                  </div>
                ) : (
                  cadastros.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full rounded-2xl border p-3.5 text-left transition ${
                        selected?.id === c.id
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{c.protocolo}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[c.status].cls}`}
                        >
                          {STATUS_BADGE[c.status].label}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-bold">{c.lead_nome}</div>
                      <div className="text-xs font-medium text-foreground/80">{c.loja_nome}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{c.lead_telefone}</span>
                        <span>·</span>
                        <span>
                          {c.loja_cidade}/{c.loja_uf}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.destinoEtapa3 === "whatsapp"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {c.destinoEtapa3 === "whatsapp"
                            ? "📲 Redirecionado p/ WhatsApp"
                            : "⏳ Aguardando contato"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://wa.me/55${c.lead_telefone.replace(/\D/g, "")}?text=${encodeURIComponent(
                              `Olá ${c.lead_nome}! Recebemos o cadastro da loja ${c.loja_nome} (Protocolo ${c.protocolo}) como Ponto de Coleta.`,
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-600 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                            title="Chamar no WhatsApp"
                          >
                            <MessageCircle className="size-3" /> WhatsApp
                          </a>
                          <a
                            href={`tel:+55${c.lead_telefone.replace(/\D/g, "")}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary transition hover:bg-primary/20"
                            title="Ligar para o lead"
                          >
                            <Phone className="size-3" /> Ligar
                          </a>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="lg:col-span-7">
                {selected ? (
                  <div className={`${CARD_3D} p-5`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <span className="text-xs font-bold text-muted-foreground">
                          {selected.protocolo} · Criado:{" "}
                          {new Date(selected.criadoEm).toLocaleString("pt-BR")} · Atualizado:{" "}
                          {new Date(selected.atualizadoEm).toLocaleString("pt-BR")}
                        </span>
                        <h3 className="text-lg font-extrabold">{selected.lead_nome}</h3>
                        <p className="text-xs text-muted-foreground">
                          {selected.loja_nome} · IP Hash: {selected.origemIpHash}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            selected.destinoEtapa3 === "whatsapp"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {selected.destinoEtapa3 === "whatsapp"
                            ? "📲 Redirecionado p/ WhatsApp"
                            : "⏳ Aguardando contato do agente"}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_BADGE[selected.status].cls}`}
                        >
                          {STATUS_BADGE[selected.status].label}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-2.5">
                      <a
                        href={`https://wa.me/55${selected.lead_telefone.replace(/\D/g, "")}?text=${encodeURIComponent(
                          `Olá ${selected.lead_nome}! Tudo bem? Aqui é da equipe Ponto de Coleta sobre o protocolo ${selected.protocolo} (${selected.loja_nome}).`,
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                      >
                        <MessageCircle className="size-3.5" /> Chamar no WhatsApp
                      </a>
                      <a
                        href={`tel:+55${selected.lead_telefone.replace(/\D/g, "")}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-xs transition hover:opacity-95"
                      >
                        <Phone className="size-3.5" /> Ligar Agora
                      </a>
                      <a
                        href={`mailto:${encodeURIComponent(selected.lead_email)}?subject=${encodeURIComponent(
                          `Ponto de Coleta — Protocolo ${selected.protocolo}`,
                        )}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold transition hover:bg-muted"
                      >
                        <Mail className="size-3.5" /> Enviar E-mail
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `Protocolo: ${selected.protocolo}\nLead: ${selected.lead_nome}\nWhatsApp: ${selected.lead_telefone}\nE-mail: ${selected.lead_email}\nLoja: ${selected.loja_nome} (${selected.loja_cidade}/${selected.loja_uf})\nCNPJ: ${selected.loja_cnpj}`,
                            "Ficha completa",
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold transition hover:bg-muted"
                      >
                        <Copy className="size-3.5" /> Copiar Ficha
                      </button>
                    </div>

                    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                      <div className="space-y-1.5 rounded-xl bg-muted/40 p-3">
                        <div className="font-bold text-muted-foreground">Ficha do Lead</div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <Phone className="size-3.5 text-primary" /> {selected.lead_telefone}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => copyText(selected.lead_telefone, "Telefone")}
                              className="rounded-md bg-background p-1 hover:bg-muted"
                              title="Copiar telefone"
                            >
                              <Copy className="size-3" />
                            </button>
                            <a
                              href={`https://wa.me/55${selected.lead_telefone.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-md bg-emerald-500/15 p-1 text-emerald-600 hover:bg-emerald-500/25"
                              title="Abrir no WhatsApp"
                            >
                              <MessageCircle className="size-3" />
                            </a>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 truncate">
                            <Mail className="size-3.5 shrink-0 text-primary" />{" "}
                            {selected.lead_email}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(selected.lead_email, "E-mail")}
                            className="rounded-md bg-background p-1 hover:bg-muted"
                            title="Copiar e-mail"
                          >
                            <Copy className="size-3" />
                          </button>
                        </div>
                        <div>CPF: {selected.lead_cpf}</div>
                        <div>Modalidade: {selected.lead_interesse}</div>
                        <div>LGPD: {selected.consentimento ? "Confirmado" : "Pendente"}</div>
                      </div>

                      <div className="space-y-1.5 rounded-xl bg-muted/40 p-3">
                        <div className="font-bold text-muted-foreground">Unidade & Atendente</div>
                        <div className="font-semibold">
                          CNPJ: {selected.loja_cnpj} ({selected.loja_perfil})
                        </div>
                        <div>
                          Endereço: CEP {selected.loja_cep} · {selected.loja_cidade}/
                          {selected.loja_uf}
                        </div>
                        <div>
                          Atendente: {selected.atendente_nome} ({selected.atendente_matricula})
                        </div>
                        <div>Tel. Atendente: {selected.atendente_telefone}</div>
                        {selected.lead_observacoes && (
                          <div className="text-muted-foreground">
                            Obs.: {selected.lead_observacoes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-border pt-4">
                      <label className="block text-xs font-bold">
                        Atualizar Status / Nota de Atendimento
                      </label>
                      <input
                        value={nota}
                        onChange={(e) => setNota(e.target.value)}
                        placeholder="Observação opcional do atendimento..."
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                      />
                      <div className="flex flex-wrap gap-2">
                        {(
                          ["pendente", "em_analise", "aprovado", "rejeitado"] as CadastroStatus[]
                        ).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleStatusChange(selected.id, st)}
                            className="rounded-xl border border-border bg-muted/60 px-3 py-1.5 text-xs font-bold hover:bg-brand hover:text-brand-foreground"
                          >
                            {STATUS_BADGE[st].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-border pt-4">
                      <h4 className="text-xs font-extrabold uppercase text-muted-foreground">
                        Histórico de Atendimento
                      </h4>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {selected.historico.map((h) => (
                          <li key={h.id} className="rounded-lg bg-muted/40 px-3 py-2">
                            <span className="font-bold">{h.acao}</span>{" "}
                            <span className="text-muted-foreground">por {h.autor}</span>
                            {h.nota && (
                              <div className="mt-0.5 text-muted-foreground">“{h.nota}”</div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                    Selecione um lead à esquerda para visualizar os contatos.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "marca" && (
          <div className="grid gap-4 lg:grid-cols-12">
            <form
              onSubmit={handleSaveBrand}
              className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-7"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Título, Descrição & Atendimento</h2>
                <button
                  type="button"
                  onClick={() => void handleAiSuggest()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground"
                >
                  <Sparkles className="size-3.5" /> Sugerir com IA
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">Título do Site</label>
                <input
                  value={siteTitle}
                  onChange={(e) => setSiteTitle(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">Descrição do Site</label>
                <textarea
                  rows={3}
                  value={siteDescription}
                  onChange={(e) => setSiteDescription(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/30 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold">Comportamento Pós-Cadastro (Etapa 3)</div>
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                    {etapa3Modo === "whatsapp"
                      ? "Ativo: WhatsApp direto"
                      : "Ativo: Aguardar agente"}
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup">
                  <ModernCheckCard
                    checked={etapa3Modo === "whatsapp"}
                    title="Redirecionar direto ao WhatsApp"
                    description="Ao concluir a Etapa 3, abre o WhatsApp configurado automaticamente."
                    onChange={() => {
                      if (etapa3Modo === "whatsapp") return;
                      setEtapa3Modo("whatsapp");
                      void saveBrandPatch(
                        { etapa3Modo: "whatsapp", whatsappNumero },
                        "Redirecionamento para WhatsApp ativado.",
                      );
                    }}
                  />
                  <ModernCheckCard
                    checked={etapa3Modo === "agente_contato"}
                    title="Aguardar contato do agente"
                    description="Exibe protocolo e confirma que a equipe entrará em contato."
                    onChange={() => {
                      if (etapa3Modo === "agente_contato") return;
                      setEtapa3Modo("agente_contato");
                      void saveBrandPatch(
                        { etapa3Modo: "agente_contato", whatsappNumero },
                        "Modo aguardar agente ativado.",
                      );
                    }}
                  />
                </div>
                {etapa3Modo === "whatsapp" && whatsappNumero.replace(/\D/g, "").length < 10 && (
                  <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    Informe abaixo o WhatsApp de Suporte com DDI + DDD + Número (ex.: 5511999999999)
                    e clique em &ldquo;Salvar &amp; Sincronizar no Site&rdquo;.
                  </p>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold">
                    WhatsApp de Suporte (DDI + DDD + Número)
                  </label>
                  <input
                    value={whatsappNumero}
                    onChange={(e) => setWhatsappNumero(e.target.value)}
                    placeholder="5511999999999"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">
                    Mensagem de Abordagem no WhatsApp
                  </label>
                  <textarea
                    rows={3}
                    value={whatsappMensagemTemplate}
                    onChange={(e) => setWhatsappMensagemTemplate(e.target.value)}
                    placeholder="Olá! Acabei de concluir meu cadastro... Protocolo: {protocolo}"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Variáveis: <code>{"{protocolo}"}</code>, <code>{"{lead}"}</code>,{" "}
                    <code>{"{loja}"}</code>, <code>{"{cidade}"}</code>, <code>{"{uf}"}</code>
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">
                    Mensagem Pós-Cadastro (Aguardando Atendimento)
                  </label>
                  <textarea
                    rows={2}
                    value={mensagemAtendimento}
                    onChange={(e) => setMensagemAtendimento(e.target.value)}
                    placeholder="Recebemos sua solicitação! Um agente entrará em contato..."
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-bold">
                  Templates de Cores Inteligentes (Combinando com a Marca)
                </label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {Object.values(BRAND_THEMES).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setThemeId(t.id);
                        applyBrandTheme(t.id);
                        void saveBrandPatch({ themeId: t.id }, `Tema "${t.nome}" aplicado.`);
                      }}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                        themeId === t.id
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex shrink-0 -space-x-1">
                        {t.preview.map((hex) => (
                          <span
                            key={hex}
                            className="size-5 rounded-full border border-white shadow-sm"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{t.nome}</div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {t.descricao}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2.5 text-xs font-extrabold text-primary-foreground"
              >
                Salvar & Sincronizar no Site
              </button>
            </form>

            <div className="space-y-5 lg:col-span-5">
              {/* Preview em Tempo Real */}
              <div className={`${CARD_3D} overflow-hidden p-4`}>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-extrabold">Preview em Tempo Real</h2>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-500">
                    Ao vivo
                  </span>
                </div>
                <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-inner">
                  <div className="flex items-center justify-between bg-brand px-3 py-2 text-brand-foreground">
                    <div className="flex items-center gap-2">
                      <img
                        src={assetSrc("logo")}
                        alt="Logo preview"
                        onError={(e) => {
                          e.currentTarget.src = "/logo.png";
                        }}
                        className="h-6 w-auto max-w-[90px] object-contain"
                      />
                      <span aria-hidden="true" className="h-4 w-px bg-black/15" />
                      <div>
                        <span className="block text-[11px] font-extrabold leading-tight tracking-tight">
                          Ponto de Coleta
                        </span>
                        <span className="flex items-center gap-1 text-[8px] font-semibold uppercase tracking-wider text-brand-foreground/75">
                          <span className="size-1 rounded-full bg-emerald-700" />
                          Atendimento & Suporte
                        </span>
                      </div>
                    </div>
                    <span className="rounded-md bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                      Cadastrar
                    </span>
                  </div>
                  <div className="relative overflow-hidden bg-ink p-4 text-white">
                    <img
                      src={assetSrc("hero")}
                      alt="Hero preview"
                      onError={(e) => {
                        e.currentTarget.src = "/images/hero-ponto-coleta.jpg";
                      }}
                      className="absolute inset-0 h-full w-full object-cover opacity-50"
                    />
                    <div className="relative space-y-1.5">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-brand">
                        Atendimento Online
                      </div>
                      <div className="line-clamp-2 text-sm font-extrabold leading-tight">
                        {siteTitle || "Ponto de Coleta — Atendimento Online e Suporte"}
                      </div>
                      <div className="line-clamp-2 text-[10px] text-white/85">
                        {siteDescription ||
                          "Central de atendimento online, suporte dedicado e cadastro rápido."}
                      </div>
                      <span className="mt-1 inline-block rounded-md bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground">
                        Quero ser um Ponto Parceiro
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 bg-muted/30 p-2.5">
                    <img
                      src={assetSrc("operacao")}
                      alt="Operação preview"
                      onError={(e) => {
                        e.currentTarget.src = "/images/operacao-pacotes.jpg";
                      }}
                      className="h-12 w-full rounded-lg object-cover"
                    />
                    <img
                      src={assetSrc("fachada")}
                      alt="Fachada preview"
                      onError={(e) => {
                        e.currentTarget.src = "/images/fachada-parceiro.jpg";
                      }}
                      className="h-12 w-full rounded-lg object-cover"
                    />
                  </div>
                </div>
              </div>

              <div className={`${CARD_3D} space-y-4 p-5`}>
                <h2 className="text-sm font-extrabold">
                  Imagens do Site (Anexar, Arrastar ou Colar)
                </h2>
                <div className="space-y-3 text-xs">
                  {(["logo", "favicon", "hero", "operacao", "fachada"] as const).map((kind) => (
                    <div
                      key={kind}
                      tabIndex={0}
                      onPaste={(e) => handlePasteAsset(kind, e)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleFileInput(kind, e.dataTransfer.files?.[0]);
                      }}
                      className="rounded-xl border border-dashed border-border p-3 outline-none transition focus:border-primary"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{ASSET_META[kind].label}</span>
                        <img
                          src={assetSrc(kind)}
                          alt={kind}
                          onError={(e) => {
                            e.currentTarget.src = ASSET_META[kind].fallback;
                          }}
                          className={`object-contain ${
                            kind === "favicon"
                              ? "h-8 w-8 rounded-full"
                              : kind === "logo"
                                ? "h-9 w-auto max-w-[110px]"
                                : "h-10 w-16 rounded object-cover"
                          }`}
                        />
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                        <ClipboardPaste className="mr-1 inline size-3.5 align-text-bottom text-primary" />
                        Clique aqui e pressione{" "}
                        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                          Ctrl+V
                        </kbd>{" "}
                        para colar, ou arraste / anexe:
                      </p>
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold hover:bg-muted/80">
                        <Upload className="size-3.5" /> Anexar arquivo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
                          className="hidden"
                          onChange={(e) => handleFileInput(kind, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "seguranca" && overview && (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-primary" />
                <h2 className="text-sm font-extrabold">Senhas de Acesso Únicas</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Gere senhas únicas com hash SHA-256 no servidor. Cada senha pode ser revogada a
                qualquer momento.
              </p>

              <form onSubmit={handleCreateKey} className="flex gap-2">
                <input
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  placeholder="Ex.: Atendente Maria"
                  className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-2 text-xs font-extrabold text-brand-foreground"
                >
                  <Plus className="size-3.5" /> Gerar
                </button>
              </form>

              {generatedPlainKey && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <div className="font-bold text-emerald-700 dark:text-emerald-300">
                    Copie sua nova senha única (exibida apenas uma vez):
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="truncate">{generatedPlainKey}</span>
                    <button
                      type="button"
                      onClick={() => copyText(generatedPlainKey, "Senha única")}
                      className="rounded bg-muted p-1 hover:bg-muted/80"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {keys.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma senha única criada.</p>
                ) : (
                  keys.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between rounded-xl bg-muted/40 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold">{k.label}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {k.ativa ? "Ativa" : "Revogada"} ·{" "}
                          {k.ultimoUsoEm
                            ? `Último uso: ${new Date(k.ultimoUsoEm).toLocaleString("pt-BR")}`
                            : "Nunca usada"}
                        </div>
                      </div>
                      {k.ativa && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeKey(k.id)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
                          title="Revogar senha"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase text-muted-foreground">
                    Bot Telegram & Webhook
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void loadBotDiag()}
                      className="rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold hover:bg-muted"
                    >
                      Status Real
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleActivateWebhook()}
                      className="rounded-xl bg-primary px-3 py-1.5 text-[11px] font-extrabold text-primary-foreground shadow-sm hover:opacity-95"
                    >
                      Ativar Webhook aqui
                    </button>
                  </div>
                </div>
                {botDiag && (
                  <div className="mt-3 space-y-2.5 rounded-2xl border border-border/70 bg-muted/30 p-3.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-background px-2 py-1 font-bold">
                        Bot: {botDiag.botUsername ? `@${botDiag.botUsername}` : "—"}
                      </span>
                      <span
                        className={`rounded-lg px-2 py-1 font-bold ${botDiag.tokenConfigured ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}
                      >
                        Token: {botDiag.tokenConfigured ? "OK" : "Faltando"}
                      </span>
                      <span
                        className={`rounded-lg px-2 py-1 font-bold ${botDiag.chatIdConfigured ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}
                      >
                        Chat ID: {botDiag.chatIdConfigured ? "Configurado" : "Não definido"}
                      </span>
                      <span className="rounded-lg bg-background px-2 py-1 text-muted-foreground">
                        Pendentes: {botDiag.pendingUpdateCount}
                      </span>
                    </div>
                    <div className="truncate text-muted-foreground">
                      Webhook: {botDiag.webhookUrl || "Não configurado"}
                    </div>
                    {botDiag.lastErrorMessage && (
                      <div className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-rose-500">
                        Último erro Telegram: {botDiag.lastErrorMessage}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleTestBot("ping")}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-bold hover:border-primary"
                      >
                        Testar Conexão
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTestBot("menu")}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-bold hover:border-primary"
                      >
                        Enviar Painel de Botões
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTestBot("pixel_test")}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-bold hover:border-primary"
                      >
                        Testar Alerta Pixel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-7">
              <h2 className="text-sm font-extrabold">Blindagem & Logs de Segurança</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Total de eventos: {overview.security.totalEventos} · Bloqueios ativos:{" "}
                {overview.security.totalBloqueados}
              </p>
              <div className="mt-4 space-y-2">
                {overview.security.recentes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum evento de segurança registrado.
                  </p>
                ) : (
                  overview.security.recentes.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold uppercase">{ev.tipo}</span>{" "}
                        <span className="text-muted-foreground">({ev.rota})</span>
                        <div className="text-[11px] text-muted-foreground">{ev.detalhe}</div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ev.bloqueado
                            ? "bg-rose-500/15 text-rose-600"
                            : "bg-amber-500/15 text-amber-600"
                        }`}
                      >
                        {ev.bloqueado ? "Bloqueado" : ev.severidade}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <ConfirmModal
        open={Boolean(confirmState?.open)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel ?? "Confirmar"}
        danger={Boolean(confirmState?.danger)}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {selectedDraft && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedDraft(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold text-sky-500">
                  Preenchendo em Tempo Real · Etapa {selectedDraft.etapa + 1} de 3
                </span>
                <h3 className="mt-1.5 text-base font-extrabold">
                  {selectedDraft.lead_nome || "Lead em digitação"}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Atualizado às {new Date(selectedDraft.atualizadoEm).toLocaleTimeString("pt-BR")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDraft(null)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs font-bold hover:bg-muted"
              >
                Fechar
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] font-bold">
              {["1. Atendente", "2. Dados da Loja", "3. Responsável"].map((label, idx) => (
                <div
                  key={label}
                  className={`rounded-xl border px-2 py-2 ${
                    idx <= selectedDraft.etapa
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-muted/40 text-muted-foreground"
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-2 rounded-xl bg-muted/40 p-3.5 text-xs">
              <div>
                <span className="font-bold text-muted-foreground">Nome: </span>
                <span>{selectedDraft.lead_nome || "Ainda não informado"}</span>
              </div>
              <div>
                <span className="font-bold text-muted-foreground">WhatsApp / Tel: </span>
                <span>{selectedDraft.lead_telefone || "Ainda não informado"}</span>
              </div>
              <div>
                <span className="font-bold text-muted-foreground">E-mail: </span>
                <span>{selectedDraft.lead_email || "Ainda não informado"}</span>
              </div>
              <div>
                <span className="font-bold text-muted-foreground">Loja: </span>
                <span>{selectedDraft.loja_nome || "Ainda não informada"}</span>
              </div>
              <div>
                <span className="font-bold text-muted-foreground">Cidade / UF: </span>
                <span>
                  {selectedDraft.loja_cidade
                    ? `${selectedDraft.loja_cidade}/${selectedDraft.loja_uf}`
                    : "Ainda não informada"}
                </span>
              </div>
              <div>
                <span className="font-bold text-muted-foreground">Modalidade: </span>
                <span>{selectedDraft.lead_interesse || "Ainda não selecionada"}</span>
              </div>
            </div>

            {selectedDraft.lead_telefone && (
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`https://wa.me/55${selectedDraft.lead_telefone.replace(/\D/g, "")}?text=${encodeURIComponent(
                    `Olá ${selectedDraft.lead_nome || ""}! Vi que você iniciou o cadastro como Ponto de Coleta. Posso te ajudar a finalizar?`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="size-3.5" /> Chamar no WhatsApp
                </a>
                <a
                  href={`tel:+55${selectedDraft.lead_telefone.replace(/\D/g, "")}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
                >
                  <Phone className="size-3.5" /> Ligar Agora
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
