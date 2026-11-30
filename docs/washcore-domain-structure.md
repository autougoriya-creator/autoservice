# Структура доменов Washcore

## Решение

**`demo.washcore.ru` = рабочая точка тестового контура** (`slug=demo`).  
Тот же tenant UX, что у боевых моек. Отдельного demo-only UI нет.

| Хост | mode | Назначение |
| --- | --- | --- |
| `washcore.ru` / `www` | marketing | сверху «Войти» + «Открыть демо», по центру вход клиента |
| `demo.washcore.ru` | tenant `demo` | тестовый контур |
| `{slug}.washcore.ru` | tenant | боевая точка |
| localhost / IP | tenant `demo` | разработка |

Код: `src/lib/site-mode.ts`.

```mermaid
flowchart LR
  apex["washcore.ru"] --> marketing["витрина"]
  demo["demo.washcore.ru"] --> tenant["tenant UX"]
  slug["{slug}.washcore.ru"] --> tenant
  tenant --> cabinets["owner / staff / client"]
```
