import crypto from "node:crypto";
import { cadastroCompletoSchema } from "@/lib/validacoes";
import { verifySameOrigin } from "./security.server";
import {
  buildWhatsAppRedirectUrl,
  createCadastro,
  ensureStoreHydrated,
  flushStore,
  getSystemConfig,
  recordClickEvent,
  recordEntry,
  recordExit,
  recordSecurityEvent,
  removeDraftLead,
  upsertDraftLead,
  type ClickEventType,
} from "./store.server";
import { readBrandAsset } from "./brand.server";
import { handleAdminApiRequest } from "./admin-api.server";
import {
  handleTelegramUpdate,
  notifyNewCadastro,
  notifyPixelEntry,
  notifyPixelExit,
  notifySecurityAlert,
  type TelegramUpdate,
} from "./telegram.server";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function readJsonBody<T>(request: Request, maxBytes = 64 * 1024): Promise<T | null> {
  const len = Number(request.headers.get("content-length") ?? "0");
  if (len > maxBytes) return null;
  try {
    const text = await request.text();
    if (text.length > maxBytes) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function handleApiRequest(request: Request, ipHash: string): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/")) return null;

  const method = request.method.toUpperCase();

  if (path === "/api/health" && method === "GET") {
    return json({ ok: true, status: "shielded" });
  }

  await ensureStoreHydrated();
  try {
    return await handleApiRequestInner(request, url, path, method, ipHash);
  } finally {
    await flushStore();
  }
}

async function handleApiRequestInner(
  request: Request,
  url: URL,
  path: string,
  method: string,
  ipHash: string,
): Promise<Response> {
  if (path === "/api/config/public" && method === "GET") {
    const cfg = getSystemConfig();
    return json({
      ok: true,
      etapa3Modo: cfg.etapa3Modo,
      whatsappConfigurado: Boolean(cfg.whatsappNumero),
      siteTitle: cfg.siteTitle,
      siteDescription: cfg.siteDescription,
      hasCustomLogo: Boolean(cfg.logoFile),
      hasCustomFavicon: Boolean(cfg.faviconFile),
      themeId: cfg.themeId ?? "ml-express",
      mensagemAtendimento:
        cfg.mensagemAtendimento ??
        "Recebemos sua solicitação! Um agente da nossa equipe de atendimento online entrará em contato em breve pelo WhatsApp informado.",
      atualizadoEm: cfg.atualizadoEm,
    });
  }

  if (
    (path === "/api/brand/logo" ||
      path === "/api/brand/hero" ||
      path === "/api/brand/operacao" ||
      path === "/api/brand/fachada") &&
    method === "GET"
  ) {
    const kind = path.slice("/api/brand/".length) as "logo" | "hero" | "operacao" | "fachada";
    const asset = readBrandAsset(kind);
    if (!asset) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(asset.bytes), {
      status: 200,
      headers: {
        "content-type": asset.mime,
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });
  }

  if (path === "/api/brand/favicon" && method === "GET") {
    const asset = readBrandAsset("favicon");
    if (!asset) {
      return Response.redirect(new URL("/favicon.png", url.origin), 302);
    }
    return new Response(new Uint8Array(asset.bytes), {
      status: 200,
      headers: {
        "content-type": asset.mime,
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });
  }

  // Telegram webhook uses Telegram's secret header instead of browser Origin
  if (path === "/api/telegram/webhook" && method === "POST") {
    const expectedSecret = process.env["TELEGRAM_WEBHOOK_SECRET"];
    if (expectedSecret) {
      const provided = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
      const a = crypto.createHash("sha256").update(provided).digest();
      const b = crypto.createHash("sha256").update(expectedSecret).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        return json({ ok: false }, 403);
      }
    }
    const update = await readJsonBody<TelegramUpdate>(request, 128 * 1024);
    if (!update) return json({ ok: false }, 400);
    await handleTelegramUpdate(update);
    return json({ ok: true });
  }

  // All other state-changing APIs require same-origin
  if (method !== "GET" && !verifySameOrigin(request)) {
    const ev = recordSecurityEvent({
      tipo: "csrf_origin",
      severidade: "alta",
      ipHash,
      rota: path,
      detalhe: "Origem inválida em requisição de escrita",
      bloqueado: true,
    });
    void notifySecurityAlert(ev);
    return json({ ok: false, error: "Origem não autorizada." }, 403);
  }

  const adminRes = await handleAdminApiRequest(request, ipHash, path, method);
  if (adminRes) return adminRes;

  if (path === "/api/cadastros" && method === "POST") {
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return json({ ok: false, error: "Dados inválidos." }, 400);

    const parsed = cadastroCompletoSchema.safeParse(body);
    if (!parsed.success) {
      return json(
        {
          ok: false,
          error: "Verifique os campos informados.",
          issues: parsed.error.issues.map((i) => ({ path: i.path[0], message: i.message })),
        },
        400,
      );
    }

    const cfg = getSystemConfig();
    const intendedMode =
      cfg.etapa3Modo === "whatsapp" && Boolean(cfg.whatsappNumero) ? "whatsapp" : "agente_contato";
    const record = createCadastro(parsed.data, ipHash, intendedMode);
    if (typeof body["sessionId"] === "string" && body["sessionId"]) {
      removeDraftLead(body["sessionId"].slice(0, 64));
    }
    void notifyNewCadastro(record);

    const whatsappUrl = buildWhatsAppRedirectUrl(record);
    const effectiveMode = whatsappUrl ? "whatsapp" : "agente_contato";

    return json(
      {
        ok: true,
        id: record.id,
        protocolo: record.protocolo,
        etapa3Modo: effectiveMode,
        whatsappUrl,
        mensagemAtendimento: cfg.mensagemAtendimento ?? "",
      },
      201,
    );
  }

  if (path === "/api/telemetry/entry" && method === "POST") {
    const body = await readJsonBody<{
      sessionId?: string;
      rota?: string;
      device?: string;
      referrer?: string;
    }>(request, 8 * 1024);
    if (!body?.sessionId) return json({ ok: false }, 400);

    const visita = recordEntry({
      sessionId: String(body.sessionId).slice(0, 64),
      rota: String(body.rota ?? "/"),
      device: String(body.device ?? "desktop"),
      referrer: String(body.referrer ?? "direto"),
      ipHash,
    });
    void notifyPixelEntry(visita);
    return json({ ok: true });
  }

  if (path === "/api/telemetry/exit" && method === "POST") {
    const body = await readJsonBody<{
      sessionId?: string;
      duracaoSegundos?: number;
      converteu?: boolean;
    }>(request, 4 * 1024);
    if (!body?.sessionId) return json({ ok: false }, 400);

    const visita = recordExit({
      sessionId: String(body.sessionId).slice(0, 64),
      ...(typeof body.duracaoSegundos === "number"
        ? { duracaoSegundos: Math.max(0, Math.round(body.duracaoSegundos)) }
        : {}),
      ...(typeof body.converteu === "boolean" ? { converteu: body.converteu } : {}),
    });
    if (visita && typeof body.duracaoSegundos === "number") {
      void notifyPixelExit(visita);
    }
    return json({ ok: true });
  }

  if (path === "/api/telemetry/click" && method === "POST") {
    const body = await readJsonBody<{
      evento?: string;
      sessionId?: string;
      rota?: string;
      device?: string;
    }>(request, 4 * 1024);
    const validEvents: ClickEventType[] = [
      "cta_header",
      "cta_hero",
      "etapa_1_avancar",
      "etapa_2_avancar",
      "cadastro_enviado",
      "whatsapp_click",
      "suporte_click",
    ];
    if (!body?.evento || !validEvents.includes(body.evento as ClickEventType)) {
      return json({ ok: false }, 400);
    }
    recordClickEvent({
      evento: body.evento as ClickEventType,
      sessionId: String(body.sessionId ?? "anon"),
      rota: String(body.rota ?? "/"),
      device: String(body.device ?? "desktop"),
    });
    return json({ ok: true });
  }

  if (path === "/api/telemetry/draft" && method === "POST") {
    const body = await readJsonBody<{
      sessionId?: string;
      etapa?: number;
      lead_nome?: string;
      lead_telefone?: string;
      lead_email?: string;
      loja_nome?: string;
      loja_cidade?: string;
      loja_uf?: string;
      lead_interesse?: string;
    }>(request, 8 * 1024);
    if (!body?.sessionId) return json({ ok: false }, 400);

    upsertDraftLead({
      sessionId: String(body.sessionId).slice(0, 64),
      etapa: typeof body.etapa === "number" ? Math.max(0, Math.min(2, body.etapa)) : 0,
      lead_nome: String(body.lead_nome ?? "").slice(0, 80),
      lead_telefone: String(body.lead_telefone ?? "").slice(0, 30),
      lead_email: String(body.lead_email ?? "").slice(0, 120),
      loja_nome: String(body.loja_nome ?? "").slice(0, 100),
      loja_cidade: String(body.loja_cidade ?? "").slice(0, 80),
      loja_uf: String(body.loja_uf ?? "").slice(0, 2),
      lead_interesse: String(body.lead_interesse ?? "").slice(0, 30),
      ipHash,
    });
    return json({ ok: true });
  }

  if (path === "/api/telemetry/security" && method === "POST") {
    const body = await readJsonBody<{ detalhe?: string; rota?: string }>(request, 4 * 1024);
    const ev = recordSecurityEvent({
      tipo: "devtools_client",
      severidade: "media",
      ipHash,
      rota: String(body?.rota ?? "/").slice(0, 100),
      detalhe: String(body?.detalhe ?? "Tentativa de inspeção no cliente").slice(0, 140),
      bloqueado: false,
    });
    void notifySecurityAlert(ev);
    return json({ ok: true });
  }

  return json({ ok: false, error: "Endpoint não encontrado." }, 404);
}
