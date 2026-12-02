import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { soDigitos, type CadastroInput } from "@/lib/validacoes";
import { isValidThemeId, type BrandThemeId } from "@/lib/themes";
import {
  detectStorageMode,
  remoteGetJson,
  remoteSetJson,
  type StorageMode,
} from "./remote-kv.server";

export type CadastroStatus = "pendente" | "em_analise" | "aprovado" | "rejeitado";

export interface HistoricoAcao {
  id: string;
  acao: string;
  deStatus: CadastroStatus | null;
  paraStatus: CadastroStatus;
  autor: string;
  nota?: string;
  em: string;
}

export interface CadastroRecord {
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
  consentimento: true;
  destinoEtapa3?: Etapa3Modo;
  historico: HistoricoAcao[];
}

export interface VisitaRecord {
  id: string;
  sessionId: string;
  entradaEm: string;
  saidaEm: string | null;
  duracaoSegundos: number;
  rota: string;
  device: string;
  referrer: string;
  ipHash: string;
  converteu: boolean;
}

export interface DraftLeadRecord {
  sessionId: string;
  etapa: number;
  lead_nome: string;
  lead_telefone: string;
  lead_email: string;
  loja_nome: string;
  loja_cidade: string;
  loja_uf: string;
  lead_interesse: string;
  ipHash: string;
  atualizadoEm: string;
}

export type ClickEventType =
  | "cta_header"
  | "cta_hero"
  | "etapa_1_avancar"
  | "etapa_2_avancar"
  | "cadastro_enviado"
  | "whatsapp_click"
  | "suporte_click";

export interface ClickEvent {
  id: string;
  evento: ClickEventType;
  sessionId: string;
  rota: string;
  device: string;
  em: string;
}

export interface SecurityEvent {
  id: string;
  tipo:
    "rate_limit" | "scanner_bot" | "path_probe" | "auth_fail" | "csrf_origin" | "devtools_client";
  severidade: "baixa" | "media" | "alta" | "critica";
  ipHash: string;
  rota: string;
  detalhe: string;
  bloqueado: boolean;
  em: string;
}

export type Etapa3Modo = "whatsapp" | "agente_contato";

export interface SystemConfig {
  etapa3Modo: Etapa3Modo;
  whatsappNumero: string;
  siteTitle: string;
  siteDescription: string;
  logoFile: string;
  faviconFile: string;
  heroFile?: string;
  operacaoFile?: string;
  fachadaFile?: string;
  themeId?: BrandThemeId;
  whatsappMensagemTemplate?: string;
  mensagemAtendimento?: string;
  atualizadoEm: string;
}

export interface AccessKeyRecord {
  id: string;
  label: string;
  keyHash: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
  ativa: boolean;
}

export interface BrandAssetEntry {
  base64: string;
  mime: string;
}

export type BrandAssetSlot = "logo" | "favicon" | "hero" | "operacao" | "fachada";

interface DatabaseState {
  cadastros: CadastroRecord[];
  visitas: VisitaRecord[];
  drafts: DraftLeadRecord[];
  clicks: ClickEvent[];
  segurancaLogs: SecurityEvent[];
  resumosEnviados: string[];
  accessKeys: AccessKeyRecord[];
  config: SystemConfig;
  brandAssets?: Partial<Record<BrandAssetSlot, BrandAssetEntry>>;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "ponto-parceiro-db.json");
const TMP_DATA_DIR = path.join(os.tmpdir(), "ponto-parceiro-data");
const TMP_DB_FILE = path.join(TMP_DATA_DIR, "ponto-parceiro-db.json");

function defaultConfig(): SystemConfig {
  return {
    etapa3Modo: "agente_contato",
    whatsappNumero: "",
    siteTitle: "Ponto de Coleta — Atendimento Online e Suporte",
    siteDescription:
      "Central de atendimento online, suporte dedicado e cadastro rápido para Pontos de Coleta parceiros.",
    logoFile: "logo.png",
    faviconFile: "favicon.png",
    themeId: "ml-express",
    whatsappMensagemTemplate:
      "Olá! Acabei de concluir meu cadastro como Ponto de Coleta.\nProtocolo: {protocolo}\nLoja: {loja} ({cidade}/{uf})\nResponsável: {lead}",
    mensagemAtendimento:
      "Recebemos sua solicitação! Um agente da nossa equipe de atendimento online entrará em contato em breve pelo WhatsApp informado.",
    atualizadoEm: new Date().toISOString(),
  };
}

