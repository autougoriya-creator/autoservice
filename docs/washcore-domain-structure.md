# Структура доменов и входа Washcore

## Целевая модель: единая точка входа

Поддомен **не** главный способ войти. Пользователь заходит на **`washcore.ru`**, вводит email + пароль — система сама определяет мойку и роль через Membership.  
Если у владельца **несколько моек** — один логин и выбор организации после входа (без смены поддомена).

| Кто | Вход | После логина |
| --- | --- | --- |
| Клиент | центр витрины / `/login` | `/client` |
| Сотрудник | сверху «Войти» / `/login` | `/owner/my-work` |
| Админ / владелец | сверху «Войти» / `/login` | `/owner` |

`demo.washcore.ru` — ярлык тестового тенанта `slug=demo`, не отдельная логика входа.

```mermaid
flowchart LR
  portal["washcore.ru"] --> login["/login"]
  login --> org["Organization + Role"]
  org --> cabinets["/client · /owner · /my-work"]
```

Канон подробнее: Project store `docs/washcore-domain-structure.md`.
