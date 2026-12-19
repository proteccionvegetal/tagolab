"use strict";

// The backup is limited to the applied table, on this browser; never run saved R code.
let backupDb, backupAvailable=false;
const localBackupKey="aplicada";
function openTagoBackup(){
  if(!backupDb)backupDb=new Promise((resolve,reject)=>{
    const request=indexedDB.open("TagoLab-respaldo-local-v1",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("tablas");
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error("El almacenamiento local está bloqueado."));
  }).catch(error=>{backupDb=undefined;throw error;});
  return backupDb;
}
async function tagoBackupAccess(mode,operation){
  const db=await openTagoBackup();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("tablas",mode);
    const req=operation(tx.objectStore("tablas"));
    tx.oncomplete=()=>resolve(req.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||new Error("El navegador no pudo guardar el respaldo."));
  });
}
function refreshTagoBackupButtons(){
  get("backup-restore").hidden=!backupAvailable||currentTable;
  get("backup-remove").hidden=!backupAvailable;
}
const describeBackup=date=>new Date(date).toLocaleString("es-AR");
async function persistTagoTable(engine){
  const status=get("backup-status");
  try{
    const data=await engine.evalR("serialize(datos, NULL, version=2)");
    let bytes;
    try{bytes=Uint8Array.from(await data.toArray());}finally{await engine.destroy(data);}
    const when=new Date().toISOString();
    const applied=(tagoTrace.restoredEdits||0)+tagoTrace.steps.filter(step=>step.dataEdit===true).length;
    await tagoBackupAccess("readwrite",store=>store.put({version:1,when,bytes,applied},localBackupKey));
    backupAvailable=true;
    status.textContent="Tabla aplicada respaldada en este navegador: "+describeBackup(when)+".";
  }catch(error){
    status.textContent="No se pudo actualizar el respaldo local. Descargá la tabla editada para conservar una copia.";
  }finally{refreshTagoBackupButtons();}
}
get("backup-restore").addEventListener("click",()=>{
  if(currentTable||taskBusy)return;
  void task("Recuperando la tabla respaldada…",async engine=>{
    const row=await tagoBackupAccess("readonly",store=>store.get(localBackupKey));
    if(row?.version!==1||!(row.bytes instanceof Uint8Array)||!row.bytes.length)throw new Error("El respaldo local no está disponible.");
    const path="/tmp/tagolab-respaldo.rds";
    await engine.FS.writeFile(path,row.bytes);
    try{
      await importTable(engine,'local({ respaldo <- readRDS("/tmp/tagolab-respaldo.rds"); if(!is.data.frame(respaldo)) stop("Respaldo inválido."); respaldo })');
      await startTagoTrace(engine,{kind:"backup",restoredAt:row.when});
      tagoTrace.restoredEdits=Number.isSafeInteger(row.applied)&&row.applied>=0?row.applied:0;
      get("data-status").textContent+=" · respaldo local recuperado";
      get("backup-status").textContent="Se recuperó la tabla del "+describeBackup(row.when)+". Volvé a configurar y ejecutar el análisis.";
    }finally{try{await engine.FS.unlink(path);}catch{}refreshTagoBackupButtons();}
  });
});
get("backup-remove").addEventListener("click",async()=>{
  if(taskBusy)return;
  try{
    await tagoBackupAccess("readwrite",store=>store.delete(localBackupKey));
    backupAvailable=false;
    get("backup-status").textContent="Respaldo local borrado. La tabla abierta no se modificó.";
  }catch{get("backup-status").textContent="No se pudo borrar el respaldo local.";}
  refreshTagoBackupButtons();
});
tagoBackupAccess("readonly",store=>store.get(localBackupKey)).then(row=>{
  if(!row||currentTable)return;
  backupAvailable=true;
  get("backup-status").textContent="Hay una tabla respaldada el "+describeBackup(row.when)+".";
  get("backup-restore").closest("details").open=true;
  refreshTagoBackupButtons();
}).catch(()=>{
  get("backup-status").textContent="El almacenamiento local no está disponible. Podés descargar la tabla como CSV.";
});
