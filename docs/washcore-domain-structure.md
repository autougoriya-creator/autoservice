# Структура доменов Washcore

Каноническая копия: Project store `docs/washcore-domain-structure.md`.

## Решение

**`demo.washcore.ru` = рабочая точка тестового контура** (`slug=demo`), тот же UX что у боевых тенантов.  
Отдельный «демо-only» режим UI не нужен — так тестируем реальный контур.

| Хост | Назначение |
| --- | --- |
| `washcore.ru` / `www` | витрина (цель) |
| `demo.washcore.ru` | тестовый тенант |
| `{slug}.washcore.ru` | рабочая точка клиента |

```mermaid
flowchart LR
  demo["demo.washcore.ru"] --> tenant["tenant UX"]
  slug["{slug}.washcore.ru"] --> tenant
  tenant --> cabinets["owner / staff / client"]
```

Код сейчас ещё делит `mode: demo | tenant` — цель: `demo.` → tenant `demo`.
