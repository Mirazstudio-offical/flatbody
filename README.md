# flatbody

**Демо (GitHub Pages):** [https://mirazstudio-offical.github.io/flatbody/](https://mirazstudio-offical.github.io/flatbody/)

## Подключение Supabase

1. Создайте проект Supabase.
2. Откройте **SQL Editor** и выполните миграцию [`supabase/migrations/20261205000100_initial_schema.sql`](./supabase/migrations/20261205000100_initial_schema.sql). Она создаёт таблицы, политики RLS и подписки Realtime.
3. В **Project Settings → API** скопируйте Project URL и публичный `publishable` key (или legacy `anon` key). Добавьте их в корневой `.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

   `.env.local` игнорируется Git. Для этой клиентской интеграции не нужен `service_role` key; никогда не добавляйте его в браузерный код.
4. В **Authentication → Providers** включите Email и Google. Для Google создайте OAuth credentials у Google, укажите их в настройках Google provider в Supabase и добавьте показанный там Supabase callback URL в список redirect URI Google OAuth-клиента.
5. В **Authentication → URL Configuration** задайте Site URL и добавьте redirect URLs для локального запуска и опубликованного приложения, например:
   - `http://localhost:3000/**`
   - `https://mirazstudio-offical.github.io/flatbody/**`

Для разработки используйте `npm run dev` с локальным `.env.local`. GitHub Actions уже передаёт URL проекта и публичный `publishable` key из `.github/workflows/build.yml` в Vite при сборке, поэтому отдельные GitHub Actions Variables не нужны. Эти параметры в любом случае попадают в клиентский JavaScript; защищайте данные политиками RLS и никогда не добавляйте `service_role` key в клиент.

Данные и пользователи Firebase автоматически не импортируются: старые аккаунты должны зарегистрироваться/войти заново, а перенос профилей и сохранений требует отдельного экспорта из Firebase. Старый проект Firebase этой миграцией не удаляется.

## Лицензия

[PolyForm Strict 1.0.0](./LICENSE): только некоммерческое использование, без распространения и изменений.

Copyright (c) MinServices
