import type { AnalysisResult } from './specification';
import type { Jurisdiction } from './standards';
export type ProjectSettings = { style:string; building:string; climate:string; budget:string; description:string; jurisdiction:Jurisdiction; filename:string };
export type SavedProject = { id:string; date:string; result:AnalysisResult; settings?:ProjectSettings; hasSource?:boolean; hasRender?:boolean };
export type OpenProject = SavedProject & { source:string; render:string };
export const MAX_PROJECTS = 30;
export const MAX_IMAGE_BYTES = 1_200_000; // encoded ASCII data URL, below Vercel's request/response cap
export const CHUNK_SIZE = 400_000;
export const MAX_METADATA_BYTES = 60_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function splitImage(value:string) { const chunks:string[]=[]; for(let i=0;i<value.length;i+=CHUNK_SIZE) chunks.push(value.slice(i,i+CHUNK_SIZE)); return chunks; }
export function validImage(value:unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_IMAGE_BYTES && (value === '' || /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value));
}
export function validResult(value:unknown): value is AnalysisResult {
  if (!value || typeof value !== 'object') return false;
  const r=value as AnalysisResult;
  const strings = (x:unknown) => Array.isArray(x) && x.length<=30 && x.every(v=>typeof v==='string');
  return typeof r.title==='string' && r.title.length<=150 && typeof r.summary==='string' && r.summary.length<=3000 && ['live','example'].includes(r.mode) &&
    Array.isArray(r.materials) && r.materials.length<=30 && r.materials.every(m=>m && typeof m.id==='string' && typeof m.name==='string' && typeof m.color==='string' && typeof m.zone==='string') &&
    strings(r.notes) && (r.uncoveredZones===undefined || strings(r.uncoveredZones)) && (r.jurisdiction===undefined || ['KZ','RU','OTHER'].includes(r.jurisdiction));
}
export function validSettings(value:unknown): value is ProjectSettings {
  if (!value || typeof value !== 'object') return false;
  const s=value as ProjectSettings;
  return ['style','building','climate','budget','description','filename'].every(k=>typeof s[k as keyof ProjectSettings]==='string' && s[k as keyof ProjectSettings].length<=2000) && ['KZ','RU','OTHER'].includes(s.jurisdiction);
}
