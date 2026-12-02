import { useEffect, useState, type ReactNode } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Headset,
  Store,
  UserRound,
  Loader2,
  PartyPopper,
  Sparkles,
  Copy,
  MessageCircle,
  UserCheck,
} from "lucide-react";
import {
  cnpjValido,
  cpfValido,
  etapaAtendente,
  etapaLead,
  etapaLoja,
  mascaraCEP,
  mascaraCNPJ,
  mascaraCPF,
  mascaraTelefone,
  soDigitos,
  telefoneValido,
  UFS,
} from "@/lib/validacoes";
import {
  getTelemetrySessionId,
  markTelemetryConverted,
  syncCadastroDraft,
  trackPixelClick,
} from "@/lib/client-shield";

type Dados = Record<string, string | boolean>;
const DRAFT_KEY = "pp_cadastro_draft_v1";
const CAMPOS = [
  "atendente_nome",
  "atendente_matricula",
  "atendente_telefone",
  "loja_nome",
  "loja_cnpj",
  "loja_cep",
  "loja_cidade",
  "loja_uf",
  "loja_perfil",
  "lead_nome",
  "lead_cpf",
  "lead_email",
  "lead_telefone",
  "lead_interesse",
  "lead_observacoes",
];
const inicial = (): Dados => ({
  ...Object.fromEntries(CAMPOS.map((c) => [c, ""])),
  consentimento: false,
});

const etapaLeadBasico = etapaLead.pick({
  lead_nome: true,
  lead_cpf: true,
  lead_email: true,
  lead_telefone: true,
});

const etapaFinal = etapaLead.pick({
  lead_interesse: true,
  lead_observacoes: true,
  consentimento: true,
});

const ETAPAS = [
  { titulo: "Seus Dados", sub: "1 min · Contato", icone: UserRound, schema: etapaLeadBasico },
  { titulo: "Sua Loja", sub: "CEP automático", icone: Store, schema: etapaLoja },
  { titulo: "Serviço", sub: "Concluir envio", icone: Headset, schema: etapaFinal },
] as const;

const INTERESSES: Record<string, { titulo: string; desc: string }> = {
  balcao: { titulo: "Entregar no balcão", desc: "Clientes retiram pacotes na sua loja" },
  sacas: { titulo: "Repassar sacas", desc: "Recebimento e repasse para rotas" },
  domicilio: { titulo: "Distribuir a domicílio", desc: "Entregas rápidas na vizinhança" },
};

const PERFIS: Record<string, { titulo: string; desc: string }> = {
  loja: { titulo: "Aumentar visitas e ganhos", desc: "Atrair fluxo diário de compradores" },
  logistica: { titulo: "Gerenciar logística própria", desc: "Operação dedicada de pacotes" },
};

