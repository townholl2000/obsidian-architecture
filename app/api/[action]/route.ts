import { handleApi } from '@/lib/api';
import { json, sameOrigin } from '@/lib/firebase-auth';
import { verifiedUid } from '@/lib/firebase-admin-server';
import { reservePaidAttempt } from '@/lib/ai-budget';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=240;
const enabled=()=>process.env.OBSIDIAN_ENABLE_PAID_AI==='true'&&!!process.env.FIREBASE_SERVICE_ACCOUNT_JSON&&!!process.env.OPENAI_API_KEY;
// Image model is configured server-side; no overrides from the client.
const env=()=>({OPENAI_API_KEY:enabled()?process.env.OPENAI_API_KEY:undefined,OPENAI_TEXT_MODEL:'gpt-4.1-mini',OPENAI_IMAGE_MODEL:process.env.OPENAI_IMAGE_MODEL?.trim() || 'gpt-image-2.6-flare',reservePaidAttempt});
export async function GET(request:Request){return handleApi(request,env());}
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Запрос разрешён только с этого сайта.'},403);
 if(!enabled())return json({error:'Платная генерация отключена владельцем сайта или не настроена.'},503);
 try{const uid=await verifiedUid(request);if(!uid)return json({error:'Сессия истекла. Войдите снова.'},401);if(request.headers.get('x-obsidian-user')!==uid)return json({error:'Аккаунт изменился. Обновите страницу.'},409)}catch{return json({error:'Не удалось проверить авторизацию.'},503)}
 return handleApi(request,env());
}