function emptyState(): DatabaseState {
  return {
    cadastros: [],
    visitas: [],
    drafts: [],
    clicks: [],
    segurancaLogs: [],
    resumosEnviados: [],
    accessKeys: [],
    config: defaultConfig(),
    brandAssets: {},
  };
}

let cachedState: DatabaseState | null = null;
let lastLoadedMtime = 0;
let lastRemoteHydrateMs = 0;
let pendingRemoteSync: Promise<boolean> | null = null;
let testMode = false;

function normalizeParsedState(parsed: Partial<DatabaseState>): DatabaseState {
  return {
    cadastros: Array.isArray(parsed.cadastros) ? parsed.cadastros : [],
    visitas: Array.isArray(parsed.visitas) ? parsed.visitas : [],
    drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
    clicks: Array.isArray(parsed.clicks) ? parsed.clicks : [],
    segurancaLogs: Array.isArray(parsed.segurancaLogs) ? parsed.segurancaLogs : [],
    resumosEnviados: Array.isArray(parsed.resumosEnviados) ? parsed.resumosEnviados : [],
    accessKeys: Array.isArray(parsed.accessKeys) ? parsed.accessKeys : [],
    brandAssets:
      parsed.brandAssets && typeof parsed.brandAssets === "object" ? parsed.brandAssets : {},
    config: parsed.config?.etapa3Modo
      ? {
          ...defaultConfig(),
          etapa3Modo: parsed.config.etapa3Modo === "whatsapp" ? "whatsapp" : "agente_contato",
          whatsappNumero:
            typeof parsed.config.whatsappNumero === "string" ? parsed.config.whatsappNumero : "",
          ...(typeof parsed.config.siteTitle === "string" && parsed.config.siteTitle
            ? { siteTitle: parsed.config.siteTitle }
            : {}),
          ...(typeof parsed.config.siteDescription === "string" && parsed.config.siteDescription
            ? { siteDescription: parsed.config.siteDescription }
            : {}),
          ...(typeof parsed.config.logoFile === "string" && parsed.config.logoFile
            ? { logoFile: parsed.config.logoFile }
            : {}),
          ...(typeof parsed.config.faviconFile === "string" && parsed.config.faviconFile
            ? { faviconFile: parsed.config.faviconFile }
            : {}),
          ...(typeof parsed.config.heroFile === "string" && parsed.config.heroFile
            ? { heroFile: parsed.config.heroFile }
            : {}),
          ...(typeof parsed.config.operacaoFile === "string" && parsed.config.operacaoFile
            ? { operacaoFile: parsed.config.operacaoFile }
            : {}),
          ...(typeof parsed.config.fachadaFile === "string" && parsed.config.fachadaFile
            ? { fachadaFile: parsed.config.fachadaFile }
            : {}),
          ...(isValidThemeId(parsed.config.themeId) ? { themeId: parsed.config.themeId } : {}),
          ...(typeof parsed.config.whatsappMensagemTemplate === "string" &&
          parsed.config.whatsappMensagemTemplate
            ? { whatsappMensagemTemplate: parsed.config.whatsappMensagemTemplate }
            : {}),
          ...(typeof parsed.config.mensagemAtendimento === "string" &&
          parsed.config.mensagemAtendimento
            ? { mensagemAtendimento: parsed.config.mensagemAtendimento }
            : {}),
          atualizadoEm: parsed.config.atualizadoEm ?? new Date().toISOString(),
        }
      : defaultConfig(),
  };
}

function resolveReadableDbFile(): { file: string; mtimeMs: number } | null {
  let best: { file: string; mtimeMs: number } | null = null;
  for (const file of [TMP_DB_FILE, DB_FILE]) {
    try {
      if (fs.existsSync(file)) {
        const st = fs.statSync(file);
        if (!best || st.mtimeMs > best.mtimeMs) {
          best = { file, mtimeMs: st.mtimeMs };
        }
      }
    } catch {
      // ignora erro de leitura
    }
  }
  return best;
}

