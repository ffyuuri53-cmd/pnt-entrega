import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  getBrandAssetFromStore,
  getSystemConfig,
  setBrandAssetInStore,
  updateSystemConfig,
} from "./store.server";

const execFileAsync = promisify(execFile);
const BRAND_DIR = path.resolve(process.cwd(), "data", "brand");
const TMP_BRAND_DIR = path.join(os.tmpdir(), "ponto-parceiro-brand");
const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const brandMemoryCache = new Map<BrandAssetKind, { bytes: Buffer; mime: string }>();

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
};

export type BrandAssetKind = "logo" | "favicon" | "hero" | "operacao" | "fachada";

const FALLBACK_PUBLIC_PATH: Record<BrandAssetKind, { file: string; mime: string }> = {
  logo: { file: "logo.png", mime: "image/png" },
  favicon: { file: "favicon.png", mime: "image/png" },
  hero: { file: path.join("images", "hero-ponto-coleta.jpg"), mime: "image/jpeg" },
  operacao: { file: path.join("images", "operacao-pacotes.jpg"), mime: "image/jpeg" },
  fachada: { file: path.join("images", "fachada-parceiro.jpg"), mime: "image/jpeg" },
};

export function saveBrandAsset(
  kind: BrandAssetKind,
  bytes: Uint8Array,
  ext: string,
): { ok: true; filename: string } | { ok: false; error: string } {
  const cleanExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
  const mime = MIME_BY_EXT[cleanExt];
  if (!mime) {
    return { ok: false, error: "Formato não suportado. Use PNG, JPG, WEBP, ICO ou SVG." };
  }
  if (bytes.byteLength === 0 || bytes.byteLength > 4 * 1024 * 1024) {
    return { ok: false, error: "Imagem deve ter entre 1 byte e 4 MB." };
  }

  const filename = `${kind}.${cleanExt}`;
  const buffer = Buffer.from(bytes);
  brandMemoryCache.set(kind, { bytes: buffer, mime });
  setBrandAssetInStore(kind, buffer.toString("base64"), mime);

  for (const dir of [BRAND_DIR, TMP_BRAND_DIR]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(path.join(dir, filename), buffer);
      break;
    } catch {
      // Fallback para diretório temporário em ambientes read-only (ex.: Vercel)
    }
  }

  if (kind === "logo") updateSystemConfig({ logoFile: filename });
  else if (kind === "favicon") updateSystemConfig({ faviconFile: filename });
  else if (kind === "hero") updateSystemConfig({ heroFile: filename });
  else if (kind === "operacao") updateSystemConfig({ operacaoFile: filename });
  else updateSystemConfig({ fachadaFile: filename });
  return { ok: true, filename };
}

export function readBrandAsset(kind: BrandAssetKind): { bytes: Buffer; mime: string } | null {
  const cached = brandMemoryCache.get(kind);
  if (cached) return cached;

  const stored = getBrandAssetFromStore(kind);
  if (stored?.base64) {
    const bytes = Buffer.from(stored.base64, "base64");
    const entry = { bytes, mime: stored.mime };
    brandMemoryCache.set(kind, entry);
    return entry;
  }

  const cfg = getSystemConfig();
  const filename =
    kind === "logo"
      ? cfg.logoFile
      : kind === "favicon"
        ? cfg.faviconFile
        : kind === "hero"
          ? cfg.heroFile
          : kind === "operacao"
            ? cfg.operacaoFile
            : cfg.fachadaFile;
  if (filename) {
    for (const dir of [TMP_BRAND_DIR, BRAND_DIR]) {
      const fullPath = path.join(dir, path.basename(filename));
      if (fs.existsSync(fullPath)) {
        const ext = path.extname(filename).slice(1).toLowerCase();
        const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";
        return { bytes: fs.readFileSync(fullPath), mime };
      }
    }
  }

  const fb = FALLBACK_PUBLIC_PATH[kind];
  const fallbackPath = path.join(PUBLIC_DIR, fb.file);
  if (fs.existsSync(fallbackPath)) {
    return { bytes: fs.readFileSync(fallbackPath), mime: fb.mime };
  }
  return null;
}

