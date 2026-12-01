CREATE TABLE public.cadastros_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  atendente_nome text NOT NULL CHECK (char_length(atendente_nome) BETWEEN 3 AND 80),
  atendente_matricula text NOT NULL CHECK (atendente_matricula ~ '^[A-Za-z0-9]{4,12}$'),
  atendente_telefone text NOT NULL CHECK (atendente_telefone ~ '^[0-9]{10,11}$'),
  loja_nome text NOT NULL CHECK (char_length(loja_nome) BETWEEN 2 AND 100),
  loja_cnpj text NOT NULL CHECK (loja_cnpj ~ '^[0-9]{14}$'),
  loja_cep text NOT NULL CHECK (loja_cep ~ '^[0-9]{8}$'),
  loja_cidade text NOT NULL CHECK (char_length(loja_cidade) BETWEEN 2 AND 80),
  loja_uf text NOT NULL CHECK (loja_uf ~ '^[A-Z]{2}$'),
  loja_perfil text NOT NULL CHECK (loja_perfil IN ('loja','logistica')),
  lead_nome text NOT NULL CHECK (char_length(lead_nome) BETWEEN 3 AND 80),
  lead_cpf text NOT NULL CHECK (lead_cpf ~ '^[0-9]{11}$'),
  lead_email text NOT NULL CHECK (char_length(lead_email) <= 255 AND lead_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  lead_telefone text NOT NULL CHECK (lead_telefone ~ '^[0-9]{10,11}$'),
  lead_interesse text NOT NULL CHECK (lead_interesse IN ('balcao','sacas','domicilio')),
  lead_observacoes text CHECK (lead_observacoes IS NULL OR char_length(lead_observacoes) <= 500),
  consentimento boolean NOT NULL CHECK (consentimento = true)
);
GRANT INSERT ON public.cadastros_leads TO anon, authenticated;
GRANT ALL ON public.cadastros_leads TO service_role;
ALTER TABLE public.cadastros_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Qualquer visitante pode enviar cadastro" ON public.cadastros_leads FOR INSERT TO anon, authenticated WITH CHECK (true);