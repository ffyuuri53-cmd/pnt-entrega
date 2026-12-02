import { z } from "zod";

export const soDigitos = (v: string) => v.replace(/\D/g, "");

export function cpfValido(valor: string): boolean {
  const c = soDigitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base: string, peso: number) => {
    let soma = 0;
    for (const d of base) soma += Number(d) * peso--;
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}

export function cnpjValido(valor: string): boolean {
  const c = soDigitos(valor);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base: string) => {
    const pesos =
      base.length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = [...base].reduce((s, d, i) => s + Number(d) * pesos[i]!, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
}

export function telefoneValido(valor: string): boolean {
  const t = soDigitos(valor);
  if (t.length !== 10 && t.length !== 11) return false;
  if (Number(t.slice(0, 2)) < 11) return false;
  if (t.length === 11 && t[2] !== "9") return false;
  return !/^(\d)\1+$/.test(t);
}

export const mascaraCPF = (v: string) =>
  soDigitos(v)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
export const mascaraCNPJ = (v: string) =>
  soDigitos(v)
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
export const mascaraTelefone = (v: string) => {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
};
export const mascaraCEP = (v: string) =>
  soDigitos(v)
    .slice(0, 8)
    .replace(/(\d{5})(\d)/, "$1-$2");

const nome = z
  .string()
  .trim()
  .min(3, "Mínimo de 3 letras")
  .max(80, "Máximo de 80 caracteres")
  .regex(/^[A-Za-zÀ-ÿ' ]+$/, "Use apenas letras")
  .refine((v) => v.split(/\s+/).length >= 2, "Informe nome e sobrenome");
const telefone = z.string().refine(telefoneValido, "Telefone inválido — use DDD + número");

export const etapaAtendente = z.object({
  atendente_nome: nome,
  atendente_matricula: z
    .string()
    .trim()
    .transform((v) => v || "AUTO")
    .refine((v) => /^[A-Za-z0-9]{4,12}$/.test(v), "De 4 a 12 letras ou números, sem espaços"),
  atendente_telefone: telefone,
});

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const etapaLoja = z.object({
  loja_nome: z
    .string()
    .trim()
    .min(2, "Informe o nome da loja")
    .max(100, "Máximo de 100 caracteres"),
  loja_cnpj: z.string().refine(cnpjValido, "CNPJ inválido"),
  loja_cep: z.string().refine((v) => soDigitos(v).length === 8, "CEP deve ter 8 números"),
  loja_cidade: z.string().trim().min(2, "Informe a cidade").max(80),
  loja_uf: z.enum(UFS, { message: "Selecione o estado" }),
  loja_perfil: z.enum(["loja", "logistica"], { message: "Escolha um perfil" }),
});

export const etapaLead = z.object({
  lead_nome: nome,
  lead_cpf: z.string().refine(cpfValido, "CPF inválido"),
  lead_email: z.string().trim().max(255).email("E-mail inválido"),
  lead_telefone: telefone,
  lead_interesse: z.enum(["balcao", "sacas", "domicilio"], { message: "Escolha um serviço" }),
  lead_observacoes: z.string().trim().max(500, "Máximo de 500 caracteres").optional(),
  consentimento: z.literal(true, { message: "É preciso aceitar para continuar" }),
});

export const cadastroCompletoSchema = etapaAtendente.merge(etapaLoja).merge(etapaLead);
export type CadastroInput = z.infer<typeof cadastroCompletoSchema>;