export function CadastroEtapas() {
  const [etapa, setEtapa] = useState(0);
  const [dados, setDados] = useState<Dados>(inicial);
  const [temConsultor, setTemConsultor] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [cepInfo, setCepInfo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState("");
  const [protocolo, setProtocolo] = useState("");
  const [etapa3Modo, setEtapa3Modo] = useState<"whatsapp" | "agente_contato">("agente_contato");
  const [whatsappConfigurado, setWhatsappConfigurado] = useState(false);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [mensagemAtendimento, setMensagemAtendimento] = useState("");

  useEffect(() => {
    fetch("/api/config/public")
      .then(
        (r) =>
          r.json() as Promise<{
            etapa3Modo?: "whatsapp" | "agente_contato";
            whatsappConfigurado?: boolean;
            mensagemAtendimento?: string;
          }>,
      )
      .then((cfg) => {
        if (cfg.etapa3Modo) setEtapa3Modo(cfg.etapa3Modo);
        if (typeof cfg.whatsappConfigurado === "boolean")
          setWhatsappConfigurado(cfg.whatsappConfigurado);
        if (cfg.mensagemAtendimento) setMensagemAtendimento(cfg.mensagemAtendimento);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.sessionStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { etapa?: number; dados?: Dados };
        if (parsed.dados) setDados((d) => ({ ...d, ...parsed.dados }));
        if (typeof parsed.etapa === "number" && parsed.etapa >= 0 && parsed.etapa <= 2) {
          setEtapa(parsed.etapa);
        }
      }
    } catch {
      // ignora rascunho corrompido
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || protocolo) return;
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ etapa, dados }));
    } catch {
      // ignora erro de quota
    }
    const nome = typeof dados["lead_nome"] === "string" ? dados["lead_nome"] : "";
    const tel = typeof dados["lead_telefone"] === "string" ? dados["lead_telefone"] : "";
    const loja = typeof dados["loja_nome"] === "string" ? dados["loja_nome"] : "";
    if (!nome && !tel && !loja) return;

    const timer = setTimeout(() => {
      syncCadastroDraft({
        etapa,
        lead_nome: nome,
        lead_telefone: tel,
        lead_email: typeof dados["lead_email"] === "string" ? dados["lead_email"] : "",
        loja_nome: loja,
        loja_cidade: typeof dados["loja_cidade"] === "string" ? dados["loja_cidade"] : "",
        loja_uf: typeof dados["loja_uf"] === "string" ? dados["loja_uf"] : "",
        lead_interesse: typeof dados["lead_interesse"] === "string" ? dados["lead_interesse"] : "",
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [etapa, dados, protocolo]);

  const set = (k: string, v: string | boolean) => {
    setDados((d) => ({ ...d, [k]: v }));
    setErros((e) => ({ ...e, [k]: "" }));
  };
  const val = (k: string) => (typeof dados[k] === "string" ? (dados[k] as string) : "");

  const buscarCepAutomatico = async (cepFormatado: string) => {
    const digits = soDigitos(cepFormatado);
    set("loja_cep", cepFormatado);
    setCepInfo("");
    if (digits.length !== 8) return;

    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      if (res.ok) {
        const json = (await res.json()) as {
          erro?: boolean;
          localidade?: string;
          uf?: string;
          bairro?: string;
        };
        if (!json.erro && json.localidade && json.uf) {
          setDados((d) => ({
            ...d,
            loja_cep: cepFormatado,
            loja_cidade: json.localidade ?? "",
            loja_uf: json.uf ?? "",
          }));
          setErros((e) => ({ ...e, loja_cidade: "", loja_uf: "", loja_cep: "" }));
          setCepInfo(
            json.bairro ? `${json.bairro} — preenchido automaticamente` : "Cidade e UF preenchidos",
          );
        }
      }
    } catch {
      // Usuário pode digitar manualmente se estiver offline
    } finally {
      setBuscandoCep(false);
    }
  };

  const buildPayload = (): Dados => {
    if (temConsultor) {
      return {
        ...dados,
        atendente_matricula: val("atendente_matricula") || "AUTO",
      };
    }
    return {
      ...dados,
      atendente_nome: val("lead_nome"),
      atendente_telefone: val("lead_telefone"),
      atendente_matricula: "AUTO",
    };
  };

  const validar = (i: number) => {
    const payload = buildPayload();
    const schema = ETAPAS[i]!.schema;
    const r = schema.safeParse(payload);
    const consultorErr =
      i === 0 && temConsultor ? etapaAtendente.safeParse(payload) : { success: true as const };

    if (r.success && consultorErr.success) return true;
    const novos: Record<string, string> = {};
    if (!r.success) {
      for (const issue of r.error.issues) {
        const k = String(issue.path[0]);
        if (!novos[k]) novos[k] = issue.message;
      }
    }
    if (!consultorErr.success) {
      for (const issue of consultorErr.error.issues) {
        const k = String(issue.path[0]);
        if (!novos[k]) novos[k] = issue.message;
      }
    }
    setErros(novos);
    return false;
  };

  const avancar = () => {
    if (validar(etapa)) {
      trackPixelClick(etapa === 0 ? "etapa_1_avancar" : "etapa_2_avancar");
      setEtapa((e) => Math.min(2, e + 1));
    }
  };

  const enviar = async () => {
    if (![0, 1, 2].every(validar)) return;
    setEnviando(true);
    setFalha("");

    try {
      const res = await fetch("/api/cadastros", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...buildPayload(), sessionId: getTelemetrySessionId() }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        protocolo?: string;
        etapa3Modo?: "whatsapp" | "agente_contato";
        whatsappUrl?: string | null;
        mensagemAtendimento?: string;
        error?: string;
      };

      if (!res.ok || !body.ok) {
        setFalha(
          body.error ?? "Não foi possível enviar agora. Verifique os dados e tente novamente.",
        );
        setEnviando(false);
        return;
      }

      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(DRAFT_KEY);
      }
      markTelemetryConverted();
      trackPixelClick("cadastro_enviado");
      if (body.etapa3Modo) setEtapa3Modo(body.etapa3Modo);
      if (body.mensagemAtendimento) setMensagemAtendimento(body.mensagemAtendimento);
      setWhatsappUrl(body.whatsappUrl ?? null);
      setProtocolo(body.protocolo ?? "PP-REGISTRADO");
      if (body.etapa3Modo === "whatsapp" && body.whatsappUrl && typeof window !== "undefined") {
        window.open(body.whatsappUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      setFalha("Falha de conexão. Tente novamente em instantes.");
    } finally {
      setEnviando(false);
    }
  };

  if (protocolo) {
    return (
      <div className="rounded-3xl bg-card p-8 text-center shadow-xl">
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-brand text-brand-foreground">
          {etapa3Modo === "whatsapp" && whatsappUrl ? (
            <MessageCircle className="size-8" />
          ) : (
            <UserCheck className="size-8" />
          )}
        </div>
        <h3 className="text-2xl font-bold">Cadastro concluído!</h3>
        {etapa3Modo === "whatsapp" && whatsappUrl ? (
          <p className="mt-2 text-muted-foreground">
            Seu cadastro para <strong>{val("loja_nome")}</strong> foi registrado. Clique abaixo para
            continuar e finalizar o processo diretamente no nosso WhatsApp!
          </p>
        ) : (
          <p className="mt-2 text-muted-foreground">
            {mensagemAtendimento || (
              <>
                Recebemos os dados de <strong>{val("loja_nome")}</strong>! Um agente parceiro vai
                entrar em contato com você em breve para continuar e finalizar o processo de
                cadastro.
              </>
            )}
          </p>
        )}
        <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-2xl border border-brand/50 bg-brand/15 px-4 py-2.5 text-sm font-bold text-foreground">
          <span>Protocolo: {protocolo}</span>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(protocolo)}
            className="rounded-lg p-1 hover:bg-brand/25"
            title="Copiar protocolo"
          >
            <Copy className="size-4" />
          </button>
        </div>
        {etapa3Modo === "whatsapp" && whatsappUrl && (
          <div className="mt-5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 font-bold text-white shadow-lg transition hover:bg-emerald-700"
            >
              <MessageCircle className="size-5" /> Continuar no WhatsApp
            </a>
          </div>
        )}
        <div>
          <button
            type="button"
            onClick={() => {
              setDados(inicial());
              setEtapa(0);
              setProtocolo("");
              setWhatsappUrl(null);
              setCepInfo("");
            }}
            className="mt-5 rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            Fazer novo cadastro
          </button>
        </div>
      </div>
    );
  }

  const progresso = (etapa / (ETAPAS.length - 1)) * 100;

  return (
    <div className="rounded-3xl bg-card p-5 shadow-xl sm:p-8">
      <div className="mb-4 flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 text-foreground">
          <Sparkles className="size-3.5 text-primary" /> Cadastro rápido em 3 passos
        </span>
        <span>
          Etapa {etapa + 1} de {ETAPAS.length}
        </span>
      </div>

      <ol className="relative mb-7 grid grid-cols-3">
        <div className="absolute left-[16.6%] right-[16.6%] top-5 h-1 rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-brand transition-all duration-500"
            style={{ width: `${progresso}%` }}
          />
        </div>
        {ETAPAS.map((e, i) => {
          const Icone = e.icone;
          const feito = i < etapa;
          return (
            <li key={e.titulo} className="relative flex flex-col items-center gap-1.5 text-center">
              <button
                type="button"
                disabled={i > etapa}
                onClick={() => i < etapa && setEtapa(i)}
                className={`grid size-10 place-items-center rounded-full border-2 transition-colors ${
                  i <= etapa
                    ? "border-brand bg-brand text-brand-foreground"
                    : "border-border bg-card text-muted-foreground"
                }`}
              >
                {feito ? <Check className="size-5" /> : <Icone className="size-5" />}
              </button>
              <span
                className={`text-xs font-bold ${i === etapa ? "text-foreground" : "text-muted-foreground"}`}
              >
                {e.titulo}
              </span>
              <span className="hidden text-[11px] text-muted-foreground sm:block">{e.sub}</span>
            </li>
          );
        })}
      </ol>

      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (etapa < 2) {
            avancar();
          } else {
            void enviar();
          }
        }}
        noValidate
        className="space-y-4"
      >
        {etapa === 0 && (
          <>
            <Cabecalho
              titulo="Seus dados de contato"
              sub="Preenchimento rápido e flexível para agilizar seu atendimento."
            />
            <Campo
              id="lead_nome"
              label="Nome e sobrenome"
              erro={erros["lead_nome"]}
              ok={val("lead_nome").trim().split(/\s+/).length >= 2 && !erros["lead_nome"]}
            >
              <input
                id="lead_nome"
                autoComplete="name"
                maxLength={80}
                value={val("lead_nome")}
                onChange={(e) => set("lead_nome", e.target.value.replace(/[^A-Za-zÀ-ÿ' ]/g, ""))}
                className={cls(erros["lead_nome"])}
                placeholder="Ex.: Carlos Lima"
              />
            </Campo>

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo
                id="lead_telefone"
                label="WhatsApp / Celular"
                erro={erros["lead_telefone"]}
                ok={telefoneValido(val("lead_telefone"))}
              >
                <input
                  id="lead_telefone"
                  type="tel"
                  inputMode="numeric"
                  value={val("lead_telefone")}
                  onChange={(e) => set("lead_telefone", mascaraTelefone(e.target.value))}
                  className={cls(erros["lead_telefone"])}
                  placeholder="(11) 98765-4321"
                />
              </Campo>
              <Campo
                id="lead_cpf"
                label="CPF"
                erro={erros["lead_cpf"]}
                ok={cpfValido(val("lead_cpf"))}
              >
                <input
                  id="lead_cpf"
                  inputMode="numeric"
                  value={val("lead_cpf")}
                  onChange={(e) => set("lead_cpf", mascaraCPF(e.target.value))}
                  className={cls(erros["lead_cpf"])}
                  placeholder="000.000.000-00"
                />
              </Campo>
            </div>

            <Campo id="lead_email" label="E-mail" erro={erros["lead_email"]}>
              <input
                id="lead_email"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={255}
                value={val("lead_email")}
                onChange={(e) => set("lead_email", e.target.value.replace(/\s/g, ""))}
                className={cls(erros["lead_email"])}
                placeholder="nome@email.com"
              />
            </Campo>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={temConsultor}
                onChange={(e) => setTemConsultor(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>Fui atendido por um consultor / tenho código de matrícula</span>
            </label>

            {temConsultor && (
              <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-3.5">
                <Campo
                  id="atendente_nome"
                  label="Nome do consultor"
                  erro={erros["atendente_nome"]}
                  ok={
                    val("atendente_nome").trim().split(/\s+/).length >= 2 &&
                    !erros["atendente_nome"]
                  }
                >
                  <input
                    id="atendente_nome"
                    maxLength={80}
                    value={val("atendente_nome")}
                    onChange={(e) =>
                      set("atendente_nome", e.target.value.replace(/[^A-Za-zÀ-ÿ' ]/g, ""))
                    }
                    className={cls(erros["atendente_nome"])}
                    placeholder="Ex.: Ana Souza"
                  />
                </Campo>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo
                    id="atendente_matricula"
                    label="Matrícula"
                    erro={erros["atendente_matricula"]}
                    dica="4 a 12 caracteres (opcional)"
                    ok={/^[A-Za-z0-9]{4,12}$/.test(val("atendente_matricula"))}
                  >
                    <input
                      id="atendente_matricula"
                      maxLength={12}
                      value={val("atendente_matricula")}
                      onChange={(e) =>
                        set(
                          "atendente_matricula",
                          e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
                        )
                      }
                      className={cls(erros["atendente_matricula"])}
                      placeholder="AT1234"
                    />
                  </Campo>
                  <Campo
                    id="atendente_telefone"
                    label="WhatsApp do consultor"
                    erro={erros["atendente_telefone"]}
                    ok={telefoneValido(val("atendente_telefone"))}
                  >
                    <input
                      id="atendente_telefone"
                      type="tel"
                      inputMode="numeric"
                      value={val("atendente_telefone")}
                      onChange={(e) => set("atendente_telefone", mascaraTelefone(e.target.value))}
                      className={cls(erros["atendente_telefone"])}
                      placeholder="(11) 98765-4321"
                    />
                  </Campo>
                </div>
              </div>
            )}
          </>
        )}

        {etapa === 1 && (
          <>
            <Cabecalho
              titulo="Dados da loja"
              sub="Digite o CEP para preencher cidade e estado automaticamente."
            />
            <Campo
              id="loja_nome"
              label="Nome da loja"
              erro={erros["loja_nome"]}
              ok={val("loja_nome").trim().length >= 2}
            >
              <input
                id="loja_nome"
                maxLength={100}
                value={val("loja_nome")}
                onChange={(e) => set("loja_nome", e.target.value)}
                className={cls(erros["loja_nome"])}
                placeholder="Ex.: Mercadinho Central"
              />
            </Campo>
            <Campo
              id="loja_cnpj"
              label="CNPJ"
              erro={erros["loja_cnpj"]}
              ok={cnpjValido(val("loja_cnpj"))}
            >
              <input
                id="loja_cnpj"
                inputMode="numeric"
                value={val("loja_cnpj")}
                onChange={(e) => set("loja_cnpj", mascaraCNPJ(e.target.value))}
                className={cls(erros["loja_cnpj"])}
                placeholder="00.000.000/0000-00"
              />
            </Campo>
            <div className="grid grid-cols-3 gap-3">
              <Campo
                id="loja_cep"
                label="CEP"
                erro={erros["loja_cep"]}
                dica={buscandoCep ? "Buscando..." : undefined}
                ok={soDigitos(val("loja_cep")).length === 8 && !buscandoCep}
              >
                <input
                  id="loja_cep"
                  inputMode="numeric"
                  value={val("loja_cep")}
                  onChange={(e) => void buscarCepAutomatico(mascaraCEP(e.target.value))}
                  className={cls(erros["loja_cep"])}
                  placeholder="00000-000"
                />
              </Campo>
              <Campo id="loja_cidade" label="Cidade" erro={erros["loja_cidade"]}>
                <input
                  id="loja_cidade"
                  maxLength={80}
                  value={val("loja_cidade")}
                  onChange={(e) =>
                    set("loja_cidade", e.target.value.replace(/[^A-Za-zÀ-ÿ' -]/g, ""))
                  }
                  className={cls(erros["loja_cidade"])}
                  placeholder="Campinas"
                />
              </Campo>
              <Campo id="loja_uf" label="UF" erro={erros["loja_uf"]}>
                <select
                  id="loja_uf"
                  value={val("loja_uf")}
                  onChange={(e) => set("loja_uf", e.target.value)}
                  className={cls(erros["loja_uf"])}
                >
                  <option value="">UF</option>
                  {UFS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </Campo>
            </div>
            {cepInfo && <p className="text-xs font-medium text-success">✓ {cepInfo}</p>}

            <OpcoesCards
              nome="loja_perfil"
              label="Objetivo principal da loja"
              opcoes={PERFIS}
              valor={val("loja_perfil")}
              onChange={(v) => set("loja_perfil", v)}
              erro={erros["loja_perfil"]}
            />
          </>
        )}

        {etapa === 2 && (
          <>
            <Cabecalho
              titulo="Modalidade e confirmação"
              sub="Escolha como sua loja deseja operar e finalize o envio."
            />

            <OpcoesCards
              nome="lead_interesse"
              label="Serviço de interesse"
              opcoes={INTERESSES}
              valor={val("lead_interesse")}
              onChange={(v) => set("lead_interesse", v)}
              erro={erros["lead_interesse"]}
            />

            <Campo
              id="lead_observacoes"
              label="Observações (opcional)"
              erro={erros["lead_observacoes"]}
              dica={`${val("lead_observacoes").length}/500`}
            >
              <textarea
                id="lead_observacoes"
                rows={2}
                maxLength={500}
                value={val("lead_observacoes")}
                onChange={(e) => set("lead_observacoes", e.target.value)}
                className={cls(erros["lead_observacoes"])}
                placeholder="Horário de funcionamento, espaço disponível..."
              />
            </Campo>

            <div className="rounded-2xl bg-muted/70 p-3.5 text-xs text-muted-foreground">
              <strong className="text-foreground">Resumo rápido:</strong> {val("lead_nome")} ·{" "}
              {val("loja_nome")} ({val("loja_cidade")}/{val("loja_uf")})
            </div>

            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={dados["consentimento"] === true}
                onChange={(e) => set("consentimento", e.target.checked)}
                className="mt-1 size-5 accent-primary"
              />
              <span>
                O responsável autoriza o uso dos dados para contato sobre a parceria (LGPD).
              </span>
            </label>
            {erros["consentimento"] && (
              <p className="text-sm text-destructive">{erros["consentimento"]}</p>
            )}
            {falha && (
              <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{falha}</p>
            )}
          </>
        )}

        <div className="flex gap-3 pt-2">
          {etapa > 0 && (
            <button
              type="button"
              onClick={() => setEtapa((e) => e - 1)}
              className="flex items-center justify-center gap-1 rounded-xl border border-border px-4 py-3.5 font-semibold"
            >
              <ChevronLeft className="size-5" /> Voltar
            </button>
          )}
          <button
            type="submit"
            disabled={enviando}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3.5 font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition active:scale-[0.98] disabled:opacity-60"
          >
            {enviando ? (
              <>
                <Loader2 className="size-5 animate-spin" /> Concluindo...
              </>
            ) : etapa < 2 ? (
              <>
                Continuar <ChevronRight className="size-5" />
              </>
            ) : etapa3Modo === "whatsapp" && whatsappConfigurado ? (
              <>
                <MessageCircle className="size-5" /> Concluir e ir para o WhatsApp
              </>
            ) : (
              "Concluir cadastro"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

const cls = (erro?: string) =>
  `w-full rounded-xl border bg-background px-4 py-2.5 text-base outline-hidden transition focus:ring-3 focus:ring-primary/25 ${
    erro ? "border-destructive" : "border-input focus:border-primary"
  }`;

function Cabecalho({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <div className="mb-1">
      <h3 className="text-xl font-bold">{titulo}</h3>
      <p className="text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}

function Campo({
  id,
  label,
  erro,
  dica,
  ok,
  children,
}: {
  id: string;
  label: string;
  erro?: string | undefined;
  dica?: ReactNode;
  ok?: boolean | undefined;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="truncate text-sm font-semibold">
          {label}
        </label>
        {ok && <Check className="size-4 shrink-0 text-success" />}
      </div>
      {children}
      {dica && <div className="text-[11px] text-muted-foreground">{dica}</div>}
      {erro && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

function OpcoesCards({
  nome,
  label,
  opcoes,
  valor,
  onChange,
  erro,
}: {
  nome: string;
  label: string;
  opcoes: Record<string, { titulo: string; desc: string }>;
  valor: string;
  onChange: (v: string) => void;
  erro?: string | undefined;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid gap-2">
        {Object.entries(opcoes).map(([k, info]) => (
          <label
            key={k}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition ${
              valor === k ? "border-brand bg-brand/15" : "border-border hover:border-brand/50"
            }`}
          >
            <input
              type="radio"
              name={nome}
              value={k}
              checked={valor === k}
              onChange={() => onChange(k)}
              className="size-4 accent-primary"
            />
            <div>
              <div className="text-sm font-bold">{info.titulo}</div>
              <div className="text-xs text-muted-foreground">{info.desc}</div>
            </div>
          </label>
        ))}
      </div>
      {erro && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {erro}
        </p>
      )}
    </fieldset>
  );
}
