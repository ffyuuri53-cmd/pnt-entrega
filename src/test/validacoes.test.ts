import { describe, it, expect } from "vitest";
import { cpfValido, cnpjValido, telefoneValido } from "@/lib/validacoes";

describe("validações", () => {
  it("CPF com dígitos corretos passa e incorreto falha", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
  });
  it("CNPJ com dígitos corretos passa e incorreto falha", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
  });
  it("celular exige DDD e nono dígito", () => {
    expect(telefoneValido("(11) 98765-4321")).toBe(true);
    expect(telefoneValido("(11) 88765-4321")).toBe(false);
    expect(telefoneValido("(05) 98765-4321")).toBe(false);
  });
});
