import {standards,REVIEWED_AT,jurisdictionNote,type Jurisdiction} from '../lib/standards';
import type {Material} from '../lib/catalog';
export function MaterialDetails({material:m,jurisdiction='KZ'}:{material:Material;jurisdiction?:Jurisdiction}){
 if(!m.sources)return <div className="legacy-material"><p>{m.property}</p><p>{m.documents}</p><p>Сохранено в старой версии без ссылок на источники. Для новой спецификации повторите только подбор материалов.</p></div>;
 return <div className="specification-details">
  <p className="product-type">{m.manufacturer} · {m.productType}</p>
  <dl className="spec-grid">{m.specs?.map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
  <div className="source-links">{m.sources.map(s=><a href={s.url} target="_blank" rel="noopener noreferrer" key={s.url}>{s.title}</a>)}</div>
  <p className="source-caption">Показатели заявлены производителем · источники сверены 28.11.2026 · единица: {m.unit}. Объёмы и наличие у поставщика не определены.</p>
  <details className="standard-details"><summary>Нормативное обоснование · {m.standardRefs?.map(r=>r.id).join(', ')}</summary>{m.standardRefs?.map(ref=>{const standard=standards.find(s=>s.id===ref.id);return standard?<section className="standard-reference" key={ref.id}><a href={standard.url} target="_blank" rel="noopener noreferrer">{standard.id} · {standard.title}</a><p>{ref.basis}</p><small>{standard.territory} · {standard.status}</small>{standard.note&&<p className="standard-note">{standard.note}</p>}</section>:null})}<p className="jurisdiction-note">{jurisdictionNote(jurisdiction)}</p></details>
  <details className="pending-checks"><summary>Что подтвердить до применения</summary><p>{m.documents}</p><ul>{m.checks?.map(s=><li key={s}>{s}</li>)}</ul></details>
 </div>;
}
export function StandardsLibrary(){return <><div className="standards-intro"><span className="catalog-date">Сверено 28.11.2026</span><p>7 документов, связанных с материалами каталога. Обоснования описывают область применения документа. Проверка отдельных пунктов, расчётов и соответствия проекта не выполнена.</p><p>{jurisdictionNote('KZ')} <a href="https://new-shop.ksm.kz/" target="_blank" rel="noopener noreferrer">Каталог КазСтандарта</a></p></div><div className="standards-grid">{standards.map(s=><article className="standard-card" key={s.id}><span>{s.territory}</span><h2>{s.id}</h2><h3>{s.title}</h3><p>{s.scope}</p><small>{s.status} · {REVIEWED_AT}</small>{s.note&&<p className="standard-note">{s.note}</p>}<a href={s.url} target="_blank" rel="noopener noreferrer">Официальная карточка документа</a></article>)}</div></>}
