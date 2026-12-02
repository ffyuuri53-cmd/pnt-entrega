import {
  getCadastroById,
  getDailySummary,
  getSecurityStats,
  getSystemConfig,
  listCadastros,
  listRecentVisitas,
  updateCadastroStatus,
  updateSystemConfig,
  type CadastroRecord,
  type CadastroStatus,
  type SecurityEvent,
  type VisitaRecord,
} from "./store.server";
import { mascaraCEP, mascaraCNPJ, mascaraCPF, mascaraTelefone, soDigitos } from "@/lib/validacoes";
import {
  captureMobileSiteScreenshot,
  generateAiTitleAndDescription,
  saveBrandAsset,
} from "./brand.server";

type PendingInputMode =
  | { kind: "whatsapp"; panelMsgId: number }
  | { kind: "site_title"; panelMsgId: number }
  | { kind: "site_desc"; panelMsgId: number }
  | { kind: "logo"; panelMsgId: number }
  | { kind: "favicon"; panelMsgId: number };

const pendingInputByChat = new Map<string, PendingInputMode>();
const pendingAiCopyByChat = new Map<string, { title: string; description: string }>();

type InlineButton = { text: string; callback_data: string };
type InlineKeyboard = InlineButton[][];

export interface TelegramChatInfo {
  id: number | string;
  type?: string;
  title?: string;
  username?: string;
}

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id: number;
    chat: TelegramChatInfo;
    from?: { id: number; username?: string; first_name?: string };
    forward_from_chat?: TelegramChatInfo;
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; file_size?: number }>;
    document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  };
  channel_post?: {
    message_id: number;
    chat: TelegramChatInfo;
    text?: string;
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    message?: { message_id: number; chat: TelegramChatInfo };
    data?: string;
  };
}

function getBotToken(): string | undefined {
  return process.env["TELEGRAM_BOT_TOKEN"]?.trim() || undefined;
}

function getAdminChatId(): string | undefined {
  return process.env["TELEGRAM_CHAT_ID"]?.trim() || undefined;
}

export function isTelegramConfigured(): boolean {
  return Boolean(getBotToken() && getAdminChatId());
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const STATUS_BADGE: Record<CadastroStatus, string> = {
  pendente: "🟡 Pendente",
  em_analise: "🔵 Em Análise",
  aprovado: "🟢 Aprovado",
  rejeitado: "🔴 Rejeitado",
};

const INTERESSE_LABEL: Record<string, string> = {
  balcao: "Entregar no balcão",
  sacas: "Repassar sacas",
  domicilio: "Distribuir a domicílio",
};

const PERFIL_LABEL: Record<string, string> = {
  loja: "Aumentar visitas e ganhos",
  logistica: "Gerenciar logística própria",
};

function formatHoraBR(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

async function downloadTelegramFile(
  fileId: string,
): Promise<{ bytes: Uint8Array; ext: string } | null> {
  const token = getBotToken();
  if (!token) return null;
  try {
    const metaRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
    );
    if (!metaRes.ok) return null;
    const meta = (await metaRes.json()) as { ok?: boolean; result?: { file_path?: string } };
    const filePath = meta.result?.file_path;
    if (!meta.ok || !filePath) return null;

    const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!fileRes.ok) return null;
    const buf = new Uint8Array(await fileRes.arrayBuffer());
    const ext = filePath.split(".").pop()?.toLowerCase() ?? "png";
    return { bytes: buf, ext };
  } catch {
    return null;
  }
}

