// GLB is parsed locally. Refuse remote resources and unsupported compression before loading.
export function validateGLB(buffer:ArrayBuffer){
 const view=new DataView(buffer);
 if(buffer.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)throw new Error('Файл не является корректной GLB-моделью версии 2.');
 const jsonLength=view.getUint32(12,true);
 if(view.getUint32(16,true)!==0x4e4f534a||jsonLength>buffer.byteLength-20)throw new Error('В GLB повреждено описание модели.');
 let data;try{data=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)).replace(/\0+$/,''));}catch{throw new Error('В GLB повреждено описание модели.');}
 for(const item of [...(data.buffers||[]),...(data.images||[])])if(item.uri&&!/^data:/.test(item.uri))throw new Error('Экспортируйте GLB со встроенными текстурами и буферами, без внешних файлов.');
 if((data.extensionsRequired||[]).some((name:string)=>['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(name)))throw new Error('Эта модель использует сжатие. Экспортируйте GLB без Draco, Meshopt и KTX2 либо используйте OBJ.');
 return data;
}
