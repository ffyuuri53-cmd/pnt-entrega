import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Palette,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";

type CadastroStatus = "pendente" | "em_analise" | "aprovado" | "rejeitado";
type TabKey = "overview" | "cadastros" | "marca" | "seguranca";

interface OverviewResponse {
  summary: {
    data: string;
    entradas: number;
    saidas: number;
    ativosAgora: number;
    tempoMedioSegundos: number;
    cadastrosHoje: number;
    taxaConversao: number;
    porStatus: Record<CadastroStatus, number>;
    totalGeralCadastros: number;
    topUFs: Array<{ uf: string; total: number }>;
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
    duracaoSegundos: number;
    converteu: boolean;
    entradaEm: string;
  }>;
  config: {
    siteTitle: string;
    siteDescription: string;
    etapa3Modo: "whatsapp" | "agente_contato";
    whatsappNumero: string;
    logoFile: string;
    faviconFile: string;
    atualizadoEm: string;
  };
}

interface CadastroItem {
  id: string;
  protocolo: string;
  status: CadastroStatus;
  criadoEm: string;
  atendente_nome: string;
  atendente_matricula: string;
  loja_nome: string;
  loja_cnpj: string;
  loja_cidade: string;
  loja_uf: string;
  lead_nome: string;
  lead_email: string;
  lead_telefone: string;
  lead_interesse: string;
  lead_observacoes: string | null;
  historico: Array<{
    id: string;
    acao: string;
    paraStatus: CadastroStatus;
    autor: string;
    nota?: string;
    em: string;
  }>;
}