async function sendTelegramPhoto(
  chatId: string,
  bytes: Buffer,
  filename: string,
  caption: string,
  replyMarkup?: { inline_keyboard: InlineKeyboard },
): Promise<boolean> {
  const token = getBotToken();
  if (!token) return false;
  try {
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
    form.append("photo", new Blob([new Uint8Array(bytes)], { type: "image/png" }), filename);
    if (replyMarkup) {
      form.append("reply_markup", JSON.stringify(replyMarkup));
    }
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      body: form,
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function callTelegramApi(method: string, payload: Record<string, unknown>): Promise<boolean> {
  const token = getBotToken();
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`[Telegram] Erro em ${method}:`, res.status, text.slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[Telegram] Falha de rede em ${method}:`, err);
    return false;
  }
}

export function buildDashboardHome(): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const s = getDailySummary();
  const sec = getSecurityStats();
  const cfg = getSystemConfig();
  const modoLabel =
    cfg.etapa3Modo === "whatsapp"
      ? `📲 WhatsApp (${cfg.whatsappNumero ? mascaraTelefone(cfg.whatsappNumero.replace(/^55/, "")) : "não definido"})`
      : "👤 Agente entra em contato";

  const text = [
    `🟡 <b>PAINEL PRIVADO — PONTO PARCEIRO</b>`,
    `📅 <i>Atualizado em ${formatHoraBR(new Date().toISOString())}</i>`,
    ``,
    `📦 <b>Cadastros (${s.totalGeralCadastros} total)</b>`,
    `• 🟡 Pendentes: <b>${s.porStatus.pendente}</b>`,
    `• 🔵 Em Análise: <b>${s.porStatus.em_analise}</b>`,
    `• 🟢 Aprovados: <b>${s.porStatus.aprovado}</b>`,
    `• 🔴 Rejeitados: <b>${s.porStatus.rejeitado}</b>`,
    ``,
    `🚪 <b>Movimentação Hoje (${s.data})</b>`,
    `• Entradas: <b>${s.entradas}</b> | Saídas: <b>${s.saidas}</b> | Ativos: <b>${s.ativosAgora}</b>`,
    `• Cadastros hoje: <b>${s.cadastrosHoje}</b> (${s.taxaConversao}% conv.)`,
    ``,
    `⚙️ <b>Etapa 3 atual:</b> ${modoLabel}`,
    `🛡️ <b>Blindagem:</b> ${sec.totalBloqueados} bloqueios registrados`,
    ``,
    `👇 <i>Interaja usando apenas os botões abaixo:</i>`,
  ].join("\n");

  const reply_markup: { inline_keyboard: InlineKeyboard } = {
    inline_keyboard: [
      [
        { text: "📋 Cadastros (Histórico)", callback_data: "dash:cads:all:1" },
        { text: "📊 Resumo Diário", callback_data: "dash:summary" },
      ],
      [
        { text: "🚪 Entradas & Saídas", callback_data: "dash:traffic" },
        { text: "🛡️ Blindagem", callback_data: "dash:security" },
      ],
      [
        { text: "⚙️ Etapa 3 & WhatsApp", callback_data: "dash:config" },
        { text: "🎨 Aparência, IA & Print", callback_data: "dash:brand" },
      ],
      [
        { text: "🆔 ID do Chat/Grupo", callback_data: "dash:chatid" },
        { text: "🔄 Atualizar Painel", callback_data: "dash:home" },
      ],
    ],
  };

  return { text, reply_markup };
}

export function buildBrandView(): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const cfg = getSystemConfig();
  const text = [
    `🎨 <b>APARÊNCIA, IA & PREVIEW REAL</b>`,
    ``,
    `📌 <b>Título atual:</b> ${escapeHtml(cfg.siteTitle)}`,
    `📝 <b>Descrição atual:</b> <i>${escapeHtml(cfg.siteDescription)}</i>`,
    ``,
    `🖼️ <b>Logo:</b> ${cfg.logoFile ? `✅ Personalizada (${escapeHtml(cfg.logoFile)})` : "🟡 Padrão do sistema"}`,
    `🔖 <b>Favicon:</b> ${cfg.faviconFile ? `✅ Personalizado (${escapeHtml(cfg.faviconFile)})` : "🟡 Padrão do sistema"}`,
    ``,
    `<i>Você pode gerar textos com IA, enviar/colar imagens no chat ou ver uma print real mobile como o lead enxerga.</i>`,
  ].join("\n");

  return {
    text,
    reply_markup: {
      inline_keyboard: [
        [{ text: "✨ Gerar Título & Descrição com IA", callback_data: "brand:ai_copy" }],
        [
          { text: "✏️ Editar Título", callback_data: "brand:ask_title" },
          { text: "📝 Editar Descrição", callback_data: "brand:ask_desc" },
        ],
        [
          { text: "🖼️ Trocar Logo", callback_data: "brand:ask_logo" },
          { text: "🔖 Trocar Favicon", callback_data: "brand:ask_favicon" },
        ],
        [{ text: "📸 Print Preview Real (Mobile Lead)", callback_data: "brand:preview" }],
        [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildEtapa3ConfigView(): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const cfg = getSystemConfig();
  const waDisplay = cfg.whatsappNumero
    ? `+55 ${mascaraTelefone(cfg.whatsappNumero.replace(/^55/, ""))}`
    : "<i>Não configurado</i>";

  const text = [
    `⚙️ <b>CONFIGURAÇÃO DA ETAPA 3 & WHATSAPP</b>`,
    ``,
    `Escolha o que acontece quando o lead conclui o cadastro no site:`,
    ``,
    `• <b>Modo atual:</b> ${
      cfg.etapa3Modo === "whatsapp"
        ? "📲 <b>Enviar para WhatsApp</b>"
        : "👤 <b>Mensagem: Agente entra em contato</b>"
    }`,
    `• <b>WhatsApp configurado:</b> ${waDisplay}`,
    ``,
    `<i>Atualizado em ${formatHoraBR(cfg.atualizadoEm)}</i>`,
  ].join("\n");

  return {
    text,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text:
              cfg.etapa3Modo === "whatsapp"
                ? "• 📲 Modo WhatsApp (Ativo) •"
                : "📲 Ativar Modo WhatsApp",
            callback_data: "cfg:mode:whatsapp",
          },
        ],
        [
          {
            text:
              cfg.etapa3Modo === "agente_contato"
                ? "• 👤 Modo Agente em Contato (Ativo) •"
                : "👤 Ativar Agente em Contato",
            callback_data: "cfg:mode:agente_contato",
          },
        ],
        [{ text: "✏️ Definir / Alterar WhatsApp", callback_data: "cfg:ask_wa" }],
        [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildDailySummaryView(dateStr?: string): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const s = getDailySummary(dateStr);
  const topUfsText =
    s.topUFs.length > 0
      ? s.topUFs.map((u) => `${u.uf}: <b>${u.total}</b>`).join(" · ")
      : "Sem registros ainda";

  const text = [
    `📊 <b>RESUMO DIÁRIO — ${escapeHtml(s.data)}</b>`,
    ``,
    `🚪 <b>Entradas e Saídas do Site</b>`,
    `• Entradas: <b>${s.entradas}</b>`,
    `• Saídas registradas: <b>${s.saidas}</b>`,
    `• Visitantes ativos agora: <b>${s.ativosAgora}</b>`,
    `• Tempo médio na página: <b>${s.tempoMedioSegundos}s</b>`,
    ``,
    `📝 <b>Cadastros</b>`,
    `• Concluídos hoje: <b>${s.cadastrosHoje}</b>`,
    `• Taxa de conversão: <b>${s.taxaConversao}%</b>`,
    `• Total acumulado: <b>${s.totalGeralCadastros}</b>`,
    ``,
    `📍 <b>Principais Estados:</b> ${topUfsText}`,
    `📦 <b>Interesses:</b> Balcão (${s.porInteresse["balcao"] ?? 0}) · Sacas (${s.porInteresse["sacas"] ?? 0}) · Domicílio (${s.porInteresse["domicilio"] ?? 0})`,
  ].join("\n");

  return {
    text,
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔄 Atualizar Resumo", callback_data: "dash:summary" }],
        [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildCadastrosListView(
  filter: CadastroStatus | "all",
  page: number,
): { text: string; reply_markup: { inline_keyboard: InlineKeyboard } } {
  const res = listCadastros({ status: filter, page, limit: 5 });
  const filterTitle: Record<CadastroStatus | "all", string> = {
    all: "Todos",
    pendente: "Pendentes",
    em_analise: "Em Análise",
    aprovado: "Aprovados",
    rejeitado: "Rejeitados",
  };

  const lines = [
    `📋 <b>CADASTROS — ${filterTitle[filter]}</b> (Pág. ${res.page}/${res.totalPages} · Total: ${res.total})`,
    ``,
  ];

  if (res.items.length === 0) {
    lines.push(`<i>Nenhum cadastro encontrado neste filtro.</i>`);
  } else {
    for (const c of res.items) {
      lines.push(
        `${STATUS_BADGE[c.status]} <b>${escapeHtml(c.protocolo)}</b> — ${escapeHtml(c.loja_nome)} (${escapeHtml(c.loja_cidade)}/${c.loja_uf})`,
      );
    }
    lines.push(``);
    lines.push(`👇 <i>Toque em um cadastro para ver detalhes e ações:</i>`);
  }

  const itemButtons: InlineKeyboard = res.items.map((c) => [
    {
      text: `📌 ${c.protocolo} · ${c.loja_nome.slice(0, 22)}`,
      callback_data: `cad:view:${c.id}`,
    },
  ]);

  const navRow: InlineButton[] = [];
  if (res.page > 1) {
    navRow.push({ text: "⬅️ Anterior", callback_data: `dash:cads:${filter}:${res.page - 1}` });
  }
  if (res.page < res.totalPages) {
    navRow.push({ text: "Próximo ➡️", callback_data: `dash:cads:${filter}:${res.page + 1}` });
  }

  const filterRow1: InlineButton[] = [
    { text: filter === "all" ? "• Todos •" : "Todos", callback_data: "dash:cads:all:1" },
    {
      text: filter === "pendente" ? "• Pendentes •" : "🟡 Pendentes",
      callback_data: "dash:cads:pendente:1",
    },
    {
      text: filter === "em_analise" ? "• Análise •" : "🔵 Análise",
      callback_data: "dash:cads:em_analise:1",
    },
  ];
  const filterRow2: InlineButton[] = [
    {
      text: filter === "aprovado" ? "• Aprovados •" : "🟢 Aprovados",
      callback_data: "dash:cads:aprovado:1",
    },
    {
      text: filter === "rejeitado" ? "• Rejeitados •" : "🔴 Rejeitados",
      callback_data: "dash:cads:rejeitado:1",
    },
  ];

  const keyboard: InlineKeyboard = [
    filterRow1,
    filterRow2,
    ...itemButtons,
    ...(navRow.length > 0 ? [navRow] : []),
    [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
  ];

  return { text: lines.join("\n"), reply_markup: { inline_keyboard: keyboard } };
}

export function buildCadastroDetailView(c: CadastroRecord): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const ultimasAcoes = c.historico
    .slice(0, 3)
    .map((h) => `• ${formatHoraBR(h.em)} — <b>${escapeHtml(h.acao)}</b> (${escapeHtml(h.autor)})`)
    .join("\n");

  const text = [
    `📦 <b>CADASTRO ${escapeHtml(c.protocolo)}</b>`,
    `Status: <b>${STATUS_BADGE[c.status]}</b>`,
    `Criado em: <i>${formatHoraBR(c.criadoEm)}</i>`,
    ``,
    `🎧 <b>Atendente</b>`,
    `• Nome: ${escapeHtml(c.atendente_nome)}`,
    `• Matrícula: <code>${escapeHtml(c.atendente_matricula)}</code> | Tel: ${mascaraTelefone(c.atendente_telefone)}`,
    ``,
    `🏪 <b>Loja</b>`,
    `• Nome: <b>${escapeHtml(c.loja_nome)}</b>`,
    `• CNPJ: <code>${mascaraCNPJ(c.loja_cnpj)}</code>`,
    `• Local: ${escapeHtml(c.loja_cidade)}/${c.loja_uf} · CEP ${mascaraCEP(c.loja_cep)}`,
    `• Perfil: ${PERFIL_LABEL[c.loja_perfil] ?? c.loja_perfil}`,
    ``,
    `👤 <b>Lead Responsável</b>`,
    `• Nome: ${escapeHtml(c.lead_nome)}`,
    `• CPF: <code>${mascaraCPF(c.lead_cpf)}</code>`,
    `• E-mail: ${escapeHtml(c.lead_email)}`,
    `• WhatsApp: ${mascaraTelefone(c.lead_telefone)}`,
    `• Interesse: ${INTERESSE_LABEL[c.lead_interesse] ?? c.lead_interesse}`,
    ...(c.lead_observacoes ? [`• Obs.: <i>${escapeHtml(c.lead_observacoes)}</i>`] : []),
    ``,
    `📜 <b>Últimas Ações</b>`,
    ultimasAcoes || "<i>Sem ações registradas.</i>",
  ].join("\n");

  return {
    text,
    reply_markup: {
      inline_keyboard: [
        [
          { text: "✅ Aprovar", callback_data: `cad:act:aprovado:${c.id}` },
          { text: "🔍 Em Análise", callback_data: `cad:act:em_analise:${c.id}` },
          { text: "❌ Rejeitar", callback_data: `cad:act:rejeitado:${c.id}` },
        ],
        [
          { text: "📜 Histórico Completo", callback_data: `cad:hist:${c.id}` },
          { text: "⬅️ Lista", callback_data: "dash:cads:all:1" },
        ],
        [{ text: "🏠 Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildCadastroHistoryView(c: CadastroRecord): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const lines = [
    `📜 <b>HISTÓRICO DE AÇÕES — ${escapeHtml(c.protocolo)}</b>`,
    `🏪 ${escapeHtml(c.loja_nome)} | Atual: <b>${STATUS_BADGE[c.status]}</b>`,
    ``,
    ...c.historico.map(
      (h, i) =>
        `${i + 1}. <b>${escapeHtml(h.acao)}</b>\n   🕒 ${formatHoraBR(h.em)} · 👤 ${escapeHtml(h.autor)}${h.nota ? `\n   📝 ${escapeHtml(h.nota)}` : ""}`,
    ),
  ];

  return {
    text: lines.join("\n"),
    reply_markup: {
      inline_keyboard: [
        [{ text: "⬅️ Voltar ao Cadastro", callback_data: `cad:view:${c.id}` }],
        [{ text: "🏠 Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildTrafficView(): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const visitas = listRecentVisitas(8);
  const s = getDailySummary();

  const lines = [
    `🚪 <b>PIXEL: ENTRADAS, SAÍDAS & CLIQUES</b>`,
    `• Entradas hoje: <b>${s.entradas}</b> · Saídas: <b>${s.saidas}</b> · Ativos: <b>${s.ativosAgora}</b>`,
    `• Cliques hoje: <b>${s.cliquesHoje}</b> · Conv. por clique: <b>${s.taxaCliqueConversao}%</b>`,
    `• Funil cliques: Hero (<b>${s.cliquesPorEvento.cta_hero}</b>) · Header (<b>${s.cliquesPorEvento.cta_header}</b>) · Envios (<b>${s.cliquesPorEvento.cadastro_enviado}</b>)`,
    ``,
    ...(visitas.length === 0
      ? [`<i>Nenhuma visita registrada ainda.</i>`]
      : visitas.map((v) => {
          const estado = v.saidaEm ? `Saída (${v.duracaoSegundos}s)` : "🟢 Ativo";
          const conv = v.converteu ? " · ✅ Cadastrou" : "";
          return `• ${formatHoraBR(v.entradaEm)} · <code>${escapeHtml(v.rota)}</code> · ${escapeHtml(v.device)} · ${estado}${conv}`;
        })),
  ];

  return {
    text: lines.join("\n"),
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔄 Atualizar", callback_data: "dash:traffic" }],
        [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export function buildSecurityView(): {
  text: string;
  reply_markup: { inline_keyboard: InlineKeyboard };
} {
  const sec = getSecurityStats(6);
  const lines = [
    `🛡️ <b>BLINDAGEM & SEGURANÇA</b>`,
    `• Total de bloqueios: <b>${sec.totalBloqueados}</b>`,
    `• Eventos nas últimas 24h: <b>${sec.ultimas24h}</b>`,
    ``,
    `<b>Últimos eventos:</b>`,
    ...(sec.recentes.length === 0
      ? [`<i>Nenhuma ameaça detectada. Sistema operando limpo.</i>`]
      : sec.recentes.map(
          (e) =>
            `• [${e.severidade.toUpperCase()}] <code>${escapeHtml(e.tipo)}</code> em <code>${escapeHtml(e.rota)}</code> — ${formatHoraBR(e.em)}`,
        )),
  ];

  return {
    text: lines.join("\n"),
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔄 Atualizar", callback_data: "dash:security" }],
        [{ text: "⬅️ Menu Principal", callback_data: "dash:home" }],
      ],
    },
  };
}

export async function notifyNewCadastro(c: CadastroRecord): Promise<boolean> {
  const chatId = getAdminChatId();
  if (!chatId || !getBotToken()) return false;

  const detail = buildCadastroDetailView(c);
  const text = `🆕 <b>NOVO CADASTRO RECEBIDO!</b>\n\n${detail.text}`;
  return callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: detail.reply_markup,
  });
}

export async function notifySecurityAlert(event: SecurityEvent): Promise<boolean> {
  const chatId = getAdminChatId();
  if (!chatId || !getBotToken()) return false;

  const text = [
    `🚨 <b>ALERTA DE BLINDAGEM</b>`,
    `• Tipo: <code>${escapeHtml(event.tipo)}</code> (${event.severidade.toUpperCase()})`,
    `• Rota: <code>${escapeHtml(event.rota)}</code>`,
    `• IP Hash: <code>${event.ipHash}</code>`,
    `• Detalhe: ${escapeHtml(event.detalhe)}`,
    `• Ação: ${event.bloqueado ? "🛑 Bloqueado automaticamente" : "⚠️ Registrado"}`,
  ].join("\n");

  return callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[{ text: "🛡️ Ver Painel de Blindagem", callback_data: "dash:security" }]],
    },
  });
}

export async function notifyDailySummary(dateStr?: string): Promise<boolean> {
  const chatId = getAdminChatId();
  if (!chatId || !getBotToken()) return false;
  const view = buildDailySummaryView(dateStr);
  return callTelegramApi("sendMessage", {
    chat_id: chatId,
    text: view.text,
    parse_mode: "HTML",
    reply_markup: view.reply_markup,
  });
}

export async function notifyPixelEntry(v: VisitaRecord): Promise<boolean> {
  const chatId = getAdminChatId();
  if (!chatId || !getBotToken()) return false;

  const text = [
    `🟢 <b>PIXEL · NOVA ENTRADA NO SITE</b>`,
    `• Rota: <code>${escapeHtml(v.rota)}</code>`,
    `• Dispositivo: <b>${escapeHtml(v.device)}</b>`,
    `• Origem: ${escapeHtml(v.referrer)}`,
    `• Horário: ${formatHoraBR(v.entradaEm)}`,
  ].join("\n");

  return callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "🚪 Entradas & Saídas", callback_data: "dash:traffic" },
          { text: "📊 Resumo", callback_data: "dash:summary" },
        ],
      ],
    },
  });
}

export async function notifyPixelExit(v: VisitaRecord): Promise<boolean> {
  const chatId = getAdminChatId();
  if (!chatId || !getBotToken()) return false;

  const statusConv = v.converteu ? "✅ Converteu (cadastrou)" : "⚪ Saiu sem concluir";
  const text = [
    `🔴 <b>PIXEL · SAÍDA REGISTRADA</b>`,
    `• Rota: <code>${escapeHtml(v.rota)}</code> · ${escapeHtml(v.device)}`,
    `• Permanência: <b>${v.duracaoSegundos}s</b>`,
    `• Resultado: ${statusConv}`,
  ].join("\n");

  return callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "🚪 Entradas & Saídas", callback_data: "dash:traffic" },
          { text: "📋 Ver Leads", callback_data: "dash:cads:all:1" },
        ],
      ],
    },
  });
}

export function buildChatIdInfoView(
  chat: TelegramChatInfo,
  forwardedFrom?: TelegramChatInfo,
  fromUser?: { id: number; username?: string; first_name?: string },
): string {
  const lines = [
    `🆔 <b>IDENTIFICAÇÃO DE CHAT / CANAL / GRUPO</b>`,
    ``,
    `• <b>Chat Atual ID:</b> <code>${escapeHtml(String(chat.id))}</code>`,
    `• <b>Tipo:</b> ${escapeHtml(chat.type ?? "desconhecido")}`,
  ];
  if (chat.title) lines.push(`• <b>Título:</b> ${escapeHtml(chat.title)}`);
  if (chat.username) lines.push(`• <b>Username:</b> @${escapeHtml(chat.username)}`);
  if (fromUser) {
    lines.push(
      `• <b>Seu User ID:</b> <code>${fromUser.id}</code>${fromUser.username ? ` (@${escapeHtml(fromUser.username)})` : ""}`,
    );
  }
  if (forwardedFrom) {
    lines.push(
      ``,
      `📣 <b>Canal/Grupo Encaminhado</b>`,
      `• <b>ID:</b> <code>${escapeHtml(String(forwardedFrom.id))}</code>`,
      `• <b>Tipo:</b> ${escapeHtml(forwardedFrom.type ?? "channel")}`,
    );
    if (forwardedFrom.title) lines.push(`• <b>Título:</b> ${escapeHtml(forwardedFrom.title)}`);
    if (forwardedFrom.username) {
      lines.push(`• <b>Username:</b> @${escapeHtml(forwardedFrom.username)}`);
    }
  }
  lines.push(
    ``,
    `⚙️ <i>Para usar este chat como destino de leads, configure</i> <code>TELEGRAM_CHAT_ID=${escapeHtml(String(forwardedFrom?.id ?? chat.id))}</code>`,
  );
  return lines.join("\n");
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<{ handled: boolean }> {
  const allowedChatId = getAdminChatId();

  if (update.channel_post?.text) {
    const post = update.channel_post;
    const postText = post.text ?? "";
    const cmd = postText.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    if (cmd === "/id" || cmd === "/chatid" || cmd === "/canal") {
      await callTelegramApi("sendMessage", {
        chat_id: String(post.chat.id),
        text: buildChatIdInfoView(post.chat),
        parse_mode: "HTML",
      });
      return { handled: true };
    }
  }

  if (update.message) {
    const msg = update.message;
    const chatId = String(msg.chat.id);
    const rawCmd = (msg.text ?? msg.caption ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    const isIdCommand =
      rawCmd === "/id" || rawCmd === "/chatid" || rawCmd === "/canal" || rawCmd.startsWith("/id@");

    if (isIdCommand) {
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: buildChatIdInfoView(msg.chat, msg.forward_from_chat, msg.from),
        parse_mode: "HTML",
      });
      return { handled: true };
    }

    if (allowedChatId && chatId !== allowedChatId) {
      return { handled: false };
    }

    // Recebimento de foto colada (Ctrl+V) ou anexo de imagem (Logo / Favicon)
    const pending = pendingInputByChat.get(chatId);
    const hasMedia = Boolean(msg.photo?.length || msg.document);
    const captionCmd = (msg.caption ?? "").trim().toLowerCase();
    const mediaTarget: "logo" | "favicon" | null =
      pending?.kind === "logo" || captionCmd === "/logo"
        ? "logo"
        : pending?.kind === "favicon" || captionCmd === "/favicon"
          ? "favicon"
          : null;

    if (hasMedia && mediaTarget) {
      let fileId: string | undefined;
      let fallbackExt = "png";
      if (msg.photo?.length) {
        fileId = msg.photo[msg.photo.length - 1]!.file_id;
        fallbackExt = "jpg";
      } else if (msg.document) {
        fileId = msg.document.file_id;
        const docName = msg.document.file_name ?? "";
        if (docName.includes(".")) fallbackExt = docName.split(".").pop() ?? "png";
      }

      if (fileId) {
        const downloaded = await downloadTelegramFile(fileId);
        if (!downloaded) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            text: "❌ Não consegui baixar a imagem do Telegram. Tente enviar novamente.",
          });
          return { handled: true };
        }
        const saved = saveBrandAsset(mediaTarget, downloaded.bytes, downloaded.ext || fallbackExt);
        if (!saved.ok) {
          await callTelegramApi("sendMessage", { chat_id: chatId, text: `⚠️ ${saved.error}` });
          return { handled: true };
        }
        pendingInputByChat.delete(chatId);
        const brandView = buildBrandView();
        const label = mediaTarget === "logo" ? "Logo" : "Favicon";
        if (pending) {
          await callTelegramApi("editMessageText", {
            chat_id: chatId,
            message_id: pending.panelMsgId,
            text: `✅ <b>${label} atualizado com sucesso!</b>\n\n${brandView.text}`,
            parse_mode: "HTML",
            reply_markup: brandView.reply_markup,
          });
        } else {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            text: `✅ <b>${label} atualizado com sucesso!</b>\n\n${brandView.text}`,
            parse_mode: "HTML",
            reply_markup: brandView.reply_markup,
          });
        }
        return { handled: true };
      }
    }

    if (!msg.text) return { handled: false };
    const rawText = msg.text.trim();
    const cmd = rawText.split(/\s+/)[0]?.toLowerCase() ?? "";

    if (pending && !rawText.startsWith("/")) {
      if (pending.kind === "whatsapp") {
        const digits = soDigitos(rawText);
        if (digits.length < 10 || digits.length > 13) {
          await callTelegramApi("sendMessage", {
            chat_id: chatId,
            text: "⚠️ Número inválido. Envie apenas DDD + número (ex.: <code>11999998888</code>).",
            parse_mode: "HTML",
          });
          return { handled: true };
        }
        pendingInputByChat.delete(chatId);
        updateSystemConfig({ whatsappNumero: digits });
        const cfgView = buildEtapa3ConfigView();
        await callTelegramApi("editMessageText", {
          chat_id: chatId,
          message_id: pending.panelMsgId,
          text: `✅ <b>WhatsApp atualizado!</b>\n\n${cfgView.text}`,
          parse_mode: "HTML",
          reply_markup: cfgView.reply_markup,
        });
        return { handled: true };
      }

      if (pending.kind === "site_title") {
        pendingInputByChat.delete(chatId);
        updateSystemConfig({ siteTitle: rawText });
        const brandView = buildBrandView();
        await callTelegramApi("editMessageText", {
          chat_id: chatId,
          message_id: pending.panelMsgId,
          text: `✅ <b>Título atualizado!</b>\n\n${brandView.text}`,
          parse_mode: "HTML",
          reply_markup: brandView.reply_markup,
        });
        return { handled: true };
      }

      if (pending.kind === "site_desc") {
        pendingInputByChat.delete(chatId);
        updateSystemConfig({ siteDescription: rawText });
        const brandView = buildBrandView();
        await callTelegramApi("editMessageText", {
          chat_id: chatId,
          message_id: pending.panelMsgId,
          text: `✅ <b>Descrição atualizada!</b>\n\n${brandView.text}`,
          parse_mode: "HTML",
          reply_markup: brandView.reply_markup,
        });
        return { handled: true };
      }
    }

    if (cmd === "/whatsapp") {
      const arg = rawText.slice("/whatsapp".length).trim();
      const digits = soDigitos(arg);
      if (digits.length < 10 || digits.length > 13) {
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: "⚠️ Use: <code>/whatsapp 11999998888</code>",
          parse_mode: "HTML",
        });
        return { handled: true };
      }
      updateSystemConfig({ whatsappNumero: digits });
      const cfgView = buildEtapa3ConfigView();
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: `✅ <b>WhatsApp salvo!</b>\n\n${cfgView.text}`,
        parse_mode: "HTML",
        reply_markup: cfgView.reply_markup,
      });
      return { handled: true };
    }

    if (cmd === "/start" || cmd === "/painel" || cmd === "/menu") {
      const home = buildDashboardHome();
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: home.text,
        parse_mode: "HTML",
        reply_markup: home.reply_markup,
      });
      return { handled: true };
    }
    if (cmd === "/resumo") {
      const sum = buildDailySummaryView();
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: sum.text,
        parse_mode: "HTML",
        reply_markup: sum.reply_markup,
      });
      return { handled: true };
    }
    if (cmd === "/cadastros") {
      const list = buildCadastrosListView("all", 1);
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: list.text,
        parse_mode: "HTML",
        reply_markup: list.reply_markup,
      });
      return { handled: true };
    }
    if (cmd === "/entradas" || cmd === "/visitas" || cmd === "/saidas") {
      const traffic = buildTrafficView();
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: traffic.text,
        parse_mode: "HTML",
        reply_markup: traffic.reply_markup,
      });
      return { handled: true };
    }
    if (cmd === "/lead" || cmd === "/ficha") {
      const query = rawText.slice(cmd.length).trim();
      if (!query) {
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: "⚠️ Use: <code>/lead PP-2026...</code> ou <code>/lead Nome ou Loja</code>",
          parse_mode: "HTML",
        });
        return { handled: true };
      }
      const exact = getCadastroById(query);
      if (exact) {
        const detail = buildCadastroDetailView(exact);
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: detail.text,
          parse_mode: "HTML",
          reply_markup: detail.reply_markup,
        });
        return { handled: true };
      }
      const found = listCadastros({ search: query, limit: 5 });
      if (found.items.length === 0) {
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: `🔍 Nenhum lead encontrado para <b>${escapeHtml(query)}</b>.`,
          parse_mode: "HTML",
        });
        return { handled: true };
      }
      if (found.items.length === 1) {
        const detail = buildCadastroDetailView(found.items[0]!);
        await callTelegramApi("sendMessage", {
          chat_id: chatId,
          text: detail.text,
          parse_mode: "HTML",
          reply_markup: detail.reply_markup,
        });
        return { handled: true };
      }
      const lines = [
        `🔍 <b>Leads encontrados para "${escapeHtml(query)}" (${found.total}):</b>`,
        ``,
        ...found.items.map(
          (c) =>
            `• <b>${escapeHtml(c.protocolo)}</b> — ${escapeHtml(c.lead_nome)} (${escapeHtml(c.loja_nome)}) · ${STATUS_BADGE[c.status]}`,
        ),
      ];
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: lines.join("\n"),
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: found.items.map((c) => [
            { text: `📄 Abrir ${c.protocolo}`, callback_data: `cad:view:${c.id}` },
          ]),
        },
      });
      return { handled: true };
    }
    // Resposta inteligente para qualquer outra mensagem de texto: abre o painel por botões
    const home = buildDashboardHome();
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: `🤖 <i>Use os botões abaixo para navegar no painel inteligente:</i>\n\n${home.text}`,
      parse_mode: "HTML",
      reply_markup: home.reply_markup,
    });
    return { handled: true };
  }

  if (update.callback_query?.data && update.callback_query.message) {
    const cq = update.callback_query;
    const chatId = String(cq.message!.chat.id);
    const messageId = cq.message!.message_id;

    if (allowedChatId && chatId !== allowedChatId) {
      await callTelegramApi("answerCallbackQuery", {
        callback_query_id: cq.id,
        text: "Acesso não autorizado.",
        show_alert: true,
      });
      return { handled: false };
    }

    const data = cq.data!;
    const actor = cq.from.username
      ? `Telegram (@${cq.from.username})`
      : `Telegram (${cq.from.first_name ?? cq.from.id})`;
    let view: { text: string; reply_markup: { inline_keyboard: InlineKeyboard } } | null = null;
    let toast = "Atualizado";

    if (data === "dash:home") {
      view = buildDashboardHome();
      toast = "Painel atualizado";
    } else if (data === "dash:summary") {
      view = buildDailySummaryView();
      toast = "Resumo diário carregado";
    } else if (data === "dash:traffic") {
      view = buildTrafficView();
      toast = "Entradas e saídas atualizadas";
    } else if (data === "dash:chatid") {
      const chatInfo = cq.message?.chat ?? { id: chatId, type: "private" };
      view = {
        text: buildChatIdInfoView(chatInfo, undefined, cq.from),
        reply_markup: {
          inline_keyboard: [[{ text: "⬅️ Menu Principal", callback_data: "dash:home" }]],
        },
      };
      toast = "ID do Chat/Grupo";
    } else if (data === "dash:security") {
      view = buildSecurityView();
      toast = "Logs de blindagem atualizados";
    } else if (data === "dash:config") {
      pendingInputByChat.delete(chatId);
      view = buildEtapa3ConfigView();
      toast = "Configurações da Etapa 3";
    } else if (data === "dash:brand") {
      pendingInputByChat.delete(chatId);
      view = buildBrandView();
      toast = "Aparência & IA";
    } else if (data === "brand:ai_copy") {
      const cfg = getSystemConfig();
      const ai = await generateAiTitleAndDescription(cfg.siteTitle, cfg.siteDescription);
      pendingAiCopyByChat.set(chatId, { title: ai.title, description: ai.description });
      view = {
        text: [
          `✨ <b>SUGESTÃO GERADA POR IA</b> (${ai.source === "gemini" ? "Gemini" : "Motor Inteligente"})`,
          ``,
          `📌 <b>Novo Título:</b>\n${escapeHtml(ai.title)}`,
          ``,
          `📝 <b>Nova Descrição:</b>\n<i>${escapeHtml(ai.description)}</i>`,
        ].join("\n"),
        reply_markup: {
          inline_keyboard: [
            [{ text: "✅ Aplicar no Site Agora", callback_data: "brand:ai_apply" }],
            [{ text: "🔄 Gerar Outra Sugestão", callback_data: "brand:ai_copy" }],
            [{ text: "⬅️ Voltar", callback_data: "dash:brand" }],
          ],
        },
      };
      toast = "Sugestão gerada!";
    } else if (data === "brand:ai_apply") {
      const copy = pendingAiCopyByChat.get(chatId);
      if (copy) {
        updateSystemConfig({ siteTitle: copy.title, siteDescription: copy.description });
        pendingAiCopyByChat.delete(chatId);
        toast = "✅ Título e descrição aplicados!";
      } else {
        toast = "Gere uma sugestão primeiro.";
      }
      view = buildBrandView();
    } else if (data === "brand:ask_title") {
      pendingInputByChat.set(chatId, { kind: "site_title", panelMsgId: messageId });
      view = {
        text: `✏️ <b>EDITAR TÍTULO DO SITE</b>\n\nEnvie agora o novo título neste chat.`,
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:brand" }]] },
      };
      toast = "Envie o novo título...";
    } else if (data === "brand:ask_desc") {
      pendingInputByChat.set(chatId, { kind: "site_desc", panelMsgId: messageId });
      view = {
        text: `📝 <b>EDITAR DESCRIÇÃO DO SITE</b>\n\nEnvie agora a nova descrição neste chat.`,
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:brand" }]] },
      };
      toast = "Envie a nova descrição...";
    } else if (data === "brand:ask_logo") {
      pendingInputByChat.set(chatId, { kind: "logo", panelMsgId: messageId });
      view = {
        text: `🖼️ <b>TROCAR LOGO DO SITE</b>\n\nCole (Ctrl+V) ou envie a imagem em anexo agora neste chat.`,
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:brand" }]] },
      };
      toast = "Envie ou cole a imagem da logo...";
    } else if (data === "brand:ask_favicon") {
      pendingInputByChat.set(chatId, { kind: "favicon", panelMsgId: messageId });
      view = {
        text: `🔖 <b>TROCAR FAVICON DO SITE</b>\n\nCole (Ctrl+V) ou envie a imagem (PNG/ICO) em anexo agora neste chat.`,
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:brand" }]] },
      };
      toast = "Envie ou cole a imagem do favicon...";
    } else if (data === "brand:preview") {
      await callTelegramApi("answerCallbackQuery", {
        callback_query_id: cq.id,
        text: "📸 Gerando print real mobile (390x844)...",
      });
      const shot = await captureMobileSiteScreenshot();
      if (!shot.ok) {
        view = {
          text: `⚠️ <b>Não foi possível gerar o preview</b>\n\n${escapeHtml(shot.error)}`,
          reply_markup: { inline_keyboard: [[{ text: "⬅️ Voltar", callback_data: "dash:brand" }]] },
        };
      } else {
        await sendTelegramPhoto(
          chatId,
          shot.bytes,
          "preview-mobile-lead.png",
          `📸 <b>PRINT PREVIEW REAL (VISÃO MOBILE DO LEAD · 390×844)</b>\n<i>Título, descrição, logo e layout atualizados ao vivo.</i>`,
          {
            inline_keyboard: [[{ text: "🎨 Voltar para Aparência", callback_data: "dash:brand" }]],
          },
        );
      }
      if (!view) return { handled: true };
    } else if (data === "cfg:mode:whatsapp") {
      const cur = getSystemConfig();
      if (!cur.whatsappNumero) {
        pendingInputByChat.set(chatId, { kind: "whatsapp", panelMsgId: messageId });
        view = {
          text: [
            `📲 <b>ATIVAR MODO WHATSAPP</b>`,
            ``,
            `Nenhum WhatsApp está configurado ainda.`,
            `Envie agora o número com DDD (ex.: <code>11999998888</code>) neste chat para salvar.`,
          ].join("\n"),
          reply_markup: {
            inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:config" }]],
          },
        };
        toast = "Envie o número do WhatsApp";
      } else {
        updateSystemConfig({ etapa3Modo: "whatsapp" });
        view = buildEtapa3ConfigView();
        toast = "📲 Modo WhatsApp ativado!";
      }
    } else if (data === "cfg:mode:agente_contato") {
      updateSystemConfig({ etapa3Modo: "agente_contato" });
      view = buildEtapa3ConfigView();
      toast = "👤 Modo Agente em Contato ativado!";
    } else if (data === "cfg:ask_wa") {
      pendingInputByChat.set(chatId, { kind: "whatsapp", panelMsgId: messageId });
      view = {
        text: [
          `✏️ <b>DEFINIR NÚMERO DE WHATSAPP</b>`,
          ``,
          `Envie agora o número com DDD (ex.: <code>11999998888</code>) neste chat.`,
          `Este painel será atualizado automaticamente.`,
        ].join("\n"),
        reply_markup: {
          inline_keyboard: [[{ text: "⬅️ Cancelar", callback_data: "dash:config" }]],
        },
      };
      toast = "Aguardando número no chat...";
    } else if (data.startsWith("dash:cads:")) {
      const parts = data.split(":");
      const filter = (parts[2] ?? "all") as CadastroStatus | "all";
      const page = Number(parts[3] ?? "1") || 1;
      view = buildCadastrosListView(filter, page);
      toast = "Lista carregada";
    } else if (data.startsWith("cad:view:")) {
      const id = data.slice("cad:view:".length);
      const cad = getCadastroById(id);
      if (cad) {
        view = buildCadastroDetailView(cad);
        toast = cad.protocolo;
      } else {
        toast = "Cadastro não encontrado";
      }
    } else if (data.startsWith("cad:hist:")) {
      const id = data.slice("cad:hist:".length);
      const cad = getCadastroById(id);
      if (cad) {
        view = buildCadastroHistoryView(cad);
        toast = "Histórico completo";
      } else {
        toast = "Cadastro não encontrado";
      }
    } else if (data.startsWith("cad:act:")) {
      const parts = data.split(":");
      const novoStatus = parts[2] as CadastroStatus;
      const id = parts[3] ?? "";
      const updated = updateCadastroStatus(id, novoStatus, actor);
      if (updated) {
        view = buildCadastroDetailView(updated);
        toast = `✅ ${updated.protocolo}: ${STATUS_BADGE[novoStatus]}`;
      } else {
        toast = "Cadastro não encontrado";
      }
    }

    await callTelegramApi("answerCallbackQuery", {
      callback_query_id: cq.id,
      text: toast,
    });

    if (view) {
      await callTelegramApi("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text: view.text,
        parse_mode: "HTML",
        reply_markup: view.reply_markup,
      });
    }

    return { handled: true };
  }

  return { handled: false };
}

let pollingStarted = false;
let pollingOffset = 0;

export function startTelegramPollingIfEnabled(): void {
  if (pollingStarted) return;
  if (process.env["TELEGRAM_POLLING"] !== "true") return;
  const token = getBotToken();
  if (!token) return;

  pollingStarted = true;
  console.info("[Telegram] Modo polling ativado para interação em tempo real.");

  const poll = async () => {
    while (pollingStarted) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?offset=${pollingOffset}&timeout=25`,
        );
        if (res.ok) {
          const body = (await res.json()) as { ok?: boolean; result?: TelegramUpdate[] };
          if (body.ok && Array.isArray(body.result)) {
            for (const upd of body.result) {
              if (typeof upd.update_id === "number") {
                pollingOffset = upd.update_id + 1;
              }
              await handleTelegramUpdate(upd);
            }
          }
        }
      } catch {
        // Silencioso em caso de queda momentânea de rede
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  };

  void poll();
}

