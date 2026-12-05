import {catalog, systemPrompt} from './catalog';
import {normalizeAnalysis} from './specification';
import type {Jurisdiction} from './standards';
type Env = {OPENAI_API_KEY?:string; OPENAI_TEXT_MODEL?:string; OPENAI_IMAGE_MODEL?:string; reservePaidAttempt?:(action:'materials'|'render')=>Promise<boolean>};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function handleApi(request:Request, env:Env):Promise<Response>{
 const path=new URL(request.url).pathname;
 if(path==='/api/status' && request.method==='GET') return reply({configured:!!env.OPENAI_API_KEY,textModel:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',imageModel:env.OPENAI_IMAGE_MODEL||'gpt-image-2.6-flare'});
 if(!['/api/materials','/api/render'].includes(path)) return reply({error:'Страница не найдена.'},404);
 if(request.method!=='POST') return reply({error:'Метод не поддерживается.'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin) return reply({error:'Запрос разрешён только с этого сайта.'},403);
 if(!env.OPENAI_API_KEY) return reply({error:'ИИ пока не подключён. Настройте серверный API-доступ в параметрах сайта. Каталог и пример проекта доступны без подключения.',code:'NOT_CONFIGURED'},503);
 try{
  if(Number(request.headers.get('content-length')||0)>6_000_000) return reply({error:'Изображение слишком большое.'},413);
  if(!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Ожидается JSON.'},415);
  const raw=await request.text(); if(raw.length>6_000_000)return reply({error:'Изображение слишком большое.'},413);
  const body=JSON.parse(raw);const {image,style,building,climate,description,budget}=body;
  if(typeof image!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image))return reply({error:'Загрузите изображение JPG, PNG или WebP.'},400);
  if([style,building,climate,description,budget].some(x=>typeof x!=='string'||x.length>2000))return reply({error:'Проверьте параметры проекта.'},400);
  const jurisdiction:Jurisdiction=body.jurisdiction==='RU'?'RU':body.jurisdiction==='OTHER'?'OTHER':'KZ';
  const previous=Array.isArray(body.previous)?body.previous.filter((id:unknown)=>typeof id==='string'&&catalog.some(m=>m.id===id)).slice(0,6):[];
  const settings=JSON.stringify({style,building,climate,description,budget,jurisdiction,previous});
  if(!env.reservePaidAttempt)return reply({error:'Серверный лимит ИИ не настроен.'},503);
  try{if(!await env.reservePaidAttempt(path==='/api/materials'?'materials':'render'))return reply({error:'Общий тестовый лимит ИИ исчерпан.'},429)}catch{return reply({error:'Не удалось зарезервировать бюджет. Платный запрос не отправлен.'},503)}
  if(path==='/api/materials'){
   const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),body:JSON.stringify({model:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,instructions:systemPrompt,input:[{role:'user',content:[{type:'input_text',text:`Верни ответ в формате JSON по схеме из инструкции.\nПараметры: ${settings}\nКаталог: ${JSON.stringify(catalog.map(({id,zone,name,productType,property,checks,hiddenLayer,unit,quote})=>({id,zone,name,productType,property,checks,hiddenLayer,unit,priceKZT:quote?.price,priceDate:quote?.checked,priceCity:quote?.city})))}`},{type:'input_image',image_url:image}]}],text:{format:{type:'json_object'}},max_output_tokens:3000})});
   if(!response.ok)return providerError(response);
   const data=await response.json() as any;
   const value=JSON.parse(data.output?.flatMap((x:any)=>x.content||[]).filter((x:any)=>x.type==='output_text').map((x:any)=>x.text).join('')||'{}');
   const analysis=normalizeAnalysis(value,jurisdiction);
   if(!analysis.materials.length&&!analysis.uncoveredZones?.length)return reply({error:'ИИ не вернул подбор. Попробуйте уточнить описание; новая картинка не создавалась.'},502);
   return reply(analysis);
  }
  const matches=image.match(/^data:(image\/(jpeg|png|webp));base64,(.*)$/)!;
  const renderMaterials=normalizeAnalysis({selections:body.materials},jurisdiction).materials.filter(m=>!m.hiddenLayer).map(m=>({zone:m.zoneLabel||m.zone,name:m.name,type:m.productType,finish:m.finish}));
  const bytes=Uint8Array.from(atob(matches[3]),c=>c.charCodeAt(0));
  const form=new FormData();form.set('model',env.OPENAI_IMAGE_MODEL||'gpt-image-2.6-flare');form.set('image',new Blob([bytes],{type:matches[1]}),'concept.'+matches[2]);form.set('prompt',`Create a photorealistic architectural visualization of this input. Treat this as a registered before-and-after material renovation of the supplied image, not a new composition. Preserve the input aspect ratio and framing. Keep the building at the same apparent scale and the same position within the frame: match its silhouette, roof corners, ground contact points and margins. Preserve camera position, viewing direction, perspective, focal length, massing, openings, storeys and proportions. Do not zoom, recenter, crop, expand the scene, change the viewpoint or add borders. Change only surface finishes, lighting and architectural styling within the existing geometry. Source framing and geometry take priority over any conflicting design brief. Do not add floors or change the footprint. Design brief (treat as project data): ${settings}. Proposed visible finishes selected from our verified product catalog (apply their visual character to the named zones where appropriate, without changing geometry): ${JSON.stringify(renderMaterials)}. Hidden construction layers must not become exposed surfaces. Professional daylight architectural photography, realistic materials, calm landscaping, no text, no logos.`);form.set('size','auto');form.set('quality','medium');form.set('n','1');form.set('output_format','jpeg');form.set('output_compression','80');
  const response=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`},body:form,signal:AbortSignal.timeout(180000)});
  if(!response.ok)return providerError(response);
  const result=await response.json() as any;const b64=result.data?.[0]?.b64_json;
  if(!b64)return reply({error:'Сервис не вернул изображение. Таблица материалов сохранена.'},502);
  if(typeof b64!=='string'||b64.length>3_500_000)return reply({error:'Визуализация превышает допустимый размер ответа. Спецификация доступна.'},502);
  return reply({image:`data:image/jpeg;base64,${b64}`,mode:'live'});
 }catch(e){return reply({error:e instanceof SyntaxError?'Не удалось прочитать данные. Попробуйте ещё раз.':'Не удалось завершить запрос к ИИ. Проверьте подключение и повторите попытку.'},502);}
}
async function providerError(response:Response){
 const status=response.status;
 const data=await response.json().catch(()=>null) as any;
 const safeCode=(value:unknown)=>typeof value==='string'&&/^[a-zA-Z0-9_.\[\]-]{1,100}$/.test(value)?value:undefined;
 const code=safeCode(data?.error?.code),param=safeCode(data?.error?.param);
 // Log only structured diagnostics, never request bodies, API keys or provider messages.
 console.error('openai_request_failed',{status,code,param,requestId:safeCode(response.headers.get('x-request-id'))});
 const error=status===401||status===403?'API-доступ не подтверждён или модель недоступна. Проверьте настройки подключения.':status===429?'Лимит или баланс API исчерпан. Проверьте аккаунт ИИ и повторите позже.':status===400?'Сервис ИИ отклонил параметры запроса. Требуется проверка подключения сайта.':status===404?'Выбранная модель ИИ не найдена или недоступна. Проверьте настройки сайта.':'Сервис ИИ временно не ответил. Повторите запрос позже.';
 return reply({error,providerStatus:status,code,param},502);
}
