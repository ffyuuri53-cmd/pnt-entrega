import { beforeEach, describe, expect, it } from "vitest";
import {
  applySecurityHeaders,
  createAdminSessionCookie,
  inspectRequestSecurity,
  recordFailedAdminLogin,
  resetSecurityStateForTests,
  verifyAdminKey,
  verifyAdminSession,
} from "@/server/security.server";
import {
  getDailySummary,
  resetStoreForTests,
  updateCadastroStatus,
  createCadastro,
  updateSystemConfig,
} from "@/server/store.server";
import { handleApiRequest } from "@/server/api-router";
import {
  buildBrandView,
  buildCadastroDetailView,
  buildCadastrosListView,
  buildChatIdInfoView,
  buildDailySummaryView,
  buildDashboardHome,
  buildEtapa3ConfigView,
  handleTelegramUpdate,
} from "@/server/telegram.server";
import { generateAiTitleAndDescription, saveBrandAsset } from "@/server/brand.server";
import { cadastroCompletoSchema } from "@/lib/validacoes";

const VALID_CADASTRO = {
  atendente_nome: "Ana Souza",
  atendente_matricula: "AT1234",
  atendente_telefone: "(11) 98765-4321",
  loja_nome: "Mercadinho Central",
  loja_cnpj: "11.222.333/0001-81",
  loja_cep: "13010-001",
  loja_cidade: "Campinas",
  loja_uf: "SP" as const,
  loja_perfil: "loja" as const,
  lead_nome: "Carlos Lima",
  lead_cpf: "529.982.247-25",
  lead_email: "carlos@loja.com.br",
  lead_telefone: "(11) 98765-4321",
  lead_interesse: "balcao" as const,
  lead_observacoes: "Horário comercial",
  consentimento: true as const,
};