export async function getTelegramBotDiagnostics(): Promise<{
  tokenConfigured: boolean;
  chatIdConfigured: boolean;
  webhookSecretConfigured: boolean;
  pollingEnabled: boolean;
  botUsername: string | null;
  webhookUrl: string;
  pendingUpdateCount: number;
  lastErrorMessage: string | null;
}> {
  const token = getBotToken();
  const chatIdConfigured = Boolean(getAdminChatId());
  const webhookSecretConfigured = Boolean(process.env["TELEGRAM_WEBHOOK_SECRET"]?.trim());
  const pollingEnabled = process.env["TELEGRAM_POLLING"] === "true";

  if (!token) {
    return {
      tokenConfigured: false,
      chatIdConfigured,
      webhookSecretConfigured,
      pollingEnabled,
      botUsername: null,
      webhookUrl: "",
      pendingUpdateCount: 0,
      lastErrorMessage: "TELEGRAM_BOT_TOKEN não configurado no servidor.",
    };
  }

  try {
    const [meRes, whRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${token}/getMe`),
      fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`),
    ]);
    const meJson = (await meRes.json()) as { ok?: boolean; result?: { username?: string } };
    const whJson = (await whRes.json()) as {
      ok?: boolean;
      result?: {
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
      };
    };

    return {
      tokenConfigured: true,
      chatIdConfigured,
      webhookSecretConfigured,
      pollingEnabled,
      botUsername: meJson.result?.username ?? null,
      webhookUrl: whJson.result?.url ?? "",
      pendingUpdateCount: whJson.result?.pending_update_count ?? 0,
      lastErrorMessage: whJson.result?.last_error_message ?? null,
    };
  } catch {
    return {
      tokenConfigured: true,
      chatIdConfigured,
      webhookSecretConfigured,
      pollingEnabled,
      botUsername: null,
      webhookUrl: "",
      pendingUpdateCount: 0,
      lastErrorMessage: "Não foi possível consultar a API do Telegram.",
    };
  }
}

