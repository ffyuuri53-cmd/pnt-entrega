import { z } from "zod";
import { isValidThemeId } from "@/lib/themes";
import { generateAiTitleAndDescription, saveBrandAsset, type BrandAssetKind } from "./brand.server";
import {
  clearFailedAdminLogin,
  createAdminSessionCookie,
  clearAdminSessionCookie,
  recordFailedAdminLogin,
  verifyAdminKey,
  verifyAdminSession,
} from "./security.server";
import {
  createUniqueAccessKey,
  getDailySummary,
  getSecurityStats,
  getStorageInfo,
  getSystemConfig,
  listAccessKeys,
  listActiveDrafts,
  listCadastros,
  listRecentVisitas,
  recordSecurityEvent,
  revokeAccessKey,
  updateCadastroStatus,
  updateSystemConfig,
  type CadastroStatus,
} from "./store.server";
import {
  configureTelegramWebhook,
  getTelegramBotDiagnostics,
  notifySecurityAlert,
  testTelegramBotAction,
} from "./telegram.server";

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

async function readJson<T>(request: Request, maxBytes = 64 * 1024): Promise<T | null> {
  try {
    const text = await request.text();
    if (!text || text.length > maxBytes) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const statusSchema = z.enum(["pendente", "em_analise", "aprovado", "rejeitado"]);

const brandUpdateSchema = z.object({
  siteTitle: z.string().trim().min(3).max(120).optional(),
  siteDescription: z.string().trim().min(5).max(240).optional(),
  etapa3Modo: z.enum(["whatsapp", "agente_contato"]).optional(),
  whatsappNumero: z
    .string()
    .trim()
    .max(20)
    .transform((v) => v.replace(/\D/g, ""))
    .optional(),
  themeId: z.string().refine(isValidThemeId).optional(),
  whatsappMensagemTemplate: z.string().trim().max(600).optional(),
  mensagemAtendimento: z.string().trim().max(400).optional(),
});

export async function handleAdminApiRequest(
  request: Request,
  ipHash: string,
  rawPath: string,
  method: string,
): Promise<Response | null> {
  if (!rawPath.startsWith("/api/admin/") && !rawPath.startsWith("/api/gerenciamento/")) {
    return null;
  }
  const path = rawPath.startsWith("/api/gerenciamento/")
    ? `/api/admin/${rawPath.slice("/api/gerenciamento/".length)}`
    : rawPath;

  if (path === "/api/admin/session" && method === "GET") {
    return json({ ok: true, authenticated: verifyAdminSession(request) });
  }

  if (path === "/api/admin/login" && method === "POST") {
    const body = await readJson<{ accessKey?: string }>(request, 4 * 1024);
    const key = typeof body?.accessKey === "string" ? body.accessKey.trim() : "";
    if (!verifyAdminKey(key)) {
      const attempt = recordFailedAdminLogin(ipHash);
      const ev = recordSecurityEvent({
        tipo: "auth_fail",
        severidade: attempt.locked ? "critica" : "alta",
        ipHash,
        rota: path,
        detalhe: attempt.locked
          ? "IP bloqueado após 5 tentativas inválidas no Painel Admin"
          : `Tentativa inválida no Painel Admin (restam ${attempt.remaining})`,
        bloqueado: attempt.locked,
      });
      void notifySecurityAlert(ev);
      return json(
        {
          ok: false,
          error: attempt.locked
            ? "Muitas tentativas inválidas. Acesso bloqueado temporariamente."
            : `Chave de acesso inválida. Tentativas restantes: ${attempt.remaining}.`,
        },
        attempt.locked ? 429 : 401,
      );
    }

    clearFailedAdminLogin(ipHash);
    const isHttps = new URL(request.url).protocol === "https:";
    const cookie = createAdminSessionCookie(isHttps);
    return json({ ok: true }, 200, { "set-cookie": cookie });
  }

  if (path === "/api/admin/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": clearAdminSessionCookie() });
  }

  if (!verifyAdminSession(request)) {
    return json({ ok: false, error: "Sessão administrativa expirada ou não autorizada." }, 401);
  }

  if (path === "/api/admin/overview" && method === "GET") {
    return json({
      ok: true,
      summary: getDailySummary(),
      security: getSecurityStats(20),
      visitas: listRecentVisitas(15),
      drafts: listActiveDrafts(20),
      config: getSystemConfig(),
      storage: getStorageInfo(),
    });
  }

  if (path === "/api/admin/cadastros" && method === "GET") {
    const url = new URL(request.url);
    const rawStatus = url.searchParams.get("status") ?? "all";
    const status: CadastroStatus | "all" =
      rawStatus === "all" || statusSchema.safeParse(rawStatus).success
        ? (rawStatus as CadastroStatus | "all")
        : "all";
    const search = url.searchParams.get("search")?.trim();
    const page = Number(url.searchParams.get("page") ?? "1") || 1;
    const limit = Number(url.searchParams.get("limit") ?? "12") || 12;

    return json({
      ok: true,
      ...listCadastros({ status, page, limit, ...(search ? { search } : {}) }),
    });
  }

  if (path.startsWith("/api/admin/cadastros/") && method === "PATCH") {
    const id = decodeURIComponent(path.slice("/api/admin/cadastros/".length)).trim();
    if (!id) return json({ ok: false, error: "Identificador inválido." }, 400);

    const body = await readJson<{ status?: string; nota?: string }>(request, 8 * 1024);
    const parsedStatus = statusSchema.safeParse(body?.status);
    if (!parsedStatus.success) {
      return json({ ok: false, error: "Status inválido." }, 400);
    }

    const nota = typeof body?.nota === "string" ? body.nota.trim().slice(0, 300) : undefined;
    const updated = updateCadastroStatus(id, parsedStatus.data, "Painel Admin", nota);
    if (!updated) return json({ ok: false, error: "Cadastro não encontrado." }, 404);

    return json({ ok: true, cadastro: updated });
  }

  if (path === "/api/admin/brand" && method === "PUT") {
    const body = await readJson<Record<string, unknown>>(request, 16 * 1024);
    const parsed = brandUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: "Dados de configuração inválidos." }, 400);
    }
    const patch: Parameters<typeof updateSystemConfig>[0] = {};
    if (parsed.data.siteTitle !== undefined) patch.siteTitle = parsed.data.siteTitle;
    if (parsed.data.siteDescription !== undefined)
      patch.siteDescription = parsed.data.siteDescription;
    if (parsed.data.etapa3Modo !== undefined) patch.etapa3Modo = parsed.data.etapa3Modo;
    if (parsed.data.whatsappNumero !== undefined) patch.whatsappNumero = parsed.data.whatsappNumero;
    if (parsed.data.themeId !== undefined) patch.themeId = parsed.data.themeId;
    if (parsed.data.whatsappMensagemTemplate !== undefined)
      patch.whatsappMensagemTemplate = parsed.data.whatsappMensagemTemplate;
    if (parsed.data.mensagemAtendimento !== undefined)
      patch.mensagemAtendimento = parsed.data.mensagemAtendimento;
    const config = updateSystemConfig(patch);
    return json({ ok: true, config });
  }

  if (path === "/api/admin/brand/ai" && method === "POST") {
    const cfg = getSystemConfig();
    const suggestion = await generateAiTitleAndDescription(cfg.siteTitle, cfg.siteDescription);
    return json({ ok: true, ...suggestion });
  }

  if (path === "/api/admin/brand/upload" && method === "POST") {
    const body = await readJson<{ kind?: string; dataUrl?: string }>(request, 6 * 1024 * 1024);
    const validKinds: BrandAssetKind[] = ["logo", "favicon", "hero", "operacao", "fachada"];
    if (!body?.kind || !validKinds.includes(body.kind as BrandAssetKind)) {
      return json(
        { ok: false, error: "Tipo inválido (use logo, favicon, hero, operacao ou fachada)." },
        400,
      );
    }
    const kind = body.kind as BrandAssetKind;
    const match = /^data:image\/([a-zA-Z0-9+.-]+)(?:;[^;,]+)*;base64,([\s\S]+)$/.exec(
      (body.dataUrl ?? "").trim(),
    );
    if (!match) {
      return json(
        { ok: false, error: "Imagem inválida. Envie em formato PNG, JPG, WEBP ou SVG." },
        400,
      );
    }
    const rawMimeSub = match[1]!.toLowerCase();
    const ext =
      rawMimeSub === "x-icon" || rawMimeSub === "vnd.microsoft.icon"
        ? "ico"
        : rawMimeSub === "svg+xml"
          ? "svg"
          : rawMimeSub;
    const cleanB64 = match[2]!.replace(/\s+/g, "");
    const bytes = Uint8Array.from(Buffer.from(cleanB64, "base64"));
    const saved = saveBrandAsset(kind, bytes, ext);
    if (!saved.ok) {
      return json({ ok: false, error: saved.error }, 400);
    }
    return json({ ok: true, filename: saved.filename, config: getSystemConfig() });
  }

  if (path === "/api/admin/keys" && method === "GET") {
    return json({ ok: true, keys: listAccessKeys() });
  }

  if (path === "/api/admin/keys" && method === "POST") {
    const body = await readJson<{ label?: string }>(request, 4 * 1024);
    const label = typeof body?.label === "string" ? body.label : "Acesso Único";
    const created = createUniqueAccessKey(label);
    return json({ ok: true, ...created }, 201);
  }

  if (path.startsWith("/api/admin/keys/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/admin/keys/".length)).trim();
    if (!id || !revokeAccessKey(id)) {
      return json({ ok: false, error: "Chave não encontrada." }, 404);
    }
    return json({ ok: true });
  }

  if (path === "/api/admin/telegram/status" && method === "GET") {
    const diag = await getTelegramBotDiagnostics();
    return json({ ok: true, ...diag });
  }

  if (path === "/api/admin/telegram/webhook" && method === "POST") {
    const reqUrl = new URL(request.url);
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      reqUrl.protocol.replace(":", "");
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host") ||
      reqUrl.host;
    const baseUrl = `${proto}://${host}`;
    const res = await configureTelegramWebhook(baseUrl);
    if (!res.ok) {
      return json({ ok: false, error: res.error }, 400);
    }
    return json({ ok: true, webhookUrl: res.webhookUrl });
  }

  if (path === "/api/admin/telegram/test" && method === "POST") {
    const body = await readJson<{ action?: string }>(request, 2048);
    const action = body?.action === "menu" || body?.action === "pixel_test" ? body.action : "ping";
    const res = await testTelegramBotAction(action);
    if (!res.ok) {
      return json({ ok: false, error: res.error }, 400);
    }
    return json({ ok: true, detail: res.detail });
  }

  return json({ ok: false, error: "Endpoint de gerenciamento não encontrado." }, 404);
}
