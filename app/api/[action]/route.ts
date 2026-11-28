import { handleApi } from '@/lib/api';
import { json, sameOrigin, verifyAccount } from '@/lib/firebase-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 240;
const env = () => ({ OPENAI_API_KEY: process.env.OBSIDIAN_ENABLE_PAID_AI === 'true' ? process.env.OPENAI_API_KEY : undefined, OPENAI_TEXT_MODEL: process.env.OPENAI_TEXT_MODEL, OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL });
export async function GET(request: Request) { return handleApi(request, env()); }
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Запрос разрешён только с этого сайта.' }, 403);
  try {
    const user = await verifyAccount(request);
    if (!user) return json({ error: 'Сессия истекла. Войдите в аккаунт снова.' }, 401);
    if (request.headers.get('x-obsidian-user') !== user.uid) return json({ error: 'Аккаунт изменился. Обновите страницу.' }, 409);
  } catch { return json({ error: 'Не удалось проверить авторизацию. Попробуйте позже.' }, 503); }
  if (process.env.OBSIDIAN_ENABLE_PAID_AI !== 'true') return json({ error: 'Платная генерация отключена владельцем сайта.' }, 503);
  return handleApi(request, env());
}
