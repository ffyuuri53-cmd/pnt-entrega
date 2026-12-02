export type BrandThemeId = "ml-express" | "azul-royal" | "esmeralda-tech" | "grafite-ambar";

export interface BrandTheme {
  id: BrandThemeId;
  nome: string;
  descricao: string;
  preview: [string, string, string];
  vars: {
    "--brand": string;
    "--brand-foreground": string;
    "--primary": string;
    "--primary-foreground": string;
    "--ink": string;
    "--ink-foreground": string;
  };
}

export const BRAND_THEMES: Record<BrandThemeId, BrandTheme> = {
  "ml-express": {
    id: "ml-express",
    nome: "Amarelo & Azul Confiança",
    descricao: "Paleta oficial da marca — alto contraste e energia",
    preview: ["#FFE600", "#1E3A8A", "#111827"],
    vars: {
      "--brand": "oklch(0.89 0.18 95)",
      "--brand-foreground": "oklch(0.2 0.04 260)",
      "--primary": "oklch(0.45 0.18 262)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--ink": "oklch(0.19 0.04 262)",
      "--ink-foreground": "oklch(0.98 0 0)",
    },
  },
  "azul-royal": {
    id: "azul-royal",
    nome: "Azul Corporativo & Ciano",
    descricao: "Visual tech moderno para atendimento e suporte",
    preview: ["#0EA5E9", "#1D4ED8", "#0F172A"],
    vars: {
      "--brand": "oklch(0.74 0.15 225)",
      "--brand-foreground": "oklch(0.16 0.03 245)",
      "--primary": "oklch(0.48 0.2 260)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--ink": "oklch(0.17 0.03 255)",
      "--ink-foreground": "oklch(0.98 0 0)",
    },
  },
  "esmeralda-tech": {
    id: "esmeralda-tech",
    nome: "Esmeralda & Grafite",
    descricao: "Logística ágil, limpa e sustentável",
    preview: ["#10B981", "#047857", "#111827"],
    vars: {
      "--brand": "oklch(0.72 0.17 162)",
      "--brand-foreground": "oklch(0.15 0.03 162)",
      "--primary": "oklch(0.5 0.15 162)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--ink": "oklch(0.18 0.02 220)",
      "--ink-foreground": "oklch(0.98 0 0)",
    },
  },
  "grafite-ambar": {
    id: "grafite-ambar",
    nome: "Grafite Premium & Âmbar",
    descricao: "Elegância executiva com destaque dourado",
    preview: ["#F59E0B", "#334155", "#09090B"],
    vars: {
      "--brand": "oklch(0.78 0.17 75)",
      "--brand-foreground": "oklch(0.18 0.03 75)",
      "--primary": "oklch(0.42 0.04 250)",
      "--primary-foreground": "oklch(0.99 0 0)",
      "--ink": "oklch(0.14 0.01 260)",
      "--ink-foreground": "oklch(0.98 0 0)",
    },
  },
};

export function isValidThemeId(id: unknown): id is BrandThemeId {
  return typeof id === "string" && id in BRAND_THEMES;
}

export function applyBrandTheme(themeId?: string | null): void {
  if (typeof document === "undefined") return;
  const theme = isValidThemeId(themeId) ? BRAND_THEMES[themeId] : BRAND_THEMES["ml-express"];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) {
    root.style.setProperty(k, v);
  }
}
