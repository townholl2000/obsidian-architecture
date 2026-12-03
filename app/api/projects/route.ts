type DocumentData = Record<string, any>;
import { database, verifiedUid } from '@/lib/firebase-admin-server';
import { json, sameOrigin } from '@/lib/firebase-auth';
import { CHUNK_SIZE, MAX_PROJECTS, MAX_METADATA_BYTES, UUID, validImage, validResult, validSettings, splitImage, type SavedProject } from '@/lib/project-data';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const MAX_BODY=3_000_000;
class RequestError extends Error { constructor(message:string, public status:number) { super(message); } }
function fail(message:string,status=400):never { throw new RequestError(message,status); }
function parseMeta(data:DocumentData):SavedProject {
  const metadata=JSON.parse(data.payload);
  return { ...metadata, id:data.id, date:new Date(data.createdAt).toLocaleDateString('ru-RU',{timeZone:'Asia/Almaty'}), hasSource:data.sourceCount>0, hasRender:data.renderCount>0 };
}
function countChunks(value:unknown):number { if (typeof value!=='number' || !Number.isInteger(value) || value<0 || value>3) throw Error('Invalid stored chunk count'); return value; }
export async function POST(request:Request) {
  if(!sameOrigin(request)) return json({error:'Запрос разрешён только с этого сайта.'},403);
  if(!request.headers.get('content-type')?.includes('application/json')) return json({error:'Ожидается JSON.'},415);
  try {
    const uid=await verifiedUid(request);
    if(!uid) return json({error:'Сессия истекла. Войдите снова.'},401);
    if(request.headers.get('x-obsidian-user')!==uid) return json({error:'Аккаунт изменился. Обновите страницу.'},409);
    if(Number(request.headers.get('content-length')||0)>MAX_BODY) fail('Проект слишком большой.',413);
    const raw=await request.text(); if(Buffer.byteLength(raw)>MAX_BODY) fail('Проект слишком большой.',413);
    let body:any; try{body=JSON.parse(raw)}catch{fail('Некорректный JSON.')}
    if(!body || typeof body!=='object') fail('Некорректный запрос.');
    const db=database();
    const owner=db.collection('obsidianUsers').doc(uid);
    const projects=owner.collection('projects');
    if(body.action==='list') {
      const snap=await projects.orderBy('createdAt','desc').limit(MAX_PROJECTS).get();
      return json({projects:snap.docs.map(d=>parseMeta(d.data()!))});
    }
    if(typeof body.id!=='string' || !UUID.test(body.id)) fail('Некорректный ID проекта.');
    const ref=projects.doc(body.id);
    const chunks=ref.collection('imageChunks');
    if(body.action==='save') {
      if(!validResult(body.result) || !validSettings(body.settings) || !validImage(body.source) || !validImage(body.render)) fail('Некорректные данные проекта или изображения.');
      const payload=JSON.stringify({result:body.result,settings:body.settings});
      if(Buffer.byteLength(payload)>MAX_METADATA_BYTES) fail('Спецификация слишком большая.',413);
      const source=splitImage(body.source), render=splitImage(body.render);
      const data={id:body.id,payload,createdAt:Date.now(),sourceCount:source.length,renderCount:render.length};
      const saved=await db.runTransaction(async tx=>{
        const [user,existing]=await Promise.all([tx.get(owner),tx.get(ref)]);
        if(existing.exists) return parseMeta(existing.data()!); // retry-safe: UUID identifies the snapshot
        const n=Number(user.data()?.projectCount??0);
        if(!Number.isInteger(n)||n<0) throw Error('Invalid project count');
        if(n>=MAX_PROJECTS) fail(`Максимум ${MAX_PROJECTS} проектов на аккаунт. Удалите ненужный проект.`,409);
        tx.set(owner,{projectCount:n+1},{merge:true}); tx.create(ref,data);
        for(const [kind,parts] of [['source',source],['render',render]] as const) parts.forEach((part,i)=>tx.create(chunks.doc(`${kind}-${i}`),{data:part}));
        return parseMeta(data);
      });
      return json({project:saved});
    }
    if(body.action==='open') {
      // Read metadata and images in a consistent Firestore transaction.
      const project=await db.runTransaction(async tx=>{
        const snap=await tx.get(ref); if(!snap.exists) fail('Проект не найден.',404);
        const data=snap.data()!;
        async function load(kind:string,n:number) {
          const parts=await Promise.all(Array.from({length:n},(_,i)=>tx.get(chunks.doc(`${kind}-${i}`))));
          const value=parts.map(p=>{const v=p.data()?.data;if(typeof v!=='string'||v.length>CHUNK_SIZE) throw Error('Invalid image chunk');return v;}).join('');
          if(!validImage(value)) throw Error('Invalid stored image'); return value;
        }
        const [source,render]=await Promise.all([load('source',countChunks(data.sourceCount)),load('render',countChunks(data.renderCount))]);
        return {...parseMeta(data),source,render};
      },{readOnly:true});
      return json({project});
    }
    if(body.action==='delete') {
      await db.runTransaction(async tx=>{
        const [user,snap]=await Promise.all([tx.get(owner),tx.get(ref)]); if(!snap.exists) return;
        const data=snap.data()!; const n=Number(user.data()?.projectCount);
        if(!Number.isInteger(n)||n<1) throw Error('Invalid project count');
        for(const [kind,count] of [['source',countChunks(data.sourceCount)],['render',countChunks(data.renderCount)]] as const) for(let i=0;i<count;i++) tx.delete(chunks.doc(`${kind}-${i}`));
        tx.delete(ref); tx.set(owner,{projectCount:n-1},{merge:true});
      });
      return json({ok:true});
    }
    fail('Неизвестное действие.');
  } catch(error) {
    if(error instanceof RequestError) return json({error:error.message},error.status);
    console.error('Project persistence failed', {code:(error as {code?:string}).code || 'unknown'});
    return json({error:'Облачное хранилище недоступно. Проверьте Firestore и настройки сервера. Данные не были заменены локальными.'},503);
  }
}
