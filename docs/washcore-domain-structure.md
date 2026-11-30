# Структура доменов Washcore

Каноническая копия также в Project store: `docs/washcore-domain-structure.md`.

## Решение: поддомен `demo` оставляем

Пароль на демо не заменяет разделение хостов. URL показа: `https://demo.washcore.ru`.

## Карта хостов

| Хост | Режим | Назначение |
| --- | --- | --- |
| `washcore.ru` / `www` | витрина (цель); сейчас временно demo | маркетинг |
| `demo.washcore.ru` | **demo** | живое демо, email + пароль |
| `{slug}.washcore.ru` | **tenant** | рабочая точка |
| localhost / IP | **demo** | разработка |

Код: `src/lib/site-mode.ts`.

```mermaid
flowchart TB
  apex["washcore.ru / www"] --> mode{"resolveSiteContext"}
  demo["demo.washcore.ru"] --> mode
  tenant["{slug}.washcore.ru"] --> mode
  mode -->|demo| demoUI["Лендинг демо + /login"]
  mode -->|tenant| tenantUI["Клиент по центру · staff сверху"]
  demoUI --> cabinets["/owner · /my-work · /client"]
  tenantUI --> cabinets
```