function loadState(): DatabaseState {
  if (testMode && cachedState) return cachedState;
  const found = testMode ? null : resolveReadableDbFile();
  if (cachedState && (!found || found.mtimeMs <= lastLoadedMtime)) {
    return cachedState;
  }
  try {
    if (found) {
      const raw = fs.readFileSync(found.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      lastLoadedMtime = found.mtimeMs;
      cachedState = normalizeParsedState(parsed);
      return cachedState;
    }
  } catch (err) {
    console.error("[Store] Erro ao carregar banco local, iniciando limpo:", err);
  }
  cachedState = emptyState();
  return cachedState;
}

function saveState(state: DatabaseState): void {
  cachedState = state;
  if (testMode) return;
  const storage = detectStorageMode();
  if (storage.mode === "postgres" || storage.mode === "redis" || storage.mode === "supabase") {
    pendingRemoteSync = remoteSetJson("ponto_parceiro_state", state);
    lastRemoteHydrateMs = Date.now();
  }
  const jsonText = JSON.stringify(state, null, 2);
  for (const [dir, file] of [
    [DATA_DIR, DB_FILE],
    [TMP_DATA_DIR, TMP_DB_FILE],
  ] as const) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, jsonText, "utf8");
      fs.renameSync(tmp, file);
      lastLoadedMtime = fs.statSync(file).mtimeMs;
      return;
    } catch {
      // Tenta próximo diretório gravável (ex.: /tmp na Vercel)
    }
  }
}

export function getStorageInfo(): { mode: StorageMode; persistent: boolean } {
  return detectStorageMode();
}

export async function ensureStoreHydrated(force = false): Promise<void> {
  if (testMode) return;
  const storage = detectStorageMode();
  if (storage.mode !== "postgres" && storage.mode !== "redis" && storage.mode !== "supabase") {
    return;
  }
  const now = Date.now();
  if (!force && cachedState && now - lastRemoteHydrateMs < 1500) {
    return;
  }
  const remote = await remoteGetJson<Partial<DatabaseState>>("ponto_parceiro_state");
  lastRemoteHydrateMs = Date.now();
  if (remote) {
    cachedState = normalizeParsedState(remote);
  }
}

export async function flushStore(): Promise<void> {
  if (testMode || !pendingRemoteSync) return;
  try {
    await pendingRemoteSync;
  } finally {
    pendingRemoteSync = null;
  }
}

export function getBrandAssetFromStore(slot: BrandAssetSlot): BrandAssetEntry | null {
  const state = loadState();
  return state.brandAssets?.[slot] ?? null;
}

export function setBrandAssetInStore(slot: BrandAssetSlot, base64: string, mime: string): void {
  const state = loadState();
  state.brandAssets = {
    ...(state.brandAssets ?? {}),
    [slot]: { base64, mime },
  };
  saveState(state);
}

export function resetStoreForTests(): void {
  testMode = true;
  lastLoadedMtime = 0;
  lastRemoteHydrateMs = 0;
  pendingRemoteSync = null;
  cachedState = emptyState();
}

function gerarProtocolo(): string {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = String(agora.getMonth() + 1).padStart(2, "0");
  const d = String(agora.getDate()).padStart(2, "0");
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `PP-${y}${m}${d}-${rand}`;
}

export function createCadastro(
  input: CadastroInput,
  origemIpHash: string,
  destinoEtapa3?: Etapa3Modo,
): CadastroRecord {
  const state = loadState();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const protocolo = gerarProtocolo();

  const record: CadastroRecord = {
    id,
    protocolo,
    status: "pendente",
    criadoEm: now,
    atualizadoEm: now,
    origemIpHash,
    atendente_nome: input.atendente_nome.trim(),
    atendente_matricula: input.atendente_matricula.trim().toUpperCase(),
    atendente_telefone: soDigitos(input.atendente_telefone),
    loja_nome: input.loja_nome.trim(),
    loja_cnpj: soDigitos(input.loja_cnpj),
    loja_cep: soDigitos(input.loja_cep),
    loja_cidade: input.loja_cidade.trim(),
    loja_uf: input.loja_uf,
    loja_perfil: input.loja_perfil,
    lead_nome: input.lead_nome.trim(),
    lead_cpf: soDigitos(input.lead_cpf),
    lead_email: input.lead_email.trim().toLowerCase(),
    lead_telefone: soDigitos(input.lead_telefone),
    lead_interesse: input.lead_interesse,
    lead_observacoes: input.lead_observacoes?.trim() || null,
    consentimento: true,
    ...(destinoEtapa3 ? { destinoEtapa3 } : {}),
    historico: [
      {
        id: crypto.randomUUID(),
        acao: "Cadastro concluído no site",
        deStatus: null,
        paraStatus: "pendente",
        autor: `Atendente ${input.atendente_matricula.trim().toUpperCase()}`,
        em: now,
      },
    ],
  };

  state.cadastros.unshift(record);
  saveState(state);
  return record;
}

