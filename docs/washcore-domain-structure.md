# Структура доменов и входа Washcore

## Единая точка входа

Поддомен **`demo.` не используем**. Демо = обычная организация `slug=demo` + демо-пользователи.

| Кто | Вход на `washcore.ru` | После логина |
| --- | --- | --- |
| Клиент | по центру «Войти как клиент» | `/client` |
| Сотрудник / админ / владелец | сверху «Войти» | `/owner` или `/my-work` |
| Владелец нескольких моек | тот же `/login` | выбор организации (далее) |

`demo.washcore.ru` → 308 на `washcore.ru` (`src/proxy.ts`).

```mermaid
flowchart LR
  portal["washcore.ru"] --> login["/login"]
  login --> org["Membership → Organization"]
  org --> cabinets["/client · /owner · /my-work"]
```
