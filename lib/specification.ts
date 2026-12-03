import {catalog,alternativesFor,CATALOG_VERSION,type Material} from './catalog';
import {standards,jurisdictionLabel,jurisdictionNote,type Jurisdiction} from './standards';
export type Selected = Material & {reason?:string;zoneLabel?:string;evidence?:'visible'|'assumed'|'example'; quantity?:number; unitPrice?:number; manualPrice?:boolean; substituted?:boolean};
export type AnalysisResult = {title:string;summary:string;materials:Selected[];notes:string[];uncoveredZones?:string[];jurisdiction?:Jurisdiction;catalogVersion?:string;budgetLimit?:number;mode:'live'|'example'};
const text=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
export function normalizeAnalysis(value:any,jurisdiction:Jurisdiction):AnalysisResult{
 const seen=new Set<string>();
 const materials:Selected[]=(Array.isArray(value?.selections)?value.selections:[]).slice(0,30).flatMap((s:any)=>{
  const m=catalog.find(item=>item.id===s?.id);if(!m||seen.has(m.id))return [];seen.add(m.id);
  return [{...m,zoneLabel:text(s.zoneLabel,120)||m.zone,reason:text(s.reason,1000),evidence:m.hiddenLayer||s.evidence!=='visible'?'assumed':'visible'}];
 });
 return {title:text(value?.title,150)||'Архитектурная концепция',summary:text(value?.summary,3000),materials,notes:(Array.isArray(value?.notes)?value.notes:[]).filter((n:unknown)=>typeof n==='string').slice(0,8).map((n:string)=>n.slice(0,700)),uncoveredZones:(Array.isArray(value?.uncoveredZones)?value.uncoveredZones:[]).filter((n:unknown)=>typeof n==='string').slice(0,8).map((n:string)=>n.slice(0,500)),jurisdiction,catalogVersion:CATALOG_VERSION,mode:'live'};
}
export function evidenceLabel(m:Selected){return m.substituted?'Выбрано пользователем · проверить применимость':m.evidence==='visible'?'Видимая зона · марка предложена':m.evidence==='assumed'?'Предположение · проверить по чертежам':m.evidence==='example'?'Пример подбора':'Наблюдение не сохранено'}
export function specificationCSV(result:AnalysisResult){
 const jurisdiction=result.jurisdiction||'KZ';
 const rows=[['Проект',result.title],['Режим',result.mode==='example'?'Подготовленный пример':'Анализ ИИ'],['Страна проверки',jurisdictionLabel(jurisdiction)],['Версия каталога',result.catalogVersion||'Старая версия без источников'],['Применимость нормативов',jurisdictionNote(jurisdiction)],['Зона','Материал / марка','Производитель','Тип','Отделка','Ед. изм.','Количество','Цена за ед., KZT','Стоимость, KZT','Источник цены','Характеристики по источнику','Основание выбора ИИ','Статус наблюдения','ГОСТ / СП','Нормативное обоснование','Источники норм','Источники изделия','Что проверить','Версия каталога'],
 ...result.materials.map(m=>[m.zoneLabel||m.zone,m.name,m.manufacturer||'',m.productType||'',m.finish,m.unit||'',m.quantity!==undefined?String(m.quantity):'Не определено',unitPrice(m)!==undefined?String(unitPrice(m)):'По запросу',lineCost(m)!==undefined?String(lineCost(m)):'Не определено',m.manualPrice?'Введена пользователем':m.quote?`${m.quote.city}, ${m.quote.checked}, ${m.quote.url}`:'Нет данных',m.specs?.map(s=>`${s.label}: ${s.value}`).join(' | ')||m.property,m.reason||'Пример подбора',evidenceLabel(m),m.standardRefs?.map(r=>r.id).join(' | ')||'Не указаны',m.standardRefs?.map(r=>`${r.id}: ${r.basis}`).join(' | ')||'',m.standardRefs?.map(r=>standards.find(s=>s.id===r.id)?.url||'').join(' | ')||'',m.sources?.map(s=>s.url).join(' | ')||'',m.checks?.join(' | ')||m.documents,result.catalogVersion||'Не проверено']),
 ...((result.uncoveredZones||[]).map(z=>['Нет подходящего изделия в каталоге',z])),['Сумма известных строк, KZT',estimateTotal(result.materials).known?String(estimateTotal(result.materials).total):'Не определена'],['Строк с рассчитанной стоимостью',`${estimateTotal(result.materials).known} из ${result.materials.length}`],['Плановый лимит на материалы, KZT',result.budgetLimit===undefined?'Не задан':String(result.budgetLimit)],['Статус','Предварительная спецификация. Соответствие проекта нормам и объёмы работ не проверены.']];
 const cell=(v:string)=>{const safe=/^[\s]*[=+\-@]/.test(v)?"'"+v:v;return '"'+safe.replaceAll('"','""')+'"'};
 return '\uFEFF'+rows.map(row=>row.map(v=>cell(String(v))).join(';')).join('\r\n');
}

export function unitPrice(m:Selected){return m.manualPrice?m.unitPrice:m.quote?.price;}
export function lineCost(m:Selected){const price=unitPrice(m);return price!==undefined&&m.quantity!==undefined?Math.round(price*m.quantity*100)/100:undefined;}
export function estimateTotal(materials:Selected[]){const known=materials.map(lineCost).filter((v):v is number=>v!==undefined);return {total:Math.round(known.reduce((a,b)=>a+b,0)*100)/100,known:known.length,count:materials.length};}
export function replaceMaterial(result:AnalysisResult,id:string,nextId:string):AnalysisResult{
 const old=result.materials.find(m=>m.id===id),next=alternativesFor(id).find(m=>m.id===nextId);
 if(!old||!next||result.materials.some(m=>m.id===nextId))return result;
 return {...result,materials:result.materials.map(m=>m.id!==id?m:{...next,zoneLabel:old.zoneLabel,evidence:old.evidence,quantity:old.unit===next.unit?old.quantity:undefined,substituted:true,reason:'Альтернатива выбрана пользователем; совместимость и параметры следует проверить по проекту.'})};
}
