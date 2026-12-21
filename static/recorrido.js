"use strict";
const flow=document.createElement("main");
flow.className="flow";
const legacy=document.querySelector(".lab-layout");
legacy.before(flow); legacy.hidden=true;
flow.innerHTML=`<section class="landing"><div class="choices"><button class="primary" id="new"><strong>Nuevo ensayo</strong></button><button id="open"><strong>Abrir ensayo</strong></button></div><section id="picker"></section></section>
<section id="workspace" hidden><div class="projectbar"><input id="title" aria-label="Nombre del ensayo" maxlength="100"><span id="saved"></span><button id="home">Proyectos</button></div><nav class="steps" aria-label="Etapas"></nav>
<section class="flow-panel" id="data"><h2>Datos del ensayo</h2><p><a href="abbott.html" style="color:#8bd4ff">Mortalidad corregida (Abbott) →</a></p><label>Plantilla <select id="template"><option value="macetas">Macetas</option><option value="germinacion">Germinación</option></select></label><div id="importer"></div><div class="scrolltable" id="preview"></div><button class="primary" id="toDesign">Continuar a Diseño</button></section>
<section class="flow-panel" id="design"><h2>Diseño experimental</h2><p>Elegí las columnas que describen el ensayo y confirmá qué unidad recibió cada tratamiento.</p><div class="lab-fields" id="designfields"></div><p id="units"></p><label><input type="checkbox" id="confirmunit"> Confirmo la unidad experimental y el tratamiento asignado.</label><p class="notice" id="issues"></p><button class="primary" id="toAnalysis">Confirmar diseño</button></section>
<section class="flow-panel" id="analysis"><h2>Análisis</h2><div id="analysisbody"></div><details id="advanced"><summary>Avanzado</summary></details></section>
<section class="flow-panel" id="results"><h2>Resultados</h2><div id="lead"></div><p id="finding"></p><nav class="tabs"></nav><div id="tabbody"></div><div class="toolbar"><button class="primary" id="report">Descargar informe HTML</button></div></section>
<p id="feedback" role="status" aria-live="polite"></p></section>`;
const el=id=>document.getElementById(id), panels=["data","design","analysis","results"], names=["Datos","Diseño","Análisis","Resultados"];
const labels=["response","treatment","block","unit","stratum"];
let project=null, step=0, result=null, locked=false;
const originalAPI=api;
api=async function(kind,body,extra){
 if(location.port==="18465"&&kind==="sheet")return originalAPI("read-sheet",get("file").files[0],{"X-Hoja":String(body.Index),"X-LEMAR-Excel":get("file").files[0].name.split(".").pop().toLowerCase()});
 return originalAPI(kind,body,extra);
};
el("importer").append(get("file").closest(".lab-file-group"));
const fileInput = get("file");
const fileName = get("file-name");
function showSelectedFile() {
 fileName.textContent = fileInput.files[0]?.name || "Ningún archivo seleccionado";
}
fileInput.addEventListener("change", showSelectedFile);
fileInput.addEventListener("cancel", showSelectedFile);
get("example").textContent="Cargar ejemplo de la plantilla";
for(const id of labels) el("designfields").append(get(id).closest("label"));
get("stratum").closest("label").firstChild.textContent="Separar resultados por suelo u otro factor ";
el("advanced").append(get("code").closest("details"),get("images").closest(".lab-file-group"));
const originalConsole = get("console");
el("analysis").append(originalConsole);
const outputArea = document.createElement("div");
outputArea.className = "native-output";
el("analysis").append(outputArea);
outputArea.append(get("graphics"));
const exportBar = el("report").parentElement;
exportBar.append(get("download"),get("csv"));
const fullscreen = document.querySelector("[data-site-fullscreen]");
const minimize = get("minimize");
let nativeFullscreen = true;
function syncWindowControls() {
 const native = typeof window.setLabFullscreen === "function";
 const expanded = native ? nativeFullscreen : !!document.fullscreenElement;
 const label = expanded ? "Restaurar ventana" : "Maximizar";
 fullscreen.title = label;
 fullscreen.setAttribute("aria-label", label);
 fullscreen.dataset.expanded = String(expanded);
 minimize.disabled = !native;
}
fullscreen.onclick = async () => {
 try {
  if (window.setLabFullscreen) {
   await window.setLabFullscreen(!nativeFullscreen);
   nativeFullscreen = !nativeFullscreen;
  } else if (document.fullscreenElement) {
   await document.exitFullscreen();
  } else {
   await document.documentElement.requestFullscreen();
  }
 } catch (error) {
  console.warn("No se pudo cambiar el tamaño de la ventana.", error);
 }
 syncWindowControls();
};
minimize.onclick = () => window.minimizeLabWindow?.();
syncWindowControls();
window.addEventListener("load", syncWindowControls);
document.addEventListener("fullscreenchange", syncWindowControls);
for(const field of [get("code"),get("images")]) field.addEventListener("input", () => { originalConsole.open=true; });
const figureDetails = document.createElement("details");
const figureSummary = document.createElement("summary");
figureSummary.textContent = "Graficos y salida de R";
figureDetails.append(figureSummary);
el("tabbody").after(figureDetails);

