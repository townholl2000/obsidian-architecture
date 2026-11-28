'use client';
import {useEffect,useRef,useState} from 'react';
import {X,RotateCcw,Camera,Box,LoaderCircle} from 'lucide-react';
import {validateGLB} from '../lib/model-safety';
type Props={file:File;onCapture:(image:string,name:string)=>void;onClose:()=>void};
export function ModelViewer({file,onCapture,onClose}:Props){
 const host=useRef<HTMLDivElement>(null);const dialog=useRef<HTMLElement>(null);const capture=useRef<()=>Promise<string>>(async()=>'');const reset=useRef<()=>void>(()=>{});const rotate=useRef<(side:number)=>void>(()=>{});const wire=useRef<()=>void>(()=>{});
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[wireframe,setWireframe]=useState(false),[software,setSoftware]=useState(false),[capturing,setCapturing]=useState(false);
 useEffect(()=>{
  let disposed=false;let cleanup=()=>{};
  async function start(){try{
   const THREE=await import('three');const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');
   if(disposed||!host.current)return;
   const container=host.current;const scene=new THREE.Scene();scene.background=new THREE.Color('#ede9e2');
   const camera=new THREE.PerspectiveCamera(38,1,.01,1000);
   let renderer:import('three').WebGLRenderer|import('three/addons/renderers/SVGRenderer.js').SVGRenderer;let fallback=false;
   const canvas=document.createElement('canvas');const context=canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true});
   if(context){renderer=new THREE.WebGLRenderer({canvas,context,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));}
   else {const {SVGRenderer}=await import('three/addons/renderers/SVGRenderer.js');if(disposed)return;renderer=new SVGRenderer();renderer.setPrecision(3);fallback=true;setSoftware(true);}
   renderer.setClearColor(new THREE.Color('#ede9e2'),1);container.appendChild(renderer.domElement);renderer.domElement.setAttribute('aria-label','3D-модель: перетаскивайте для поворота, колесо для приближения');renderer.domElement.setAttribute('role','img');
   const controls=new OrbitControls(camera,container);controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.92;
   scene.add(new THREE.HemisphereLight(0xffffff,0x696056,2.8));if(fallback)scene.add(new THREE.AmbientLight(0xffffff,.85));const light=new THREE.DirectionalLight(0xffffff,fallback?.6:3);light.position.set(4,8,5);scene.add(light);
   const grid=new THREE.GridHelper(14,28,0x948e85,0xd2ccc3);grid.position.y=-.02;scene.add(grid);
   const draw=()=>renderer.render(scene,camera);
   const resize=()=>{const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);draw();};
   const observer=new ResizeObserver(resize);observer.observe(container);controls.addEventListener('change',draw);
   cleanup=()=>{observer.disconnect();controls.dispose();scene.traverse((o:any)=>{o.geometry?.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){if(!m)continue;for(const v of Object.values(m) as any[])if(v?.isTexture){v.source?.data?.close?.();v.dispose()}m.dispose();}});if(renderer instanceof THREE.WebGLRenderer){renderer.dispose();renderer.forceContextLoss();}renderer.domElement.remove();};
   let object;
   if(file.name.toLowerCase().endsWith('.obj')){const {OBJLoader}=await import('three/addons/loaders/OBJLoader.js');object=new OBJLoader().parse(await file.text());object.traverse((o:any)=>{if(o.isMesh){const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach((m:any)=>m.dispose());o.material=new THREE.MeshStandardMaterial({color:0xbcb6ad,roughness:.8,side:THREE.DoubleSide});}});}
   else {const bytes=await file.arrayBuffer();validateGLB(bytes);const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(!url.startsWith('blob:')&&!url.startsWith('data:'))throw new Error('Используйте GLB со встроенными ресурсами.');return url;});object=(await new GLTFLoader(manager).parseAsync(bytes,'')).scene;}
   if(disposed){object.traverse((o:any)=>{o.geometry?.dispose();(Array.isArray(o.material)?o.material:[o.material]).forEach((m:any)=>m?.dispose())});return;}
   scene.add(object);
   if(fallback){let faces=0;object.traverse((o:any)=>{if(o.isMesh)faces+=(o.geometry.index?.count||o.geometry.attributes.position?.count||0)/3;});if(faces>30000)throw new Error('Для такой сложной модели включите аппаратное ускорение браузера или загрузите скриншот нужного ракурса.');object.traverse((o:any)=>{if(o.isMesh){const convert=(m:any)=>{const next=new THREE.MeshLambertMaterial({color:m.color||0xbcb6ad,side:THREE.DoubleSide});for(const v of Object.values(m) as any[])if(v?.isTexture){v.source?.data?.close?.();v.dispose()}m.dispose();return next;};o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);}});}
   const box=new THREE.Box3().setFromObject(object),size=box.getSize(new THREE.Vector3());const longest=Math.max(size.x,size.y,size.z);
   if(!Number.isFinite(longest)||longest<=0)throw new Error('В модели не найдена видимая геометрия.');
   const center=box.getCenter(new THREE.Vector3());object.position.sub(center);const group=new THREE.Group();group.add(object);group.scale.setScalar(5/longest);group.position.y=size.y*5/longest/2;scene.add(group);
   const target=new THREE.Vector3(0,size.y*5/longest*.45,0);const initial=new THREE.Vector3(7,5.3,8.5);
   reset.current=()=>{controls.target.copy(target);camera.position.copy(initial);controls.update();draw();};
   rotate.current=side=>{camera.position.set(side===0?0:9,target.y+1,side===0?10:0);controls.target.copy(target);controls.update();draw();};
   wire.current=()=>{group.traverse((o:any)=>{if(o.isMesh)(Array.isArray(o.material)?o.material:[o.material]).forEach((m:any)=>{m.wireframe=!m.wireframe})});draw();};
   capture.current=async()=>{grid.visible=false;draw();try{if(renderer.domElement instanceof HTMLCanvasElement)return renderer.domElement.toDataURL('image/jpeg',.92);const svg=new XMLSerializer().serializeToString(renderer.domElement);const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));try{const img=new Image();img.src=url;await img.decode();const output=document.createElement('canvas');output.width=container.clientWidth*2;output.height=container.clientHeight*2;const ctx=output.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');ctx.fillStyle='#ede9e2';ctx.fillRect(0,0,output.width,output.height);ctx.drawImage(img,0,0,output.width,output.height);return output.toDataURL('image/jpeg',.92);}finally{URL.revokeObjectURL(url);}}finally{grid.visible=true;draw();}};
   resize();reset.current();setReady(true);
  }catch(e){if(!disposed)setError(e instanceof Error?e.message:'Не удалось открыть модель. Экспортируйте её в GLB без сжатия или OBJ.');cleanup();}}
  start();return()=>{disposed=true;cleanup();};
 },[file]);
 useEffect(()=>{const prev=document.activeElement as HTMLElement;const old=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const buttons=Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])')||[]);const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',key);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',key);prev?.focus()};},[onClose]);
 return <div className="modal-backdrop model-backdrop"><section ref={dialog} className="model-dialog" role="dialog" aria-modal="true" aria-label="Выбор ракурса 3D-модели"><header><div><div className="eyebrow">ИСХОДНАЯ ГЕОМЕТРИЯ</div><h2>Выберите ракурс.</h2><p>{file.name}</p></div><button className="icon-button" onClick={onClose} aria-label="Закрыть просмотр 3D"><X/></button></header><div ref={host} className="model-canvas"/>{!ready&&!error&&<p className="model-status"><LoaderCircle size={18} className="spin"/>Открываем модель…</p>}{software&&ready&&<p className="model-status">Упрощённый просмотр без WebGL: геометрия и цвет, без текстур. Для сложных моделей включите аппаратное ускорение браузера.</p>}{error&&<p role="alert" className="error-box">{error}</p>}<div className="model-tools"><button className="secondary-button" disabled={!ready} onClick={()=>reset.current()}><RotateCcw size={16}/>Перспектива</button><button className="secondary-button" disabled={!ready} onClick={()=>rotate.current(0)}>Спереди</button><button className="secondary-button" disabled={!ready} onClick={()=>rotate.current(1)}>Сбоку</button><button className={'secondary-button '+(wireframe?'active':'')} disabled={!ready} onClick={()=>{wire.current();setWireframe(!wireframe)}}><Box size={16}/>Каркас</button></div><footer><p>Поворот — мышью; масштаб — колесом. Для ИИ будет использован снимок выбранного ракурса. GLB со встроенными ресурсами, OBJ без MTL; до 20 МБ.</p><button className="primary-button" disabled={!ready||capturing} onClick={async()=>{setCapturing(true);try{onCapture(await capture.current(),file.name)}catch{setError('Не удалось получить снимок модели. Попробуйте другой файл.');setCapturing(false)}}}><Camera size={18}/>Использовать ракурс</button></footer></section></div>;
}
