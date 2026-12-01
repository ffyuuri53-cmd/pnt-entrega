# Project Rules

- Lead form submissions are validated on both client and server (`src/lib/validacoes.ts` + server API) and persisted securely.
- Field validation (CPF/CNPJ check digits, BR phone) lives in `src/lib/validacoes.ts` with tests in `src/test/validacoes.test.ts`.
- Sensitive credentials (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_ACCESS_KEY`, `SESSION_SECRET`) must remain strictly server-side (`process.env`) and never exposed with `VITE_`.
