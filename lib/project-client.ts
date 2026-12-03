'use client';
import { studioFetch } from '../components/auth-gate';
import { MAX_IMAGE_BYTES } from './project-data';
export async function projectRequest<T>(uid:string, action:string, fields:Record<string,unknown>={}):Promise<T> {
  const r=await studioFetch('/api/projects',{action,...fields},uid);
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||'Не удалось выполнить запрос к облачному хранилищу.');
  return data as T;
}
// JPEG snapshots: limit both network size and Firestore cost; never store the original GLB/OBJ.
export async function projectImage(src:string):Promise<string> {
  if(!src)return '';
  const response=await fetch(src); if(!response.ok)throw Error('Не удалось прочитать изображение.');
  const bitmap=await createImageBitmap(await response.blob());
  try {
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d'); if(!context)throw Error('Canvas недоступен.');
    for(const max of [1600,1200,900,640]) {
      const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [.88,.75,.6]) {const data=canvas.toDataURL('image/jpeg',quality);if(data.startsWith('data:image/jpeg;base64,')&&data.length<=MAX_IMAGE_BYTES)return data;}
    }
    throw Error('Не удалось сжать изображение для хранения.');
  } finally {bitmap.close();}
}
