# Ponto Parceiro — Sistema Avançado de Cadastro & Gestão

Sistema completo para captação, validação e gestão de Pontos de Coleta Parceiros, com:

- Cadastro simplificado em etapas com preenchimento automático de CEP (ViaCEP) e validação CPF/CNPJ/Telefone
- Rastreamento inteligente de entradas e saídas do site + resumo diário
- Bot Telegram com notificações organizadas, histórico de ações e dashboard interativo por botões (edição na mesma mensagem)
- Painel Administrativo protegido (`/painel`)
- Blindagem de segurança em camadas (headers CSP/HSTS, rate-limiting, detecção de scanners/clonagem, isolamento de credenciais)

## Scripts

```bash
npm install
npm run dev
npm run build
npm test
```
