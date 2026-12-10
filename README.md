# CROSTA — система заказов пиццы

![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4?style=flat-square&logo=dotnet)
![ASP.NET Core](https://img.shields.io/badge/ASP.NET%20Core-Minimal%20API-512BD4?style=flat-square)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![xUnit](https://img.shields.io/badge/Tests-49%20xUnit%20%2B%20E2E-2ea44f?style=flat-square)

Веб-приложение для оформления, отслеживания и обработки заказов пиццы на **ASP.NET Core 8** и **PostgreSQL 16**.  
Индивидуальный проект **Махвиладзе Давида Васильевича**, группа **415** (учебная практика **УП.02**, модуль **ПМ.02**).

---

## Возможности системы

- **Гость и клиент**
  - Каталог пицц с поиском (`ILIKE` + GIN-индексы `pg_trgm`), фильтрами по категории, размеру и составу.
  - Настройка состава позиции: добавление и исключение ингредиентов, выбор диаметра (`S`, `M`, `L`), автоматический расчёт цены на клиенте и сервере.
  - Гостевое оформление заказа и личный кабинет с историей, повтором заказа и бонусной программой.
  - Поддержка промокодов (например, `CROSTA10` — скидка 10%), бесплатная доставка от `€25`, самовывоз и курьерская доставка, демонстрационная оплата картой/кошельком.
  - Отслеживание статуса заказа по номеру, отмена до передачи в печь, уведомления по email (SMTP / Mailpit).
  - Светлая и тёмная темы оформления, адаптивный интерфейс от `390 px`.
- **Оператор кухни**
  - Живая очередь заказов с автообновлением и проверкой допустимых переходов статусов на сервере.
- **Менеджер смены**
  - Управление каталогом пицц, ингредиентами, стоп-листом, промокодами, рассылкой акций по согласию и учётными записями сотрудников.
  - Аналитика по выполненным заказам (выручка, средний чек, среднее время выполнения, топ пицц) и экспорт отчётов в **Excel (XLSX)** и **PDF** (через печать браузера).

---

## Превью интерфейса

<table>
  <tr>
    <td><img src="docs/screenshots/catalog-light.png" alt="Витрина CROSTA — светлая тема" /></td>
    <td><img src="docs/screenshots/catalog-dark.png" alt="Витрина CROSTA — тёмная тема" /></td>
  </tr>
  <tr>
    <td align="center">Витрина и промо-акции (светлая тема)</td>
    <td align="center">Витрина и меню (тёмная тема)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/checkout.png" alt="Корзина и оформление заказа" /></td>
    <td><img src="docs/screenshots/admin.png" alt="Панель персонала и отчёты" /></td>
  </tr>
  <tr>
    <td align="center">Корзина, промокод и оформление заказа</td>
    <td align="center">Панель персонала, статистика и очередь</td>
  </tr>
</table>

<details>
<summary>Мобильная версия (390 px)</summary>
<p align="center">
  <img src="docs/screenshots/catalog-mobile.png" alt="Мобильная версия витрины CROSTA" width="320" />
</p>
</details>

---

## Технологический стек

| Слой | Технологии |
|---|---|
| **Backend** | C# / .NET 8, ASP.NET Core Minimal API, Cookie Auth, Rate Limiting |
| **База данных** | PostgreSQL 16, Npgsql (`NpgsqlBatch`, транзакции), `pg_trgm` GIN-индексы |
| **Frontend** | HTML5, Vanilla JavaScript, Tailwind CSS 3.4, локальные шрифты (`Inter`, `Playfair Display`) и SVG-спрайты |
| **Почта и отчёты** | Фоновый SMTP-аутбокс (`SmtpClient` + `Mailpit` локально), встроенная генерация XLSX |
| **Тестирование** | xUnit + Coverlet, Python API acceptance-скрипт, Playwright (Edge/Chrome) |

---

## Структура проекта

```text
PizzaOrderSystem/
├── Controllers/
│   └── CrostaApi.cs              # HTTP-маршруты каталога, заказов, профилей и администрирования
├── Data/
│   ├── PizzaRepository*.cs       # Асинхронные запросы к PostgreSQL и транзакции
├── Database/
│   ├── schema_and_seed.sql       # DDL-схема PostgreSQL и начальный каталог
│   └── demo.html                 # Автономный HTML-снимок схемы и выборки БД
├── Models/
│   └── DomainModels.cs           # DTO, модели запросов и доменные записи
├── Services/
│   ├── OrderPricing.cs           # Серверный расчёт сумм, скидок, бонусов и машина состояний
│   ├── MailOutbox.cs             # Фоновая SMTP-отправка писем
│   └── ReportWorkbook.cs         # Формирование отчёта в формате XLSX
├── Tests/
│   └── OrderPricingTests.cs      # Модульные тесты xUnit (33 теста)
├── PracticeTasks/                # Индивидуальные задания практики по датам (КТП)
│   ├── StringDigitTasksWinForms/ # 16.11: WinForms (нечётные цифры числа X и слова с точкой)
│   ├── Point2DWinForms/          # 17.11: WinForms (структура Point2D, поиск макс. удалённой точки)
│   ├── PizzaManagerTools/        # 02.12: консольный модуль управления меню пиццерии (PizzaItem)
│   └── PracticeTasks.Tests/      # Модульные тесты xUnit для заданий практики (16 тестов)
├── docs/
│   ├── Practice.md               # Требования, Use Case, ER и UML модели
│   ├── Verification.md           # Методика проверок, замеры производительности и отладка
│   ├── diagrams/                 # Векторные диаграммы (SVG)
│   └── screenshots/              # Актуальные скриншоты интерфейса
├── scripts/
│   ├── check_api.py              # Сквозная проверка API и PostgreSQL
│   ├── check_browser.cjs         # Браузерные E2E-проверки через Playwright
│   ├── export_database.py        # Генерация обезличенного снимка Database/demo.html
│   ├── benchmark_api.py          # Замер HTTP p50/p95
│   └── benchmark_postgres.sql    # Замер поиска с GIN-индексами pg_trgm
├── wwwroot/                      # Статический фронтенд (SPA, стили, шрифты, иконки, фото пицц)
├── compose.yaml                  # Контейнеры PostgreSQL 16 и Mailpit
├── CROSTA.sln                    # Решение Visual Studio
└── PizzaOrderSystem.csproj       # Конфигурация проекта .NET 8
```

---

## Быстрый старт

Требуются **.NET 8 SDK** и **Docker Desktop** (Linux-контейнеры). Выполните в PowerShell из корня репозитория:

```powershell
docker compose --profile mail up -d --wait
dotnet run --project PizzaOrderSystem.csproj
```

После запуска:
- Приложение: [http://localhost:5180/](http://localhost:5180/)
- Почтовый ящик **Mailpit**: [http://localhost:58025/](http://localhost:58025/)
- **PostgreSQL**: `127.0.0.1:55432` (база `crosta`, пользователь `crosta`)

Схема и начальный каталог загружаются автоматически при первом старте; данные сохраняются в именованном томе Docker.

### Учебные учётные записи (профиль `Development`)

| Роль | Логин | Пароль |
|---|---|---|
| Клиент | `david@crosta.eu` | `User123!` |
| Оператор кухни | `kitchen@crosta.eu` | `Kitchen123!` |
| Менеджер смены | `admin@crosta.eu` | `Admin123!` |

> Гость может оформлять заказ без входа. Промокод **`CROSTA10`** даёт скидку 10%. Онлайн-оплата картой и кошельком работает в демонстрационном режиме. Для тестирования писем можно использовать адреса в домене `example.test` и просматривать сообщения в Mailpit.  
> Для другого окружения задайте `ConnectionStrings__Crosta`, `Crosta__PublicUrl` и SMTP-параметры через переменные среды.

---

## Сценарий показа на защите

1. Откройте любую пиццу, измените состав ингредиентов и добавьте позицию в корзину. Примените промокод `CROSTA10`, выберите самовывоз и оформите заказ.
2. Войдите под учётной записью оператора кухни в другом окне/профиле браузера и проведите заказ по этапам до выдачи — статус в клиентской вкладке обновится автоматически, а уведомления появятся в Mailpit.
3. Войдите менеджером смены. Продемонстрируйте управление каталогом и сотрудниками, аналитику, выгрузку отчёта в Excel (`.xlsx`) и сохранение в PDF через кнопку «Печать / PDF».
4. Для демонстрации базы данных откройте [Database/demo.html](Database/demo.html) в браузере или подключитесь к живой БД:

   ```powershell
   docker compose exec db psql -U crosta -d crosta
   ```

   Полезные команды в `psql`: `\dt`, `\d orders`, `SELECT ordernumber,status,deliverymethod,totaleur FROM orders ORDER BY id DESC LIMIT 10;`.  
   Обновить HTML-снимок при работающей БД: `python scripts/export_database.py` (выборка обезличена: без контактов, паролей и текстов писем).

---

## Тестирование и сборка стилей

```powershell
# Модульные тесты ценообразования, валидации и заданий практики (49 тестов)
dotnet test CROSTA.sln

# Запуск учебных модулей практики (16.11, 17.11, 02.12)
dotnet run --project PracticeTasks/StringDigitTasksWinForms/StringDigitTasksWinForms.csproj
dotnet run --project PracticeTasks/Point2DWinForms/Point2DWinForms.csproj
dotnet run --project PracticeTasks/PizzaManagerTools/PizzaManagerTools.csproj

# Сквозная проверка API, БД и почты (при запущенном приложении)
python scripts/check_api.py

# Браузерное тестирование Playwright (Edge/Chrome)
npm ci
npm run test:browser
```

Для пересборки локального CSS при изменении стилей используйте `npm run build:css` (для обычного запуска приложения Node.js не требуется).

---

## Документация

- [Требования, Use Case и модели данных](docs/Practice.md)
- [Методика проверок, замеры производительности и отладка в Visual Studio](docs/Verification.md)
- [Схема PostgreSQL и начальные данные](Database/schema_and_seed.sql)
- Диаграммы: [Use Case](docs/diagrams/use-cases.svg) · [ER-модель](docs/diagrams/entity-relationships.svg) · [Диаграмма классов](docs/diagrams/domain-classes.svg)

> Примечание: история репозитория содержит артефакты раннего прототипа на SQLite. Актуальная версия работает на PostgreSQL с учебным каталогом; перенос старых заказов потребует отдельной миграции с согласованием полей и истории бонусов.