const STATUS_BADGE: Record<CadastroStatus, { label: string; cls: string }> = {
  pendente: { label: "Pendente", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  em_analise: { label: "Em Análise", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  aprovado: { label: "Aprovado", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  rejeitado: { label: "Rejeitado", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

export function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<TabKey>("overview");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [cadastros, setCadastros] = useState<CadastroItem[]>([]);
  const [totalCadastros, setTotalCadastros] = useState(0);
  const [statusFilter, setStatusFilter] = useState<CadastroStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [siteTitle, setSiteTitle] = useState("");
  const [siteDescription, setSiteDescription] = useState("");
  const [etapa3Modo, setEtapa3Modo] = useState<"whatsapp" | "agente_contato">("agente_contato");
  const [whatsappNumero, setWhatsappNumero] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview");
    if (res.status === 401) {
      onLogout();
      return;
    }
    const data = (await res.json()) as OverviewResponse & { ok?: boolean };
    if (data.ok) {
      setOverview(data);
      setSiteTitle(data.config.siteTitle);
      setSiteDescription(data.config.siteDescription);
      setEtapa3Modo(data.config.etapa3Modo);
      setWhatsappNumero(data.config.whatsappNumero);
    }
  }, [onLogout]);

  const loadCadastros = useCallback(async () => {
    const params = new URLSearchParams({
      status: statusFilter,
      limit: "20",
      ...(search.trim() ? { search: search.trim() } : {}),
    });
    const res = await fetch(`/api/admin/cadastros?${params.toString()}`);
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

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadCadastros()]);
    } finally {
      setLoading(false);
    }
  }, [loadCadastros, loadOverview]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  async function handleStatusChange(id: string, nextStatus: CadastroStatus) {
    const res = await fetch(`/api/admin/cadastros/${encodeURIComponent(id)}`, {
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

  async function handleSaveBrand(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/brand", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ siteTitle, siteDescription, etapa3Modo, whatsappNumero }),
    });
    if (res.ok) {
      showToast("Configurações de marca e atendimento salvas.");
      await loadOverview();
    } else {
      showToast("Erro ao salvar configurações.");
    }
  }

  async function handleAiSuggest() {
    const res = await fetch("/api/admin/brand/ai", { method: "POST" });
    const data = (await res.json()) as {
      ok?: boolean;
      title?: string;
      description?: string;
    };
    if (res.ok && data.ok && data.title && data.description) {
      setSiteTitle(data.title);
      setSiteDescription(data.description);
      showToast("Sugestão inteligente aplicada nos campos. Clique em Salvar para publicar.");
    }
  }

  function handleUploadImage(kind: "logo" | "favicon", file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const res = await fetch("/api/admin/brand/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, dataUrl }),
      });
      if (res.ok) {
        showToast(kind === "logo" ? "Logo atualizada com sucesso." : "Favicon atualizado.");
        await loadOverview();
      } else {
        showToast("Falha ao enviar imagem (máx. 2 MB).");
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleLogoutClick() {
    await fetch("/api/admin/logout", { method: "POST" });
    onLogout();
  }

  const selected = cadastros.find((c) => c.id === selectedId) ?? cadastros[0] ?? null;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-ink text-ink-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src="/api/brand/logo"
              alt="Logo"
              className="h-9 w-auto rounded-lg bg-white p-1 object-contain"
            />
            <div>
              <h1 className="text-sm font-extrabold leading-tight">
                Painel Admin · Ponto de Coleta
              </h1>
              <p className="text-[11px] opacity-75">Gestão de Atendimento, Suporte e Segurança</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-foreground/10 px-3 py-1.5 text-xs font-semibold hover:bg-ink-foreground/20"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-foreground/10 px-3 py-1.5 text-xs font-semibold hover:bg-ink-foreground/20"
            >
              <ExternalLink className="size-3.5" /> Ver Site
            </Link>
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-extrabold text-brand-foreground"
            >
              <LogOut className="size-3.5" /> Sair
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {(
            [
              { id: "overview", label: "Visão Geral", icon: LayoutDashboard },
              { id: "cadastros", label: `Cadastros (${totalCadastros})`, icon: Users },
              { id: "marca", label: "Marca & Atendimento", icon: Palette },
              { id: "seguranca", label: "Segurança", icon: ShieldAlert },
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
        {toast && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="size-4 shrink-0" /> {toast}
          </div>
        )}

        {tab === "overview" && overview && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Cadastros Hoje",
                  value: overview.summary.cadastrosHoje,
                  sub: `Total geral: ${overview.summary.totalGeralCadastros}`,
                  icon: FileCheck2,
                },
                {
                  label: "Entradas Hoje",
                  value: overview.summary.entradas,
                  sub: `Ativos agora: ${overview.summary.ativosAgora}`,
                  icon: Activity,
                },
                {
                  label: "Conversão",
                  value: `${overview.summary.taxaConversao}%`,
                  sub: `Tempo médio: ${overview.summary.tempoMedioSegundos}s`,
                  icon: Users,
                },
                {
                  label: "Alertas / Bloqueios",
                  value: overview.security.totalBloqueados,
                  sub: `Últimas 24h: ${overview.security.ultimas24h}`,
                  icon: ShieldAlert,
                },
              ].map(({ label, value, sub, icon: Icon }) => (
                <div key={label} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">{label}</span>
                    <Icon className="size-4 text-primary" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold">{value}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <h2 className="text-sm font-extrabold">Funil de Solicitações</h2>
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

              <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <h2 className="text-sm font-extrabold">Visitas Recentes</h2>
                <div className="mt-3 space-y-2">
                  {overview.visitas.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma visita registrada ainda.
                    </p>
                  ) : (
                    overview.visitas.slice(0, 6).map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between rounded-xl bg-muted/40 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-bold">{v.rota}</span>{" "}
                          <span className="text-muted-foreground">· {v.device}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">{v.duracaoSegundos}s</span>
                          {v.converteu && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600">
                              Converteu
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "cadastros" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar protocolo, loja, responsável ou cidade..."
                  className="w-full rounded-xl border border-input bg-card py-2 pl-9 pr-3 text-xs outline-none focus:border-primary"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CadastroStatus | "all")}
                className="rounded-xl border border-input bg-card px-3 py-2 text-xs font-semibold outline-none"
              >
                <option value="all">Todos os status</option>
                <option value="pendente">Pendente</option>
                <option value="em_analise">Em Análise</option>
                <option value="aprovado">Aprovado</option>
                <option value="rejeitado">Rejeitado</option>
              </select>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-5">
                {cadastros.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                    Nenhum cadastro encontrado.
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
                      <div className="mt-1 text-sm font-bold">{c.loja_nome}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {c.lead_nome} · {c.loja_cidade}/{c.loja_uf}
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="lg:col-span-7">
                {selected ? (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <span className="text-xs font-bold text-muted-foreground">
                          {selected.protocolo}
                        </span>
                        <h3 className="text-lg font-extrabold">{selected.loja_nome}</h3>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_BADGE[selected.status].cls}`}
                      >
                        {STATUS_BADGE[selected.status].label}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                      <div className="rounded-xl bg-muted/40 p-3">
                        <div className="font-bold text-muted-foreground">Responsável / Lead</div>
                        <div className="mt-1 font-semibold">{selected.lead_nome}</div>
                        <div>{selected.lead_email}</div>
                        <div>{selected.lead_telefone}</div>
                      </div>
                      <div className="rounded-xl bg-muted/40 p-3">
                        <div className="font-bold text-muted-foreground">Unidade / Atendente</div>
                        <div className="mt-1 font-semibold">CNPJ: {selected.loja_cnpj}</div>
                        <div>
                          {selected.loja_cidade}/{selected.loja_uf}
                        </div>
                        <div>
                          Atendente: {selected.atendente_nome} ({selected.atendente_matricula})
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-border pt-4">
                      <label className="block text-xs font-bold">
                        Atualizar Status / Nota de Suporte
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
                    Selecione um cadastro à esquerda para gerenciar.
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
                <h2 className="text-sm font-extrabold">Identidade & Atendimento Online</h2>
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

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">
                    Modo Pós-Cadastro (Etapa 3)
                  </label>
                  <select
                    value={etapa3Modo}
                    onChange={(e) => setEtapa3Modo(e.target.value as "whatsapp" | "agente_contato")}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold outline-none"
                  >
                    <option value="agente_contato">Agente entra em contato</option>
                    <option value="whatsapp">Redirecionar para WhatsApp</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">
                    WhatsApp de Suporte (DDI+DDD+Num)
                  </label>
                  <input
                    value={whatsappNumero}
                    onChange={(e) => setWhatsappNumero(e.target.value)}
                    placeholder="5511999999999"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2.5 text-xs font-extrabold text-primary-foreground"
              >
                Salvar Configurações
              </button>
            </form>

            <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-5">
              <h2 className="text-sm font-extrabold">Logo & Favicon (PNG)</h2>
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Logo Principal</span>
                    <img
                      src="/api/brand/logo"
                      alt="Logo atual"
                      className="h-8 rounded bg-white p-0.5"
                    />
                  </div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold hover:bg-muted/80">
                    <Upload className="size-3.5" /> Enviar nova Logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => handleUploadImage("logo", e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Favicon</span>
                    <img
                      src="/api/brand/favicon"
                      alt="Favicon atual"
                      className="h-7 w-7 rounded bg-white p-0.5"
                    />
                  </div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 font-semibold hover:bg-muted/80">
                    <Upload className="size-3.5" /> Enviar novo Favicon
                    <input
                      type="file"
                      accept="image/png,image/x-icon,image/svg+xml"
                      className="hidden"
                      onChange={(e) => handleUploadImage("favicon", e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "seguranca" && overview && (
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-sm font-extrabold">Eventos de Segurança & Blindagem</h2>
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
        )}
      </main>
    </div>
  );
}