el("analysisbody").append(get("form"),get("progress"),get("status"));
get("run").textContent="Generar resultados con R";
function show(n){
 (n === 3 ? figureDetails : el("analysis")).append(originalConsole,outputArea);
 step=n;panels.forEach((id,i)=>{el(id).hidden=i!==n;const b=el("workspace").querySelectorAll(".steps button")[i];b.setAttribute("aria-current",String(i===n));b.disabled=i>0&&!headers.length||i===2&&!el("confirmunit").checked||i===3&&!result;});
 el("toDesign").disabled=!headers.length;flow.scrollTo(0,0);
}
names.forEach((name,i)=>{const b=document.createElement("button");b.textContent=name;b.onclick=()=>{if(!busy)show(i)};flow.querySelector(".steps").append(b)});
function storeProject(){
 if(!project||locked)return;
 project.name=el("title").value.trim()||"Ensayo sin título";
 Object.assign(project,{h:headers,r:rows,template:el("template").value,simulado:demo,confirmed:el("confirmunit").checked,settings:{},step});
 for(const id of [...roles,"method","transform","alpha"])project.settings[id]=get(id).value;
 try{localStorage.setItem("lemar.project."+project.id,JSON.stringify(project));el("saved").textContent="Guardado en este equipo";}
 catch{el("saved").textContent="Guardado automático sin espacio. Descargá una copia del proyecto.";}
}
const backup=document.createElement("button");backup.textContent="Descargar proyecto";backup.onclick=()=>{storeProject();download("ensayo.tagolab.json",JSON.stringify(project),"application/json")};el("home").before(backup);
function enter(p){
 locked=true;project=p;result=null;headers=[];rows=[];resultDefault();get("form").reset();get("file").value="";showSelectedFile();get("sheet-field").hidden=true;workbook=null;get("data-status").textContent="Elegí un Excel, un CSV o un ejemplo.";el("preview").replaceChildren();el("issues").textContent="";el("feedback").textContent="";
 el("title").value=p.name;el("template").value=p.template||"macetas";el("confirmunit").checked=false;
 flow.querySelector(".landing").hidden=true;el("workspace").hidden=false;
 if(p.h?.length){setTable(p.h,p.r,p.name,p.simulado);for(const [k,v] of Object.entries(p.settings||{}))if([...roles,"method","transform","alpha"].includes(k))get(k).value=v;updateMethod();el("confirmunit").checked=!!p.confirmed;}
 if(p.output){result=p.output;render(result);drawResults();}
 locked=false;units();show(p.output?3:p.h?.length?1:0);storeProject();
}
el("new").onclick=()=>enter({id:crypto.randomUUID(),name:"Nuevo ensayo",template:"macetas"});
el("open").onclick=()=>{
 const picker=el("picker");picker.replaceChildren();const h=document.createElement("h3");h.textContent="Proyectos guardados";picker.append(h);
 for(const key of Object.keys(localStorage).filter(k=>k.startsWith("lemar.project."))){try{const p=JSON.parse(localStorage[key]);const b=document.createElement("button");b.textContent=p.name;b.onclick=()=>enter(p);picker.append(b)}catch{}}
 const file=document.createElement("input");file.type="file";file.accept=".json";const l=document.createElement("label");l.textContent=" Abrir copia de proyecto ";l.append(file);picker.append(l);file.onchange=async()=>{try{const p=JSON.parse(await file.files[0].text());if(typeof p.name!=="string"||!Array.isArray(p.h)||!Array.isArray(p.r))throw Error();p.id=crypto.randomUUID();delete p.output;enter(p)}catch{l.prepend("Archivo de proyecto inválido. ")}};
};
el("home").onclick=()=>{if(busy)return;storeProject();el("workspace").hidden=true;flow.querySelector(".landing").hidden=false;el("picker").replaceChildren()};
el("title").oninput=storeProject;
function units(){
 const id=choose("unit");el("units").textContent=rows.length+" registros · "+(id>=0?new Set(rows.map(r=>r[id]).filter(Boolean)).size+" unidades experimentales según "+headers[id]:"una unidad por registro si cada fila recibió el tratamiento de forma independiente");
}
function invalidate(){result=null;if(project)delete project.output;el("confirmunit").checked=false;units();show(step===3?1:step);storeProject()}
const loadTable=setTable;
setTable=function(h,r,label,isDemo){
 const bad=r.findIndex(row=>row.length!==h.length);if(bad>=0)throw Error("Fila "+(bad+2)+": revisá la cantidad de columnas.");
 loadTable(h,r,label,isDemo);el("preview").replaceChildren(resultTable(h,r.slice(0,6)));el("feedback").textContent="";
 const soil=h.findIndex(k=>norm(k)==="suelo");if(soil>=0)get("stratum").value=String(soil);
 if(!locked)invalidate();units();show(0);
};
get("example").onclick=async()=>{try{const pots=el("template").value==="macetas";
 const data=pots?csvParse(await (await fetch("macetas.csv")).text(),";"):[["Bloque","Unidad","Tratamiento","Germinacion_pct"],...Array.from({length:12},(_,i)=>[String(1+Math.floor(i/4)),"Bandeja "+(i+1),["Testigo","Hormonal","Aminoácidos","Trichoderma"][i%4],String([76,85,82,80,80,84,79,84,78,88,85,82][i])])];
 setTable(data[0],data.slice(1),"Ejemplo de "+el("template").selectedOptions[0].text,true); }catch(e){el("feedback").textContent=e.message}};
