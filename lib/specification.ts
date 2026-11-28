import {catalog,type Material} from './catalog';
import {standards,REVIEWED_AT,jurisdictionLabel,jurisdictionNote,type Jurisdiction} from './standards';
export type Selected = Material & {reason?:string;zoneLabel?:string;evidence?:'visible'|'assumed'|'example'};
export type AnalysisResult = {title:string;summary:string;materials:Selected[];notes:string[];uncoveredZones?:string[];jurisdiction?:Jurisdiction;catalogVersion?:string;mode:'live'|'example'};
const text=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
export function normalizeAnalysis(value:any,jurisdiction:Jurisdiction):AnalysisResult{
 const seen=new Set<string>();
 const materials:Selected[]=(Array.isArray(value?.selections)?value.selections:[]).slice(0,30).flatMap((s:any)=>{
  const m=catalog.find(item=>item.id===s?.id);if(!m||seen.has(m.id))return [];seen.add(m.id);
  return [{...m,zoneLabel:text(s.zoneLabel,120)||m.zone,reason:text(s.reason,1000),evidence:m.hiddenLayer||s.evidence!=='visible'?'assumed':'visible'}];
 });
 return {title:text(value?.title,150)||'Архитектурная концепция',summary:text(value?.summary,3000),materials,notes:(Array.isArray(value?.notes)?value.notes:[]).filter((n:unknown)=>typeof n==='string').slice(0,8).map((n:string)=>n.slice(0,700)),uncoveredZones:(Array.isArray(value?.uncoveredZones)?value.uncoveredZones:[]).filter((n:unknown)=>typeof n==='string').slice(0,8).map((n:string)=>n.slice(0,500)),jurisdiction,catalogVersion:REVIEWED_AT,mode:'live'};
}
export function evidenceLabel(m:Selected){return m.evidence==='visible'?'Видимая зона · марка предложена':m.evidence==='assumed'?'Предположение · проверить по чертежам':m.evidence==='example'?'Пример подбора':'Наблюдение не сохранено'}
export function specificationCSV(result:AnalysisResult){
 const jurisdiction=result.jurisdiction||'KZ';
 const rows=[['Проект',result.title],['Режим',result.mode==='example'?'Подготовленный пример':'Анализ ИИ'],['Страна проверки',jurisdictionLabel(jurisdiction)],['Версия каталога',result.catalogVersion||'Старая версия без источников'],['Применимость нормативов',jurisdictionNote(jurisdiction)],['Зона','Материал / марка','Производитель','Тип','Отделка','Ед. изм.','Количество','Характеристики по источнику','Основание выбора ИИ','Статус наблюдения','ГОСТ / СП','Нормативное обоснование','Источники норм','Источники изделия','Что проверить','Дата проверки источников'],
 ...result.materials.map(m=>[m.zoneLabel||m.zone,m.name,m.manufacturer||'',m.productType||'',m.finish,m.unit||'','Не определено по изображению',m.specs?.map(s=>`${s.label}: ${s.value}`).join(' | ')||m.property,m.reason||'Пример подбора',evidenceLabel(m),m.standardRefs?.map(r=>r.id).join(' | ')||'Не указаны',m.standardRefs?.map(r=>`${r.id}: ${r.basis}`).join(' | ')||'',m.standardRefs?.map(r=>standards.find(s=>s.id===r.id)?.url||'').join(' | ')||'',m.sources?.map(s=>s.url).join(' | ')||'',m.checks?.join(' | ')||m.documents,result.catalogVersion||'Не проверено']),
 ...((result.uncoveredZones||[]).map(z=>['Нет подходящего изделия в каталоге',z])),['Статус','Предварительная спецификация. Соответствие проекта нормам и объёмы работ не проверены.']];
 const cell=(v:string)=>{const safe=/^[\s]*[=+\-@]/.test(v)?"'"+v:v;return '"'+safe.replaceAll('"','""')+'"'};
 return '\uFEFF'+rows.map(row=>row.map(v=>cell(String(v))).join(';')).join('\r\n');
}