describe("Blindagem, Entradas/Saídas, API e Bot Telegram", () => {
  beforeEach(() => {
    resetStoreForTests();
    resetSecurityStateForTests();
    process.env["ADMIN_ACCESS_KEY"] = "chave-super-secreta-teste";
    process.env["SESSION_SECRET"] = "segredo-sessao-teste-32bytes-ok";
  });

  it("valida schema completo de cadastro", () => {
    expect(cadastroCompletoSchema.safeParse(VALID_CADASTRO).success).toBe(true);
  });

  it("bloqueia scanners, clonadores (HTTrack) e varredura de rotas sensíveis (/.env)", () => {
    const clonerReq = new Request("http://localhost:3000/", {
      headers: { "user-agent": "HTTrack 3.49", "x-forwarded-for": "10.0.0.1" },
    });
    const res1 = inspectRequestSecurity(clonerReq);
    expect(res1.allowed).toBe(false);
    if (!res1.allowed) expect(res1.status).toBe(403);

    const probeReq = new Request("http://localhost:3000/.env", {
      headers: { "user-agent": "Mozilla/5.0", "x-forwarded-for": "10.0.0.2" },
    });
    const res2 = inspectRequestSecurity(probeReq);
    expect(res2.allowed).toBe(false);
    if (!res2.allowed) expect(res2.status).toBe(403);
  });

  it("aplica headers de blindagem (CSP, X-Frame-Options, HSTS, nosniff)", () => {
    const res = applySecurityHeaders(new Response("ok"));
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("protege painel administrativo com chave constante e bloqueio por força bruta", () => {
    expect(verifyAdminKey("chave-super-secreta-teste")).toBe(true);
    expect(verifyAdminKey("errada")).toBe(false);

    const cookie = createAdminSessionCookie(false).split(";")[0]!;
    const authedReq = new Request("http://localhost:3000/api/admin/overview", {
      headers: { cookie },
    });
    expect(verifyAdminSession(authedReq)).toBe(true);

    for (let i = 0; i < 4; i++) {
      expect(recordFailedAdminLogin("ip-hash-1").locked).toBe(false);
    }
    expect(recordFailedAdminLogin("ip-hash-1").locked).toBe(true);
  });

  it("registra entradas, saídas, cadastros via API e calcula resumo diário", async () => {
    const entryReq = new Request("http://localhost:3000/api/telemetry/entry", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        sessionId: "sess-1",
        rota: "/",
        device: "desktop",
        referrer: "direto",
      }),
    });
    const entryRes = await handleApiRequest(entryReq, "hash1");
    expect(entryRes?.status).toBe(200);

    const cadReq = new Request("http://localhost:3000/api/cadastros", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify(VALID_CADASTRO),
    });
    const cadRes = await handleApiRequest(cadReq, "hash1");
    expect(cadRes?.status).toBe(201);
    const cadJson = (await cadRes!.json()) as { ok: boolean; protocolo: string };
    expect(cadJson.ok).toBe(true);
    expect(cadJson.protocolo).toMatch(/^PP-\d{8}-[A-F0-9]{4}$/);

    const exitReq = new Request("http://localhost:3000/api/telemetry/exit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ sessionId: "sess-1", duracaoSegundos: 45, converteu: true }),
    });
    await handleApiRequest(exitReq, "hash1");

    const resumo = getDailySummary();
    expect(resumo.entradas).toBe(1);
    expect(resumo.saidas).toBe(1);
    expect(resumo.cadastrosHoje).toBe(1);
    expect(resumo.taxaConversao).toBe(100);
  });

  it("gera painel inteligente por botões do Telegram e histórico de ações", () => {
    const created = createCadastro(VALID_CADASTRO, "hash-tg");
    const updated = updateCadastroStatus(created.id, "aprovado", "Telegram (@admin)");
    expect(updated?.status).toBe("aprovado");
    expect(updated?.historico.length).toBe(2);

    const home = buildDashboardHome();
    expect(home.text).toContain("PAINEL PRIVADO");
    expect(home.reply_markup.inline_keyboard.length).toBeGreaterThanOrEqual(4);

    const sum = buildDailySummaryView();
    expect(sum.text).toContain("RESUMO DIÁRIO");

    const list = buildCadastrosListView("aprovado", 1);
    expect(list.text).toContain(created.protocolo);

    const detail = buildCadastroDetailView(updated!);
    expect(detail.text).toContain("Cadastro Aprovado");
  });

  it("alterna modo da Etapa 3 e WhatsApp pelo Bot e retorna na API", async () => {
    updateSystemConfig({ etapa3Modo: "whatsapp", whatsappNumero: "11999998888" });
    const cfgView = buildEtapa3ConfigView();
    expect(cfgView.text).toContain("Enviar para WhatsApp");

    const pubRes = await handleApiRequest(
      new Request("http://localhost:3000/api/config/public"),
      "hash-cfg",
    );
    const pubJson = (await pubRes!.json()) as { etapa3Modo: string; whatsappConfigurado: boolean };
    expect(pubJson.etapa3Modo).toBe("whatsapp");
    expect(pubJson.whatsappConfigurado).toBe(true);

    const cadReq = new Request("http://localhost:3000/api/cadastros", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify(VALID_CADASTRO),
    });
    const cadRes = await handleApiRequest(cadReq, "hash-cfg");
    const cadJson = (await cadRes!.json()) as { etapa3Modo: string; whatsappUrl: string | null };
    expect(cadJson.etapa3Modo).toBe("whatsapp");
    expect(cadJson.whatsappUrl).toContain("https://wa.me/5511999998888");
  });

  it("salva logo/favicon, gera título/descrição com IA e serve na API pública", async () => {
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const savedLogo = saveBrandAsset("logo", fakePng, "png");
    const savedFav = saveBrandAsset("favicon", fakePng, "png");
    expect(savedLogo.ok).toBe(true);
    expect(savedFav.ok).toBe(true);

    const ai = await generateAiTitleAndDescription("Antigo", "Desc");
    expect(ai.title.length).toBeGreaterThan(10);
    expect(ai.description.length).toBeGreaterThan(20);
    updateSystemConfig({ siteTitle: ai.title, siteDescription: ai.description });

    const brandView = buildBrandView();
    expect(brandView.text).toContain("APARÊNCIA, IA & PREVIEW REAL");

    const logoRes = await handleApiRequest(
      new Request("http://localhost:3000/api/brand/logo"),
      "hash-b",
    );
    expect(logoRes?.status).toBe(200);
    expect(logoRes?.headers.get("content-type")).toBe("image/png");

    const pubRes = await handleApiRequest(
      new Request("http://localhost:3000/api/config/public"),
      "hash-b",
    );
    const pubJson = (await pubRes!.json()) as {
      siteTitle: string;
      hasCustomLogo: boolean;
      hasCustomFavicon: boolean;
    };
    expect(pubJson.siteTitle).toBe(ai.title);
    expect(pubJson.hasCustomLogo).toBe(true);
    expect(pubJson.hasCustomFavicon).toBe(true);
  });

  it("autentica no painel /api/admin e gerencia cadastros e marca", async () => {
    const created = createCadastro(VALID_CADASTRO, "hash-admin-test");

    const unauthRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/overview"),
      "hash-admin-1",
    );
    expect(unauthRes?.status).toBe(401);

    const loginRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ accessKey: "chave-super-secreta-teste" }),
      }),
      "hash-admin-1",
    );
    expect(loginRes?.status).toBe(200);
    const cookie = loginRes?.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toContain("pp_admin_session=");

    const patchRes = await handleApiRequest(
      new Request(`http://localhost:3000/api/admin/cadastros/${created.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
          cookie,
        },
        body: JSON.stringify({ status: "aprovado", nota: "Aprovado no painel" }),
      }),
      "hash-admin-1",
    );
    expect(patchRes?.status).toBe(200);
    const patchJson = (await patchRes!.json()) as { ok: boolean; cadastro: { status: string } };
    expect(patchJson.ok).toBe(true);
    expect(patchJson.cadastro.status).toBe("aprovado");

    const keyCreateRes = await handleApiRequest(
      new Request("http://localhost:3000/api/gerenciamento/keys", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
          cookie,
        },
        body: JSON.stringify({ label: "Operador Teste" }),
      }),
      "hash-admin-1",
    );
    expect(keyCreateRes?.status).toBe(201);
    const keyJson = (await keyCreateRes!.json()) as { ok: boolean; plainKey: string };
    expect(keyJson.ok).toBe(true);
    expect(keyJson.plainKey.startsWith("pc_")).toBe(true);
    expect(verifyAdminKey(keyJson.plainKey)).toBe(true);
  });

  it("identifica ID de canal/grupo e responde comandos /id, /lead e /entradas no bot", async () => {
    const info = buildChatIdInfoView(
      { id: -10099887766, type: "supergroup", title: "Grupo Leads" },
      { id: -10011223344, type: "channel", title: "Canal Oficial", username: "canalleads" },
    );
    expect(info).toContain("-10099887766");
    expect(info).toContain("-10011223344");
    expect(info).toContain("@canalleads");

    const chRes = await handleTelegramUpdate({
      channel_post: {
        message_id: 10,
        chat: { id: -100555444, type: "channel", title: "Canal Teste" },
        text: "/id",
      },
    });
    expect(chRes.handled).toBe(true);

    const created = createCadastro(VALID_CADASTRO, "hash-bot-lead");
    process.env["TELEGRAM_CHAT_ID"] = "999111";
    const leadRes = await handleTelegramUpdate({
      message: {
        message_id: 11,
        chat: { id: 999111, type: "private" },
        text: `/lead ${created.protocolo}`,
      },
    });
    expect(leadRes.handled).toBe(true);

    const entRes = await handleTelegramUpdate({
      message: {
        message_id: 12,
        chat: { id: 999111, type: "private" },
        text: "/entradas",
      },
    });
    expect(entRes.handled).toBe(true);
  });

  it("registra pixel de cliques e calcula taxa de conversao por clique", async () => {
    const clickRes = await handleApiRequest(
      new Request("http://localhost:3000/api/telemetry/click", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          evento: "cta_hero",
          sessionId: "sess-click-1",
          rota: "/",
          device: "mobile",
        }),
      }),
      "hash-click-1",
    );
    expect(clickRes?.status).toBe(200);
    const sum = getDailySummary();
    expect(sum.cliquesHoje).toBeGreaterThanOrEqual(1);
    expect(sum.cliquesPorEvento.cta_hero).toBeGreaterThanOrEqual(1);
  });
});