el("toDesign").onclick=()=>show(1);
el("designfields").onchange=invalidate;
function validate(){
 const cols=labels.map(choose).filter(i=>i>=0);
 if(new Set(cols).size!==cols.length)return "Asigná una columna distinta a cada función.";
 const id=choose("unit"),t=choose("treatment"),y=choose("response"), seen=new Map();
 if(y<0||t<0)return "Seleccioná la variable numérica y el tratamiento.";
 for(const [i,r] of rows.entries()){
 for(const c of cols)if(!r[c]||(c===y&&!isNumeric(r[c])))return "Fila "+(i+2)+", columna "+headers[c]+": "+(r[c]?"se esperaba un número.":"falta un valor.");
 if(id>=0){const cell=JSON.stringify([t,choose("block"),choose("stratum")].filter(k=>k>=0).map(k=>r[k]));if(seen.has(r[id])&&seen.get(r[id])!==cell)return "Fila "+(i+2)+": la unidad "+r[id]+" cambia de tratamiento, bloque o estrato. Revisá su identificador.";seen.set(r[id],cell);}
 }
 if(!el("confirmunit").checked)return "Confirmá cuál es la unidad experimental antes de continuar.";
 return "";
}
el("toAnalysis").onclick=()=>{const msg=validate();el("issues").textContent=msg;if(msg)return;get("independent").checked=choose("unit")<0;get("aggregate").checked=choose("unit")>=0;updateMethod();show(2);storeProject()};
el("confirmunit").onchange=()=>{if(!el("confirmunit").checked)invalidate();else storeProject()};
flow.addEventListener("change",e=>{if(project&&e.target.closest("#analysis")&&!busy){result=null;delete project.output;show(step);storeProject()}});
get("form").onsubmit=e=>{e.preventDefault();const msg=validate();if(msg){show(1);el("issues").textContent=msg;return}
 task("Ejecutando el análisis con R local…",async()=>{const q=settings();if(q.Unit>=0&&q.Method!=="repeated")q.Aggregate=true;
 const v=await api("run",q);lastGuided=q;render(v);result=v;project.output=v;project.method=get("method").selectedOptions[0].text;drawResults();show(3);storeProject();return "Análisis terminado.";});};