export function getCadastroById(idOrProtocolo: string): CadastroRecord | undefined {
  const state = loadState();
  return state.cadastros.find(
    (c) => c.id === idOrProtocolo || c.protocolo.toUpperCase() === idOrProtocolo.toUpperCase(),
  );
}

export function updateCadastroStatus(
  idOrProtocolo: string,
  paraStatus: CadastroStatus,
  autor: string,
  nota?: string,
): CadastroRecord | null {
  const state = loadState();
  const idx = state.cadastros.findIndex(
    (c) => c.id === idOrProtocolo || c.protocolo.toUpperCase() === idOrProtocolo.toUpperCase(),
  );
  if (idx === -1) return null;

  const current = state.cadastros[idx]!;
  const now = new Date().toISOString();
  const labels: Record<CadastroStatus, string> = {
    pendente: "Retornado para Pendente",
    em_analise: "Movido para Em Análise",
    aprovado: "Cadastro Aprovado",
    rejeitado: "Cadastro Rejeitado",
  };

  const entry: HistoricoAcao = {
    id: crypto.randomUUID(),
    acao: labels[paraStatus],
    deStatus: current.status,
    paraStatus,
    autor,
    em: now,
    ...(nota ? { nota } : {}),
  };

  const updated: CadastroRecord = {
    ...current,
    status: paraStatus,
    atualizadoEm: now,
    historico: [entry, ...current.historico],
  };

  state.cadastros[idx] = updated;
  saveState(state);
  return updated;
}

export function listCadastros(opts?: {
  status?: CadastroStatus | "all";
  page?: number;
  limit?: number;
  search?: string;
}): { items: CadastroRecord[]; total: number; page: number; totalPages: number } {
  const state = loadState();
  let items = state.cadastros;

  if (opts?.status && opts.status !== "all") {
    items = items.filter((c) => c.status === opts.status);
  }

  if (opts?.search) {
    const q = opts.search.trim().toLowerCase();
    items = items.filter(
      (c) =>
        c.protocolo.toLowerCase().includes(q) ||
        c.loja_nome.toLowerCase().includes(q) ||
        c.lead_nome.toLowerCase().includes(q) ||
        c.loja_cidade.toLowerCase().includes(q) ||
        c.atendente_matricula.toLowerCase().includes(q),
    );
  }

  const limit = Math.max(1, Math.min(50, opts?.limit ?? 10));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, opts?.page ?? 1));
  const start = (page - 1) * limit;

  return {
    items: items.slice(start, start + limit),
    total,
    page,
    totalPages,
  };
}

export function recordEntry(params: {
  sessionId: string;
  rota: string;
  device: string;
  referrer: string;
  ipHash: string;
}): VisitaRecord {
  const state = loadState();
  const existing = state.visitas.find((v) => v.sessionId === params.sessionId && !v.saidaEm);
  if (existing) return existing;

  const visita: VisitaRecord = {
    id: crypto.randomUUID(),
    sessionId: params.sessionId,
    entradaEm: new Date().toISOString(),
    saidaEm: null,
    duracaoSegundos: 0,
    rota: params.rota.slice(0, 120),
    device: params.device.slice(0, 40),
    referrer: params.referrer.slice(0, 200),
    ipHash: params.ipHash,
    converteu: false,
  };

  state.visitas.unshift(visita);
  if (state.visitas.length > 5000) {
    state.visitas = state.visitas.slice(0, 5000);
  }
  saveState(state);
  return visita;
}

