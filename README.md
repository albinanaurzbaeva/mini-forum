# Веб-приложение «Мини-форум» (Вариант 8)

Веб-приложение для создания тем обсуждения и обмена сообщениями с регистрацией пользователей, хранением паролей в виде криптографических хешей, разграничением прав доступа на сервере и постраничным выводом сообщений.

## Стек технологий
- **Backend:** Node.js, Express
- **База данных:** PostgreSQL
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (Fetch API)

## Зависимости
- `express` — веб-фреймворк для маршрутизации REST API и раздачи статических файлов клиента
- `pg` — драйвер для подключения и выполнения параметризованных SQL-запросов к PostgreSQL
- `bcryptjs` — хеширование паролей пользователей с солью перед сохранением в БД
- `jsonwebtoken` — генерация и проверка JWT-токенов для аутентификации запросов
- `dotenv` — загрузка конфигурации и секретов из переменных окружения (`.env`)

## Структура проекта
```text
mini-forum/
├── db/
│   ├── index.js        # Подключение к PostgreSQL (Pool)
│   └── schema.sql      # SQL-скрипт создания таблиц и индексов
├── middleware/
│   └── auth.js         # Проверка JWT-токена (requireAuth, optionalAuth)
├── routes/
│   ├── auth.js         # Маршруты регистрации и входа
│   └── topics.js       # Маршруты тем, сообщений, пагинации, лайков и модерации
├── public/
│   ├── index.html      # Одностраничный интерфейс приложения
│   ├── style.css       # Адаптивные стили
│   └── app.js          # Клиентская логика работы с API и DOM
├── .env.example        # Шаблон переменных окружения
├── .gitignore          # Исключение node_modules и .env из Git
├── package.json        # Описание проекта и зависимостей
└── server.js           # Точка входа сервера
Описание методов API и примеры запросов
1. Регистрация пользователя
POST /api/auth/register

Первый зарегистрированный пользователь автоматически получает права модератора (is_admin: true).

Тело запроса:

JSON
{
  "username": "alice",
  "password": "secret123"
}
Ответ (201 Created):

JSON
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "username": "alice",
    "is_admin": true
  }
}
2. Вход в систему
POST /api/auth/login

Тело запроса:

JSON
{
  "username": "alice",
  "password": "secret123"
}
Ответ (200 OK): возвращает JWT-токен и объект пользователя (401 Unauthorized при неверном логине или пароле).

3. Получение списка тем
GET /api/topics

Возвращает все темы, отсортированные по дате последней активности (last_activity_at DESC).

Ответ (200 OK):

JSON
[
  {
    "id": 1,
    "title": "Обсуждение REST API",
    "created_at": "2026-12-05T10:00:00.000Z",
    "last_activity_at": "2026-12-05T10:15:00.000Z",
    "author_name": "alice",
    "posts_count": 3
  }
]
4. Создание новой темы
POST /api/topics

Заголовок: Authorization: Bearer <token>

Создаёт тему и её первое сообщение в рамках транзакции.

Тело запроса:

JSON
{
  "title": "Обсуждение REST API",
  "content": "Какие коды состояния HTTP вы используете чаще всего?"
}
Ответ (201 Created): возвращает созданный объект темы.

5. Постраничный вывод сообщений темы
GET /api/topics/:id/posts?page=1&limit=5

Заголовок (необязательно): Authorization: Bearer <token>

Ответ (200 OK):

JSON
{
  "topic": {
    "id": 1,
    "title": "Обсуждение REST API",
    "created_at": "2026-12-05T10:00:00.000Z",
    "last_activity_at": "2026-12-05T10:15:00.000Z",
    "author_name": "alice"
  },
  "posts": [
    {
      "id": 1,
      "topic_id": 1,
      "author_id": 1,
      "content": "Какие коды состояния HTTP вы используете чаще всего?",
      "created_at": "2026-12-05T10:00:00.000Z",
      "updated_at": null,
      "author_name": "alice",
      "likes_count": 1,
      "liked_by_me": true
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 5,
    "totalPosts": 1,
    "totalPages": 1
  }
}
6. Публикация ответа в тему
POST /api/topics/:id/posts

Заголовок: Authorization: Bearer <token>

Тело запроса:

JSON
{
  "content": "Обычно 200, 201, 204, 400, 401, 403 и 404."
}
Ответ (201 Created): добавляет сообщение и обновляет last_activity_at темы.

7. Редактирование собственного сообщения
PUT /api/posts/:id

Заголовок: Authorization: Bearer <token>

Тело запроса:

JSON
{
  "content": "Обновлённый текст сообщения."
}
Ответ: 200 OK с обновлённым сообщением, либо 403 Forbidden при попытке изменить чужое сообщение.

8. Удаление сообщения
DELETE /api/posts/:id

Заголовок: Authorization: Bearer <token>

Ответ: 204 No Content (доступно автору сообщения или модератору), либо 403 Forbidden при попытке удалить чужое сообщение без прав модератора.

9. Переключение отметки «Нравится»
POST /api/posts/:id/like

Заголовок: Authorization: Bearer <token>

Ответ (200 OK):

JSON
{
  "likes_count": 2,
  "liked_by_me": true
}