const observer=new MutationObserver(()=>{el("feedback").textContent=get("status").dataset.error==="true"?get("status").textContent:""});observer.observe(get("status"),{childList:true,attributes:true});
function color(name){const n=norm(name);for(const [k,c] of [["testigo","#65727b"],["hormonal","#217867"],["amino","#3972aa"],["trich","#a76d29"]])if(n.includes(k))return c;return "#386e75"}
const tabTypes=[["ANOVA",["anova","mixto","prueba"]],["Comparaciones",["media","descriptivo"]],["Diagnóstico",["supuesto"]]];
function resultTab(types){
 const box=document.createElement("div");const sections=get("summary").querySelectorAll("section");
 for(const sec of sections){const tables=[...sec.querySelectorAll("table")].filter(t=>{const title=t.caption?.textContent||"";return types.includes("anova")?/anova|efectos|pruebas/i.test(title):types.includes("media")?/media|descriptivo|letras/i.test(title):/supuestos/i.test(title)});if(!tables.length)continue;box.append(sec.querySelector("h3").cloneNode(true));for(const t of tables){const copy=t.cloneNode(true);for(const row of copy.tBodies[0].rows)if(types.includes("media"))row.cells[0].style.borderLeft="5px solid "+color(row.cells[0].textContent);box.append(copy,tableActions(copy,sec.querySelector("h3").textContent))}}
 if(!box.childNodes.length)box.textContent="El método seleccionado no generó esta tabla.";
 return box;
}
function drawResults(){
 const lead=el("lead");lead.replaceChildren();const all=lastRecords.filter(r=>r[0]==="descriptivo");const max=Math.max(...all.map(r=>Math.abs(Number(r[4]))),1);
 for(const level of new Set(all.map(r=>r[1]))){const h=document.createElement("h3");h.textContent="Medias · "+level;lead.append(h);for(const r of all.filter(r=>r[1]===level)){const line=document.createElement("div");line.className="mean-row";const n=document.createElement("span"),track=document.createElement("div"),bar=document.createElement("div"),value=document.createElement("b");n.textContent=r[2];value.textContent=formatResult.format(Number(r[4]));bar.className="bar";bar.style.width=(Math.abs(Number(r[4]))/max*100)+"%";bar.style.setProperty("--shade",color(r[2]));track.append(bar);line.append(n,track,value);lead.append(line)}}
 const effects=lastRecords.filter(r=>r[0]==="anova" && [norm(headers[choose("treatment")]||""),"tratamiento"].includes(norm(r[2])) && Number.isFinite(parseFloat(r[7])));
 const sentences=effects.map(r=>r[1]+" · "+(Number(r[7])<Number(get("alpha").value)?"Se detectaron diferencias entre tratamientos":"No se detectaron diferencias significativas entre tratamientos")+" (p = "+formatResult.format(Number(r[7]))+").");
 el("finding").textContent=sentences.join(" ") || "Resumen del análisis de "+rows.length+" registros. Consultá las tablas del modelo.";
 const nav=flow.querySelector(".tabs");nav.replaceChildren();for(const [title,types] of tabTypes){const b=document.createElement("button");b.textContent=title;b.onclick=()=>{for(const other of nav.children)other.setAttribute("aria-current",String(other===b));el("tabbody").replaceChildren(resultTab(types))};nav.append(b)}nav.firstChild.click();
}
el("report").onclick=()=>{const doc=document.implementation.createHTMLDocument(project.name);const heading=doc.createElement("h1");heading.textContent=project.name;const method=doc.createElement("p");method.textContent=(demo?"Datos simulados · ":"")+project.method+" · "+headers[choose("response")]+" · α = "+get("alpha").value+" · "+el("units").textContent+" · R "+result.Version;const brand=doc.createElement("p");brand.textContent="TagoLab™";const style=doc.createElement("style");style.textContent="body{max-width:920px;margin:40px auto;padding:0 24px;color:#102843;font:16px/1.55 Segoe UI,Arial,sans-serif}body>p:first-child{border-bottom:4px solid #0050c0;color:#003080;font-size:24px;font-weight:700}h1,h3,caption{color:#002060}table{width:100%;border-collapse:collapse;margin-bottom:24px}caption{text-align:left;font-weight:700}td,th{padding:7px 10px;border-bottom:1px solid #d4dfed;text-align:left}th{background:#edf4ff}pre{white-space:pre-wrap}img{break-inside:avoid}@media print{body{margin:0}thead{display:table-header-group}}";doc.head.append(style);doc.documentElement.lang="es-AR";doc.body.append(brand,heading,method,el("finding").cloneNode(true));for(const img of get("plots").querySelectorAll("img")){const im=img.cloneNode();im.style.maxWidth="100%";doc.body.append(im)}for(const [,types] of tabTypes){const section=resultTab(types);section.querySelectorAll("button").forEach(button=>button.remove());doc.body.append(section);}const pre=doc.createElement("pre");pre.textContent=lastOutput;doc.body.append(pre);download("Informe-TagoLab.html","<!doctype html>"+doc.documentElement.outerHTML,"text/html;charset=utf-8")};