export function recordExit(params: {
  sessionId: string;
  duracaoSegundos?: number;
  converteu?: boolean;
}): VisitaRecord | null {
  const state = loadState();
  const idx = state.visitas.findIndex((v) => v.sessionId === params.sessionId);
  if (idx === -1) return null;

  const current = state.visitas[idx]!;
  const now = new Date();
  const computedDuration = Math.max(
    0,
    Math.round((now.getTime() - new Date(current.entradaEm).getTime()) / 1000),
  );

  const updated: VisitaRecord = {
    ...current,
    saidaEm: now.toISOString(),
    duracaoSegundos: params.duracaoSegundos ?? computedDuration,
    converteu: params.converteu ?? current.converteu,
  };

  state.visitas[idx] = updated;
  saveState(state);
  return updated;
}

export function listRecentVisitas(limit = 20): VisitaRecord[] {
  const state = loadState();
  return state.visitas.slice(0, limit);
}

export function upsertDraftLead(draft: Omit<DraftLeadRecord, "atualizadoEm">): DraftLeadRecord {
  const state = loadState();
  const now = new Date().toISOString();
  const entry: DraftLeadRecord = { ...draft, atualizadoEm: now };
  const idx = state.drafts.findIndex((d) => d.sessionId === draft.sessionId);
  if (idx !== -1) {
    state.drafts[idx] = entry;
  } else {
    state.drafts.unshift(entry);
  }
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  state.drafts = state.drafts
    .filter((d) => new Date(d.atualizadoEm).getTime() >= cutoff)
    .slice(0, 100);
  saveState(state);
  return entry;
}

export function removeDraftLead(sessionId: string): void {
  if (!sessionId) return;
  const state = loadState();
  const next = state.drafts.filter((d) => d.sessionId !== sessionId);
  if (next.length !== state.drafts.length) {
    state.drafts = next;
    saveState(state);
  }
}

export function listActiveDrafts(limit = 20): DraftLeadRecord[] {
  const state = loadState();
  const cutoff = Date.now() - 30 * 60 * 1000;
  return state.drafts.filter((d) => new Date(d.atualizadoEm).getTime() >= cutoff).slice(0, limit);
}

export function recordClickEvent(params: {
  evento: ClickEventType;
  sessionId: string;
  rota: string;
  device: string;
}): ClickEvent {
  const state = loadState();
  const entry: ClickEvent = {
    id: crypto.randomUUID(),
    evento: params.evento,
    sessionId: params.sessionId.slice(0, 64),
    rota: params.rota.slice(0, 100),
    device: params.device.slice(0, 30),
    em: new Date().toISOString(),
  };
  state.clicks.unshift(entry);
  if (state.clicks.length > 5000) {
    state.clicks = state.clicks.slice(0, 5000);
  }
  saveState(state);
  return entry;
}

export interface DailySummary {
  data: string;
  entradas: number;
  saidas: number;
  ativosAgora: number;
  tempoMedioSegundos: number;
  cadastrosHoje: number;
  taxaConversao: number;
  cliquesHoje: number;
  totalCliques: number;
  taxaCliqueConversao: number;
  cliquesPorEvento: Record<ClickEventType, number>;
  porStatus: Record<CadastroStatus, number>;
  totalGeralCadastros: number;
  topUFs: Array<{ uf: string; total: number }>;
  porInteresse: Record<string, number>;
}