export async function configureTelegramWebhook(
  baseUrl: string,
): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  const token = getBotToken();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN não configurado no servidor." };
  }
  const cleanBase = baseUrl.replace(/\/+$/, "");
  if (!cleanBase.startsWith("https://")) {
    return {
      ok: false,
      error: "O webhook do Telegram exige HTTPS (use no domínio publicado da Vercel).",
    };
  }
  const webhookUrl = `${cleanBase}/api/telegram/webhook`;
  const secret = process.env["TELEGRAM_WEBHOOK_SECRET"]?.trim();
  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ["message", "channel_post", "callback_query"],
    ...(secret ? { secret_token: secret } : {}),
  };

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !body.ok) {
      return { ok: false, error: body.description ?? "Falha ao registrar webhook no Telegram." };
    }
    return { ok: true, webhookUrl };
  } catch {
    return { ok: false, error: "Erro de rede ao conectar na API do Telegram." };
  }
}

export async function testTelegramBotAction(
  action: "ping" | "menu" | "pixel_test",
): Promise<{ ok: boolean; detail?: string; error?: string }> {
  const token = getBotToken();
  const chatId = getAdminChatId();
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN não configurado no servidor." };
  }
  if (!chatId) {
    return {
      ok: false,
      error:
        "TELEGRAM_CHAT_ID não configurado na Vercel. Envie /id no grupo e adicione o ID na Vercel.",
    };
  }

  let payload: Record<string, unknown>;
  if (action === "menu") {
    const home = buildDashboardHome();
    payload = {
      chat_id: chatId,
      text: home.text,
      parse_mode: "HTML",
      reply_markup: home.reply_markup,
    };
  } else if (action === "pixel_test") {
    payload = {
      chat_id: chatId,
      text: [
        `🟢 <b>PIXEL · TESTE DE ENTRADA AUTOMÁTICA</b>`,
        `• Rota: <code>/</code> · <b>desktop</b>`,
        `• Origem: Painel de Gerenciamento (Teste)`,
        `• Horário: ${formatHoraBR(new Date().toISOString())}`,
      ].join("\n"),
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "🚪 Entradas & Saídas", callback_data: "dash:traffic" },
            { text: "📊 Resumo", callback_data: "dash:summary" },
          ],
        ],
      },
    };
  } else {
    payload = {
      chat_id: chatId,
      text: `✅ <b>Teste de conexão concluído!</b>\nBot sincronizado e respondendo normalmente em ${formatHoraBR(new Date().toISOString())}.`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🎛️ Abrir Painel de Botões", callback_data: "dash:home" }]],
      },
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !body.ok) {
      return { ok: false, error: body.description ?? "Telegram recusou o envio da mensagem." };
    }
    return { ok: true, detail: `Mensagem de teste (${action}) enviada para ${chatId}.` };
  } catch {
    return { ok: false, error: "Erro de rede ao enviar teste para o Telegram." };
  }
}