const AI_COPY_SUGGESTIONS = [
  {
    title: "Ponto Parceiro — Ganhe por cada pacote na sua loja",
    description:
      "Transforme seu comércio em ponto de coleta oficial no bairro. Cadastro rápido pelo celular em 3 passos.",
  },
  {
    title: "Seja um Ponto de Coleta Oficial — Mais movimento na sua loja",
    description:
      "Receba e entregue pacotes no balcão, aumente o fluxo de clientes e tenha renda extra todo mês.",
  },
  {
    title: "Ponto Parceiro Express — Cadastre sua loja pelo celular",
    description:
      "Operação simples, padrão amarelo de entregas e acompanhamento completo. Faça seu pré-cadastro agora.",
  },
  {
    title: "Agência de Entregas no seu Bairro — Ponto Parceiro",
    description:
      "Atraia compradores todos os dias guardando e entregando pacotes com segurança e agilidade.",
  },
];

let aiSuggestionIdx = 0;

export async function generateAiTitleAndDescription(
  currentTitle: string,
  currentDesc: string,
): Promise<{ title: string; description: string; source: "gemini" | "smart_engine" }> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (apiKey) {
    try {
      const prompt = [
        "Gere 1 título curto (máximo 65 caracteres) e 1 descrição objetiva (máximo 140 caracteres) em português do Brasil",
        "para uma landing page mobile de cadastro de lojas como Ponto de Coleta de entregas (estilo moderno e confiável).",
        `Título atual: "${currentTitle}". Descrição atual: "${currentDesc}".`,
        'Responda APENAS JSON válido no formato: {"title":"...","description":"..."}',
      ].join(" ");

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const match = /\{[\s\S]*\}/.exec(raw);
        if (match) {
          const parsed = JSON.parse(match[0]) as { title?: string; description?: string };
          if (parsed.title && parsed.description) {
            return {
              title: parsed.title.trim().slice(0, 120),
              description: parsed.description.trim().slice(0, 220),
              source: "gemini",
            };
          }
        }
      }
    } catch {
      // Fallback para o motor inteligente local
    }
  }

  aiSuggestionIdx = (aiSuggestionIdx + 1) % AI_COPY_SUGGESTIONS.length;
  const pick = AI_COPY_SUGGESTIONS[aiSuggestionIdx]!;
  return { ...pick, source: "smart_engine" };
}

function findHeadlessBrowser(): string | null {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export async function captureMobileSiteScreenshot(
  targetUrl = `http://127.0.0.1:${process.env["PORT"] ?? "3050"}/`,
): Promise<{ ok: true; bytes: Buffer } | { ok: false; error: string }> {
  const browser = findHeadlessBrowser();
  if (!browser) {
    return { ok: false, error: "Navegador headless (Chrome/Edge) não encontrado no servidor." };
  }
  if (!fs.existsSync(BRAND_DIR)) {
    fs.mkdirSync(BRAND_DIR, { recursive: true });
  }
  const outPath = path.join(BRAND_DIR, "preview-mobile.png");

  try {
    await execFileAsync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--hide-scrollbars",
        "--window-size=390,844",
        "--virtual-time-budget=2500",
        `--screenshot=${outPath}`,
        targetUrl,
      ],
      { timeout: 20_000 },
    );

    if (!fs.existsSync(outPath)) {
      return { ok: false, error: "Screenshot não foi gerado." };
    }
    return { ok: true, bytes: fs.readFileSync(outPath) };
  } catch (err) {
    console.error("[Brand] Erro ao capturar screenshot mobile:", err);
    return { ok: false, error: "Falha ao capturar print do site." };
  }
}
