# Структура доменов и входа WashCore

Зафиксировано: 2026-11-30.

- **`washcore.ru`** — приветствие сервиса + «Войти» для сотрудников/владельца (email).
- **`{slug}.washcore.ru`** — клиенты этой мойки (телефон, регистрация, запись).
- **`demo.washcore.ru`** — демо-мойка (org `slug=demo`), тот же клиентский паттерн.
- `www.` → apex / `www.demo.` → `demo.`

Подробнее в Project store: `docs/washcore-domain-structure.md`.