export function getDailySummary(dateStr?: string): DailySummary {
  const state = loadState();
  const targetDate = dateStr ?? new Date().toISOString().slice(0, 10);

  const visitasDia = state.visitas.filter((v) => v.entradaEm.startsWith(targetDate));
  const saidasDia = visitasDia.filter((v) => v.saidaEm !== null);
  const ativosAgora = visitasDia.filter((v) => v.saidaEm === null).length;

  const totalDuracao = saidasDia.reduce((acc, v) => acc + v.duracaoSegundos, 0);
  const tempoMedioSegundos = saidasDia.length > 0 ? Math.round(totalDuracao / saidasDia.length) : 0;

  const cadastrosDia = state.cadastros.filter((c) => c.criadoEm.startsWith(targetDate));
  const entradas = visitasDia.length;
  const cadastrosHoje = cadastrosDia.length;
  const taxaConversao = entradas > 0 ? Number(((cadastrosHoje / entradas) * 100).toFixed(1)) : 0;

  const porStatus: Record<CadastroStatus, number> = {
    pendente: 0,
    em_analise: 0,
    aprovado: 0,
    rejeitado: 0,
  };
  const ufMap = new Map<string, number>();
  const porInteresse: Record<string, number> = { balcao: 0, sacas: 0, domicilio: 0 };

  for (const c of state.cadastros) {
    porStatus[c.status] += 1;
    ufMap.set(c.loja_uf, (ufMap.get(c.loja_uf) ?? 0) + 1);
    porInteresse[c.lead_interesse] = (porInteresse[c.lead_interesse] ?? 0) + 1;
  }

  const topUFs = [...ufMap.entries()]
    .map(([uf, total]) => ({ uf, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  const clicksDia = state.clicks.filter((c) => c.em.startsWith(targetDate));
  const cliquesPorEvento: Record<ClickEventType, number> = {
    cta_header: 0,
    cta_hero: 0,
    etapa_1_avancar: 0,
    etapa_2_avancar: 0,
    cadastro_enviado: 0,
    whatsapp_click: 0,
    suporte_click: 0,
  };
  for (const ck of state.clicks) {
    if (ck.evento in cliquesPorEvento) {
      cliquesPorEvento[ck.evento] += 1;
    }
  }
  const cliquesCtaDia = clicksDia.filter(
    (c) => c.evento === "cta_hero" || c.evento === "cta_header",
  ).length;
  const taxaCliqueConversao =
    cliquesCtaDia > 0 ? Number(((cadastrosHoje / cliquesCtaDia) * 100).toFixed(1)) : taxaConversao;

  return {
    data: targetDate,
    entradas,
    saidas: saidasDia.length,
    ativosAgora,
    tempoMedioSegundos,
    cadastrosHoje,
    taxaConversao,
    cliquesHoje: clicksDia.length,
    totalCliques: state.clicks.length,
    taxaCliqueConversao,
    cliquesPorEvento,
    porStatus,
    totalGeralCadastros: state.cadastros.length,
    topUFs,
    porInteresse,
  };
}

export function recordSecurityEvent(event: Omit<SecurityEvent, "id" | "em">): SecurityEvent {
  const state = loadState();
  const entry: SecurityEvent = {
    ...event,
    id: crypto.randomUUID(),
    em: new Date().toISOString(),
  };
  state.segurancaLogs.unshift(entry);
  if (state.segurancaLogs.length > 1000) {
    state.segurancaLogs = state.segurancaLogs.slice(0, 1000);
  }
  saveState(state);
  return entry;
}

export function getSecurityStats(limit = 15): {
  totalEventos: number;
  totalBloqueados: number;
  ultimas24h: number;
  recentes: SecurityEvent[];
} {
  const state = loadState();
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return {
    totalEventos: state.segurancaLogs.length,
    totalBloqueados: state.segurancaLogs.filter((e) => e.bloqueado).length,
    ultimas24h: state.segurancaLogs.filter((e) => new Date(e.em).getTime() >= cutoff).length,
    recentes: state.segurancaLogs.slice(0, limit),
  };
}

export function getSystemConfig(): SystemConfig {
  return loadState().config;
}

export function updateSystemConfig(
  patch: Partial<
    Pick<
      SystemConfig,
      | "etapa3Modo"
      | "whatsappNumero"
      | "siteTitle"
      | "siteDescription"
      | "logoFile"
      | "faviconFile"
      | "heroFile"
      | "operacaoFile"
      | "fachadaFile"
      | "themeId"
      | "whatsappMensagemTemplate"
      | "mensagemAtendimento"
    >
  >,
): SystemConfig {
  const state = loadState();
  const next: SystemConfig = {
    etapa3Modo: patch.etapa3Modo ?? state.config.etapa3Modo,
    whatsappNumero:
      patch.whatsappNumero !== undefined
        ? soDigitos(patch.whatsappNumero)
        : state.config.whatsappNumero,
    siteTitle:
      patch.siteTitle !== undefined ? patch.siteTitle.trim().slice(0, 120) : state.config.siteTitle,
    siteDescription:
      patch.siteDescription !== undefined
        ? patch.siteDescription.trim().slice(0, 220)
        : state.config.siteDescription,
    logoFile: patch.logoFile !== undefined ? patch.logoFile : state.config.logoFile,
    faviconFile: patch.faviconFile !== undefined ? patch.faviconFile : state.config.faviconFile,
    ...(patch.heroFile !== undefined
      ? { heroFile: patch.heroFile }
      : state.config.heroFile
        ? { heroFile: state.config.heroFile }
        : {}),
    ...(patch.operacaoFile !== undefined
      ? { operacaoFile: patch.operacaoFile }
      : state.config.operacaoFile
        ? { operacaoFile: state.config.operacaoFile }
        : {}),
    ...(patch.fachadaFile !== undefined
      ? { fachadaFile: patch.fachadaFile }
      : state.config.fachadaFile
        ? { fachadaFile: state.config.fachadaFile }
        : {}),
    ...(patch.themeId !== undefined
      ? { themeId: patch.themeId }
      : state.config.themeId
        ? { themeId: state.config.themeId }
        : {}),
    ...(patch.whatsappMensagemTemplate !== undefined
      ? { whatsappMensagemTemplate: patch.whatsappMensagemTemplate.trim().slice(0, 600) }
      : state.config.whatsappMensagemTemplate
        ? { whatsappMensagemTemplate: state.config.whatsappMensagemTemplate }
        : {}),
    ...(patch.mensagemAtendimento !== undefined
      ? { mensagemAtendimento: patch.mensagemAtendimento.trim().slice(0, 400) }
      : state.config.mensagemAtendimento
        ? { mensagemAtendimento: state.config.mensagemAtendimento }
        : {}),
    atualizadoEm: new Date().toISOString(),
  };
  state.config = next;
  saveState(state);
  return next;
}

export function buildWhatsAppRedirectUrl(c: CadastroRecord): string | null {
  const cfg = getSystemConfig();
  if (cfg.etapa3Modo !== "whatsapp" || !cfg.whatsappNumero) return null;
  const digits = cfg.whatsappNumero.startsWith("55")
    ? cfg.whatsappNumero
    : `55${cfg.whatsappNumero}`;
  const template =
    cfg.whatsappMensagemTemplate ||
    "Olá! Acabei de concluir meu cadastro como Ponto de Coleta.\nProtocolo: {protocolo}\nLoja: {loja} ({cidade}/{uf})\nResponsável: {lead}";
  const msg = template
    .replace(/\{protocolo\}/gi, c.protocolo)
    .replace(/\{lead\}/gi, c.lead_nome)
    .replace(/\{loja\}/gi, c.loja_nome)
    .replace(/\{cidade\}/gi, c.loja_cidade)
    .replace(/\{uf\}/gi, c.loja_uf)
    .replace(/\{atendente\}/gi, c.atendente_nome)
    .replace(/\{matricula\}/gi, c.atendente_matricula);
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

function hashAccessKey(plain: string): string {
  return crypto.createHash("sha256").update(plain, "utf8").digest("hex");
}

export function createUniqueAccessKey(label: string): {
  record: Omit<AccessKeyRecord, "keyHash">;
  plainKey: string;
} {
  const state = loadState();
  const plainKey = `pc_${crypto.randomBytes(18).toString("base64url")}`;
  const full: AccessKeyRecord = {
    id: crypto.randomUUID(),
    label: label.trim().slice(0, 60) || "Chave Única",
    keyHash: hashAccessKey(plainKey),
    criadoEm: new Date().toISOString(),
    ultimoUsoEm: null,
    ativa: true,
  };
  state.accessKeys.unshift(full);
  saveState(state);
  const { keyHash: _ignored, ...record } = full;
  return { record, plainKey };
}

export function listAccessKeys(): Array<Omit<AccessKeyRecord, "keyHash">> {
  const state = loadState();
  return state.accessKeys.map(({ keyHash: _ignored, ...rest }) => rest);
}

export function revokeAccessKey(id: string): boolean {
  const state = loadState();
  const target = state.accessKeys.find((k) => k.id === id);
  if (!target) return false;
  target.ativa = false;
  saveState(state);
  return true;
}

export function verifyAndTouchUniqueAccessKey(provided: string): boolean {
  if (!provided) return false;
  const state = loadState();
  const providedBuf = Buffer.from(hashAccessKey(provided), "hex");
  for (const k of state.accessKeys) {
    if (!k.ativa) continue;
    const storedBuf = Buffer.from(k.keyHash, "hex");
    if (providedBuf.length === storedBuf.length && crypto.timingSafeEqual(providedBuf, storedBuf)) {
      k.ultimoUsoEm = new Date().toISOString();
      saveState(state);
      return true;
    }
  }
  return false;
}
