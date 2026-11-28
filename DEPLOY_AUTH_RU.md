# Obsidian — авторизация и публикация на Vercel

Обновление исходного архива, а не пересозданный сайт. Интерфейс студии, 3D-просмотр, каталог, спецификация и генерация сохранены. Для публикации выбран стандартный Next.js вместо Vinext/Cloudflare Workers. Старый незащищённый API Worker отключён.

## 1. Настройте Firebase

1. Откройте https://console.firebase.google.com/ и выберите существующий проект или создайте новый.
2. Authentication → Get started → Sign-in method → Email/Password → Enable → Save.
3. Project settings (шестерёнка) → General → Web API Key. Скопируйте именно Web API Key этого проекта. Если необходимо, зарегистрируйте Web App.
4. Для ссылок восстановления пароля проверьте шаблон Password reset в Authentication → Templates. В Authentication → Settings → Authorized domains добавьте домен сайта, если используется возврат/ссылка на него.

Приложение использует официальный Firebase Auth REST API через сервер Next.js, поэтому не требует Firebase Admin SDK, JSON-ключа сервисного аккаунта или Firestore для входа. Не отправляйте ключи и пароли в чат и не сохраняйте их в GitHub.

## 2. Локальный запуск

Нужен Node.js 22.x не ниже 22.13.0 (рекомендуется последняя версия 22.x) и доступ к npm.

- Распакуйте ZIP в новую папку. Не копируйте поверх старых node_modules/.next/.vercel.
- Создайте .env.local по образцу .env.example и укажите FIREBASE_API_KEY.
- Запустите `npm ci`, затем `npm run dev`.
- Откройте http://localhost:3000.
- `npm run test:auth` запускает тесты с имитацией Firebase; `npm run build` проверяет сборку Next.js.

## 3. Vercel

1. В Vercel Dashboard выберите проект → Settings → Build and Deployment.
2. Framework Preset: Next.js; Build Command: npm run build; Install Command: npm ci; Output Directory: override выключен (не указывайте dist); Root Directory: корень папки; Node.js Version: 22.x.
3. Settings → Environment Variables → Add. Name: FIREBASE_API_KEY. Value: Web API Key из Firebase. Выберите Production и Preview при необходимости. Добавьте OBSIDIAN_ENABLE_PAID_AI=false. Для локального запуска достаточно .env.local.
4. Из корня проекта выполните `npx vercel login`, `npx vercel link` (выберите нужный проект), `npx vercel` для теста. После успешной проверки `npx vercel --prod`. Если используете GitHub, замените исходники и сделайте push в связанную ветку.
5. Проверьте регистрацию, повторный вход, восстановление пароля, перезагрузку страницы, выход, отображение аккаунта в Firebase Authentication → Users.

## Безопасность и ограничения

- Пароли обрабатывает Firebase, сервер не хранит их. ID и refresh token находятся в HttpOnly, SameSite=Strict cookies (Secure в production); сессия восстанавливается и обновляется через сервер. После выхода cookies очищаются; выход не отзывает другие активные сессии Firebase.
- /api/materials и /api/render проверяют Firebase ID token на сервере. Запросы с чужого origin отклоняются. Регистрация открытая, подтверждение email и Google Sign-In не включены.
- Проекты сохраняются в localStorage с ключом на основе Firebase UID. Они не синхронизируются между устройствами; это разделение интерфейса, а не защищённое облачное хранилище. Старые данные общего ключа obsidian-projects автоматически не переносились.
- Платный ИИ по умолчанию отключён. OPENAI_API_KEY хранится только на сервере. Переменная OBSIDIAN_ENABLE_PAID_AI=true разрешает запросы, но сама по себе НЕ ограничивает расходы. Не включайте платные запросы до реализации общего серверного лимита $5 или другого согласованного лимита. Заданные в OpenAI бюджеты могут быть мягкими порогами уведомлений.
- Firebase ограничивает часть подозрительных запросов; перед широкой публичной публикацией рекомендуется дополнительное rate limiting и проверка email.
- Исходные Cloudflare-файлы оставлены для справки, но старый Worker API возвращает 410 и не должен использоваться для деплоя. Исходная реализация изображений может упираться в лимиты размера ответа Vercel; при включении AI может понадобиться внешнее хранилище или сжатие.
- Реальные секреты, .env.local, node_modules, .next, .vercel и .wrangler исключены из архива. Полная установка и сборка не проверены здесь: DNS npm недоступен. Тесты auth с имитацией Firebase выполнены; реальная регистрация и email-восстановление требуют вашего Firebase-проекта.
