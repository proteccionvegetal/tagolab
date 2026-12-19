"use strict";
const get = id => document.getElementById("lab-" + id);
const token=location.pathname.split("/").filter(Boolean)[1];
let headers=[], rows=[], imageIDs=[], imageTypes=[], previewURLs=[], workbook, demo=false, busy=false, lastOutput="", lastGuided=null, lastRecords=[], manualDirty=false;
const formatResult = new Intl.NumberFormat("es-AR", {maximumSignificantDigits:5});
const example = [["Suelo","Bloque","Tratamiento","Altura (cm)","Diámetro (mm)"],
 ...["Pobre","Rico"].flatMap((s,j)=>[1,2,3].flatMap(b=>["Testigo","Hormonal","Aminoácidos","Trichoderma"].map((t,k)=>[
    s,String(b),t,String(50+j*8+b+4*k+((k*b+j)%5)),String((18+j+b+k*2+((k+b)%4))/10)
 ])))];
const roles=["response","treatment","block","stratum","factor","plot-id","unit"];
const choose=(id)=>get(id).value===""?-1:Number(get(id).value);
const clean=(s)=>String(s??"").replace(/^\uFEFF/,"").trim();
function isNumeric(c) {
 let s=clean(c);
 if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");
 return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(Number(s));
}
function norm(x){return x.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();}
function status(text,error=false){const el=get("status");el.textContent=text;el.dataset.error=String(error);}
async function api(kind, body, extra={}) {
 const options={method:"POST",headers:{"X-LEMAR-Key":token,...extra}};
 if(body instanceof Blob)options.body=body;
 else {options.body=JSON.stringify(body);options.headers["Content-Type"]="application/json";}
 const r=await fetch("api/"+kind,options);
 let v;try {v=await r.json();}catch{throw new Error("No se pudo comunicar con R local.");}
 if(!r.ok)throw new Error(v.Error||"Hubo un problema en el puente local.");
 return v;
}
function syncRun(){get("run").disabled=busy||!headers.length||get("response").options.length===0;get("download").disabled=busy||!lastOutput;get("csv").disabled=busy||!lastRecords.length;}
async function task(message,fn){
 if(busy)return;
 busy=true;
 const cs=[...document.querySelectorAll(".lab-layout :is(input,select,button,textarea)")];
 const was=cs.map(x=>x.disabled);cs.forEach(x=>x.disabled=true);
 get("progress").hidden=false;status(message);
 try{const done=await fn();if(typeof done==="string")status(done);}
 catch(e){status(e.message||String(e),true);}
 finally{busy=false;get("progress").hidden=true;cs.forEach((x,i)=>x.disabled=was[i]);syncRun();}
}
function resultDefault(){
 lastOutput="";lastRecords=[];lastGuided=null;
 get("summary").replaceChildren();get("plots").replaceChildren(); get("graphics").hidden=true;
 get("output").textContent="Los resultados aparecen aquí.";get("console").open=true;
 syncRun();
}
function setTable(h,r,label,isDemo=false){
 h=h.map(clean);
 if(h.length<2||h.length>128||new Set(h).size!==h.length||h.some(s=>!s||s.includes("\u0000")))throw new Error("Usá entre 2 y 128 encabezados únicos y no vacíos.");
 if(!r.length||r.length>20000||r.some(row=>row.length!==h.length))throw new Error("Se necesitan entre 1 y 20.000 filas con el mismo número de columnas que los encabezados.");
 headers=h;rows=r.map(row=>row.map(clean));demo=isDemo;resultDefault();
 const numeric=headers.map((_,i)=>rows.some(row=>isNumeric(row[i])));
 const empty={block:"Sin bloque",stratum:"Sin separar",factor:"Elegí una columna","plot-id":"Elegí una columna",unit:"Sin identificador"};
 const prefer={treatment:["tratamiento","grupo","a"],block:["bloque"],unit:["unidad experimental","unidad_experimental","unidad","id unidad"]};
 for(const id of roles) {
   const select=get(id);select.replaceChildren();
   if(empty[id])select.add(new Option(empty[id],""));
   headers.forEach((c,i)=>{if(id!=="response"||numeric[i])select.add(new Option(c,String(i)))});
   if(prefer[id]){
    const match=headers.findIndex(c=>prefer[id].includes(norm(c)));
    if(match>=0)select.value=String(match);
   }
 }
 const notRole=new Set([choose("treatment"),choose("block"),choose("unit")]);
 const resp=[...get("response").options].find(x=>!notRole.has(Number(x.value)));
 if(resp)get("response").value=resp.value;
 get("independent").checked=isDemo;get("aggregate").checked=false;
 get("data-status").textContent=rows.length+" filas · "+headers.length+" columnas · "+label+(isDemo?" · simulado":"");
 updateMethod();updateBatch();syncRun();
}
function csvParse(text,separator){
 const s=text.replace(/^\uFEFF/,"");let table=[], row=[],f="",q=false,closed=false;
 const field=()=>{row.push(f);f="";closed=false;};
 const line=()=>{field();if(row.some(v=>v.trim()!==""))table.push(row);row=[];};
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(q){if(c==='"'){if(s[i+1]==='"'){f+='"';i++;}else{q=false;closed=true;}}else f+=c;continue;}
  if(c===separator){field();continue;}
  if(c==="\r"||c==="\n"){if(c==="\r"&&s[i+1]==="\n")i++;line();continue;}
  if(c==='"'&&!f&&!closed){q=true;continue;}
  if(closed){if(c===" "||c==="\t")continue;throw new Error("CSV no válido: hay texto después de comillas de cierre.");}
  f+=c;
 }
 if(q)throw new Error("Hay comillas sin cerrar en el CSV.");
 if(row.length||f||closed)line();
 return table;
}
const isExcel=(f)=>f&&/\.xlsx?$/i.test(f.name);
get("file").onchange=()=>{
 const f=get("file").files[0];workbook=null;get("sheet").replaceChildren();
 get("sheet-field").hidden=true;get("format-field").hidden=!!isExcel(f);
 if(isExcel(f))task("Leyendo las hojas con R nativo…",async()=>{
   if(f.size>24*1024*1024)throw new Error("El libro supera el límite de 24 MiB.");
   const ext=f.name.toLowerCase().endsWith(".xlsx")?"xlsx":"xls";
   workbook=await api("workbook",f,{"X-LEMAR-Excel":ext});
   get("sheet").replaceChildren(...workbook.Sheets.map((name,i)=>new Option(name,String(i+1))));
   get("sheet-field").hidden=false;
   return "Elegí una hoja y pulsá «Cargar tabla».";
 });
};
get("load").onclick=()=>{
 const f=get("file").files[0];if(!f){status("Elegí un archivo CSV o Excel.",true);return;}
 task("Cargando datos locales…",async()=>{
  if(f.size>24*1024*1024)throw new Error("El archivo supera 24 MiB.");
  if(isExcel(f)){
   if(!workbook)throw new Error("No se pudo leer el libro. Seleccionalo otra vez.");
   const i=Number(get("sheet").value);
   const d=await api("sheet",{Id:workbook.Id,Index:i});
   setTable(d.Headers,d.Rows,f.name+" · "+workbook.Sheets[i-1]);
  }else{
   const b=await f.arrayBuffer();let decoded;
   try{decoded=new TextDecoder("utf-8",{fatal:true}).decode(b);}catch{decoded=new TextDecoder("windows-1252").decode(b);}
   const data=csvParse(decoded,get("format").value==="semicolon"?";":",");
   if(data.length<2)throw new Error("No se encontraron encabezados y datos.");
   setTable(data[0],data.slice(1),f.name);
  }
  return "Tabla disponible para el análisis guiado y el editor local.";
 });
};
get("example").onclick=()=>{
 try{setTable(example[0],example.slice(1),"Ejemplo de algodón",true);status("Ejemplo simulado. Para tus datos, importá tu propia planilla.");}
 catch(e){status(e.message,true);}
};
get("images").onchange=()=>{
 const ff=[...get("images").files];if(!ff.length)return;
 task("Preparando imágenes locales…",async()=>{
  for(const f of ff){
   if(f.size>10*1024*1024)throw new Error(f.name+" supera 10 MiB.");
   const v=await api("image",f,{"Content-Type":f.type});imageIDs.push(v.Id);imageTypes.push(f.name.toLowerCase());
   const url=URL.createObjectURL(f);previewURLs.push(url);
   const fig=document.createElement("figure"),im=document.createElement("img"),cap=document.createElement("figcaption");
   im.src=url;im.alt=f.name;cap.textContent=f.name;fig.append(im,cap);get("gallery").append(fig);
  }
  get("image-status").textContent=imageIDs.length+" imágenes locales. En el editor: vector imagenes.";
  get("images").value="";
  return "Imágenes listas. Las podés abrir desde R con sus rutas locales.";
 });
};
function updateMethod(){
 const m=get("method").value, s=m==="split", p=m==="repeated", f=m==="factorial";
 get("factor-field").hidden=!(s||p||f);get("factor").required=s||p||f;
 get("factor-label").textContent=p?"Momento o tiempo":s?"Factor B de subparcela":"Segundo factor (B)";
 get("plot-id-field").hidden=!(s||p);get("plot-id").required=s||p;
 get("plot-id-label").textContent=p?"Identificador del sujeto o unidad":"Identificador de parcela principal";
 get("unit-help").textContent=p?"La misma unidad debe tener el mismo identificador en todos los momentos.":"Identificá la parcela principal, no cada una de sus subparcelas.";
 get("unit-field").hidden=s||p;
 get("independence-field").hidden=s||p||m==="descriptive"||choose("unit")>=0;
 get("aggregate-field").hidden=!(s||p||choose("unit")>=0);
 get("assumption-note").textContent=m==="kruskal"?"Kruskal–Wallis requiere observaciones independientes y no admite bloques.":p?"Modelo mixto con intercepto aleatorio por sujeto.":s?"Se aplican términos de error distintos a parcela principal y subparcela.":"El ANOVA incluye Shapiro–Wilk de residuos y Levene centrado en la mediana.";
 updateBatch();
}
function updateBatch(){
 const c=get("batch");const old=new Set([...c.querySelectorAll(":checked")].map(x=>x.value));
 const skip=new Set(roles.map(choose).filter(i=>i>=0));
 const options=[...get("response").options].filter(x=>!skip.has(Number(x.value)));
 c.replaceChildren(...options.map(x=>{
  const l=document.createElement("label"),i=document.createElement("input");i.type="checkbox";i.value=x.value;i.checked=old.has(i.value);l.append(i," "+x.textContent);return l;
 }));
 get("batch-count").textContent=c.querySelectorAll(":checked").length?" · "+c.querySelectorAll(":checked").length:"";
}
get("method").onchange=updateMethod;
for(const k of roles){get(k).addEventListener("change",k==="unit"?updateMethod:updateBatch);}
get("batch").onchange=()=>{get("batch-count").textContent=" · "+get("batch").querySelectorAll(":checked").length;};
function settings(){
 const m=get("method").value,split=m==="split",rep=m==="repeated",factor=m==="factorial"||split;
 return {Headers:headers,Rows:rows,Responses:[...new Set([choose("response"),...Array.from(get("batch").querySelectorAll(":checked"),x=>Number(x.value))])],
  Treatment:choose("treatment"),Block:choose("block"),Stratum:choose("stratum"),Factor:factor?choose("factor"):-1,
  Unit:rep?choose("plot-id"):split?-1:choose("unit"),Time:rep?choose("factor"):-1,Whole:split?choose("plot-id"):-1,
  Method:m,Transform:get("transform").value||"none",Alpha:Number(get("alpha").value),
  Independent:get("independent").checked,Aggregate:!get("aggregate-field").hidden&&get("aggregate").checked};
}
function resultTable(headers, rows) {
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const label of headers) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  return table;
}

function downloadTablePng(table, title) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const rows = Array.from(table.rows, row => Array.from(row.cells));
  const padding = 16;
  const rowHeight = 34;
  const heading = table.caption.textContent;
  const columnWidths = rows[0].map((_, column) => Math.ceil(Math.max(
    ...rows.map((row, index) => {
      const cell = row[column];
      context.font = (index === 0 || cell.className ? "bold " : "") + "14px Arial";
      return context.measureText(cell.textContent).width;
    })
  )) + padding * 2);
  context.font = "bold 18px Arial";
  const width = Math.ceil(Math.max(
    columnWidths.reduce((total, column) => total + column, 0),
    context.measureText(title).width, context.measureText(heading).width
  )) + padding * 2;
  const height = 88 + rows.length * rowHeight;
  const scale = Math.min(3, 8192 / width, 8192 / height, Math.sqrt(16000000 / (width * height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  context.scale(scale, scale);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#13493b";
  context.font = "bold 18px Arial";
  context.fillText(heading, padding, 28);
  context.font = "14px Arial";
  context.fillText(title, padding, 50);
  for (const [index, row] of rows.entries()) {
    const y = 72 + index * rowHeight;
    context.fillStyle = index === 0 ? "#d8ebe4" : index % 2 ? "#f1f7f4" : "#ffffff";
    context.fillRect(padding, y, width - padding * 2, rowHeight);
    let x = padding;
    for (const [column, cell] of row.entries()) {
      context.fillStyle = cell.classList.contains("lab-warning") ? "#784300" : "#163d34";
      context.font = (index === 0 || cell.className ? "bold " : "") + "14px Arial";
      context.fillText(cell.textContent, x + padding, y + 22);
      x += columnWidths[column];
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) {
      reject(new Error("No se pudo generar el PNG."));
      return;
    }
    const name = (title + "-" + heading).normalize("NFD").replace(/\p{M}/gu, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 140);
    downloadBlob(name + ".png", blob);
    resolve();
  }, "image/png"));
}

function tableActions(table, title) {
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copiar para Word/Excel";
  const feedback = document.createElement("span");
  feedback.setAttribute("role","status");
  copy.onclick = async () => {
    const text = [...table.rows].map(row => [...row.cells].map(cell => {
      const value = cell.textContent;
      return /[\t\n"]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value;
    }).join("\t")).join("\n");
    try {
      if (typeof ClipboardItem !== "function" || !navigator.clipboard?.write) throw new Error();
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([table.outerHTML],{type:"text/html"}),
        "text/plain": new Blob([text],{type:"text/plain"})
      })]);
      feedback.textContent = " Tabla copiada.";
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        feedback.textContent = " Tabla copiada.";
      } catch {
        feedback.textContent = " El navegador bloqueó la copia.";
      }
    }
  };
  const controls = document.createElement("div");
  controls.className = "lab-table-actions";
  const png = document.createElement("button");
  png.type = "button";
  png.textContent = "Descargar PNG";
  png.onclick = async () => {
    try {
      await downloadTablePng(table, title);
      feedback.textContent = " PNG generado.";
    } catch {
      feedback.textContent = " No se pudo generar el PNG.";
    }
  };
  controls.append(copy,png,feedback);
  return controls;
}

function publicationFigure(name,url,index) {
  const figure = document.createElement("figure");
  figure.className = "lab-means-preview";
  const image = new Image();
  image.alt = name;
  image.src = url;
  const caption = document.createElement("figcaption");
  const svg = document.createElement("a");
  svg.href = url;
  svg.download = "tagolab-" + index + ".svg";
  svg.textContent = "SVG";
  const png = document.createElement("button");
  png.type = "button";
  png.textContent = "PNG · 2400 px";
  png.onclick = async () => {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = Math.round(canvas.width*image.naturalHeight/image.naturalWidth);
    canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "tagolab-" + index + ".png";
    link.click();
  };
  caption.append(name," · ",svg," ",png);
  figure.append(image,caption);
  return figure;
}

function meansVector(rows, level) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  function draw(tag, attrs, label) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (label !== undefined) node.textContent = label;
    svg.append(node);
  }
  const width = Math.max(600, rows.length * 82 + 80);
  const values = rows.map(row => Number(row[1]));
  const min = Math.min(0,...values);
  const max = Math.max(0,...values);
  const range = max-min || 1;
  const y = value => 245 - (value-min)/range*165;
  svg.setAttribute("viewBox", "0 0 " + width + " 385");
  svg.setAttribute("font-family", "sans-serif");
  svg.setAttribute("font-size", "13");
  draw("rect",{width,height:385,fill:"white"});
  draw("text",{x:20,y:25,"font-size":16,"font-weight":"bold"}, "Medias · " + level);
  draw("text",{x:20,y:46}, rows[0][3] + " · " + rows[0][4] + " · α = " + formatResult.format(rows[0][5]));
  draw("line",{x1:45,x2:width-20,y1:y(0),y2:y(0),stroke:"#47606e"});
  const step = (width-72)/rows.length;
  rows.forEach(([label,,letters], i) => {
    const x = 46 + step*(i+.5);
    const top = y(Math.max(0,values[i]));
    draw("rect",{x:x-22,y:top,width:44,height:Math.abs(y(values[i])-y(0)),fill:"#24688a"});
    draw("text",{x,y:top-8,"text-anchor":"middle","font-weight":"bold"}, letters + " · " + formatResult.format(values[i]));
    draw("text",{x,y:260,transform:"rotate(38 "+x+" 260)"}, label.length > 24 ? label.slice(0,23)+"…" : label);
  });
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const link = document.createElement("a");
  link.href = url;
  link.download = "medias-tagolab.svg";
  link.textContent = "Descargar gráfico SVG";
  const figure = document.createElement("figure");
  figure.className = "lab-means-preview";
  const image = new Image();
  image.alt = "Medias por tratamiento y letras de significancia para " + level;
  image.src = url;
  const caption = document.createElement("figcaption");
  caption.append(link);
  figure.append(image,caption);
  return figure;
}

function renderSummary(records) {
  const output = get("summary");
  output.replaceChildren();
  const groups = new Map();
  for (const [type,level,...values] of records) {
    if (!groups.has(level)) groups.set(level, {anova:[], mixto:[], prueba:[], supuesto:[], aviso:[], descriptivo:[], media:[], grafico:[]});
    groups.get(level)[type]?.push(values);
  }
  const number = value => value && Number.isFinite(Number(value)) ? formatResult.format(value) : "—";
  const meanSD = (mean, sd) => number(mean) + " ± " + number(sd);
  let chartIndex = 0;
  for (const [level, group] of groups) {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = level;
    section.append(title);
    if (group.descriptivo.length) {
      const table = resultTable(["Grupo","n","Media ± DE"], group.descriptivo.map(
        ([name,n,mean,sd]) => [name,number(n),meanSD(mean,sd)]
      ));
      table.createCaption().textContent = "Estadísticos descriptivos";
      section.append(table,tableActions(table,level));
    }
    if (group.anova.length && group.supuesto.length) {
      const alert = document.createElement("p");
      const failed = group.supuesto.filter(row => Number(row[3]) < Number(row[4]));
      alert.className = failed.length || group.supuesto.length < 2 ? "lab-warning" : "lab-significant";
      alert.textContent = failed.length ? "Revisá los supuestos: " + failed.map(row => row[0]).join(" y ") + ". Consultá el gráfico Q–Q y los residuos antes de decidir una transformación."
        : group.supuesto.length < 2 ? "Diagnóstico incompleto. Consultá las notas de esta sección."
        : "Shapiro–Wilk y Levene no detectaron evidencia de incumplimiento al nivel α elegido.";
      section.append(alert);
    }
    for (const [type,label] of [["anova","Cuadro de ANOVA"],["mixto","Efectos fijos del modelo mixto"],["prueba","Pruebas del modelo"],["supuesto","Diagnóstico de supuestos"]]) {
      const data = group[type];
      if (!data.length) continue;
      const anova = type === "anova";
      const mixed = type === "mixto";
      const headers = anova ? ["FV","SC","gl","CM","F","p-valor"] :
        mixed ? ["Efecto","gl num.","gl den.","F","p-valor"] : ["Prueba o efecto","gl","Estadístico","p"];
      const pIndex = headers.length-1;
      const table = resultTable(headers,
        data.map(row => [row[0], ...row.slice(1,pIndex+1).map(number)]));
      const caption = table.createCaption();
      caption.textContent = label;
      data.forEach((row,i) => {
        if (!Number.isFinite(Number(row[pIndex])) || Number(row[pIndex]) >= Number(row[pIndex+1])) return;
        const cell = table.tBodies[0].rows[i].cells[pIndex];
        cell.className = type === "supuesto" ? "lab-warning" : "lab-significant";
        cell.append(type === "supuesto" ? " · Revisar supuesto" : " · Significativo");
      });
      section.append(table,tableActions(table,level));
    }
    for (const [message] of group.aviso) {
      const note = document.createElement("p");
      note.className = "lab-warning";
      note.textContent = message;
      section.append(note);
    }
    if (group.media.length) {
      const table = resultTable(["Tratamiento","Media ± DE","Grupo"], group.media.map(
        ([name,mean,letters,,,,sd]) => [name,meanSD(mean,sd),letters]
      ));
      const caption = table.createCaption();
      const descriptive = group.media[0][4] === "Medias descriptivas";
      caption.textContent = descriptive ? "Medias descriptivas por combinación" : group.media[0][4] + " · Letras de significancia";
      section.append(table,tableActions(table,level));
      if (!descriptive && !group.grafico.some(([name]) => name === "Medias ± EE y letras")) section.append(meansVector(group.media,level));
    }
    for (const [name,url] of group.grafico) {
      section.append(publicationFigure(name,url,++chartIndex));
    }
    output.append(section);
  }
}

function render(v){
 const records=[];
 lastOutput=(v.Text||"").split(/\r?\n/).filter(l=>{
  if(!l.startsWith("@@lemarlab|"))return true;
  try{records.push(l.split("|").slice(1).map(decodeURIComponent));return false;}catch{return true;}
 }).join("\n");
 lastRecords=records.filter(x=>["descriptivo","anova","mixto","prueba","supuesto","media"].includes(x[0]));
 for(const row of records.filter(x=>x[0]==="grafico"))row[3]=(v.Vectors||{})[row[3]]||"";
 renderSummary(records.filter(x=>x[0]!=="grafico"||x[3]));
 get("console").open=!!v.Fail||!records.length;
 get("output").textContent=lastOutput||"La ejecución terminó sin salida de texto.";
 const plots=v.Plots||[];get("graphics").hidden=!plots.length;
 get("plots").replaceChildren(...plots.map((png,i)=>{
  const fig=document.createElement("figure"), im=new Image(), cap=document.createElement("figcaption"),dl=document.createElement("a");
  im.src=png;im.alt="Gráfico "+(i+1)+" generado en R";im.title="Ampliar gráfico";im.tabIndex=0;
  const zoom=()=>{const d=document.createElement("dialog"),en=new Image();en.src=png;en.alt=im.alt;d.append(en);
   d.addEventListener("click",()=>d.close());d.addEventListener("close",()=>d.remove());document.body.append(d);d.showModal();};
  im.onclick=zoom;im.onkeydown=e=>{if(e.key==="Enter")zoom();};
  dl.href=png;dl.download="grafico-R-"+(i+1)+".png";dl.textContent="PNG ↓";
  cap.append(im.alt+" ",dl);fig.append(im,cap);return fig;
 }));
 syncRun();
 if(v.Fail)throw new Error(v.Error||"R no completó el análisis: consultá la salida.");
 return "Resultados generados por R "+(v.Version||"nativo")+" · sin conexión.";
}
get("form").onsubmit=e=>{
 e.preventDefault();
 task("Ejecutando el modelo en R nativo…",async()=>{
  const q=settings();
  if(q.Method!=="descriptive"&&q.Method!=="split"&&q.Method!=="repeated"&&q.Unit<0&&!q.Independent)
   throw new Error("Elegí la unidad experimental o confirmá que las filas son independientes.");
  const v=await api("run",q);lastGuided=q;manualDirty=false;
  return render(v);
 });
};
get("code").addEventListener("input",()=>manualDirty=true);
get("run-code").onclick=()=>{
 if(!confirm("El código R escrito se ejecutará localmente con tus permisos. Puede leer o cambiar archivos y usar red si el código lo pide. ¿Confirmás que lo revisaste y querés ejecutarlo?"))return;
 task("Ejecutando código R confirmado…",async()=>{manualDirty=true;return render(await api("run",{
  Method:"code",ConfirmCode:true,Code:get("code").value,Headers:headers,Rows:rows,Images:imageIDs}));});
};
get("image-example").onclick=()=>{
 if(!imageTypes.some(x=>x.endsWith(".png"))){status("Adjuntá primero un PNG.",true);return;}
 task("Abriendo el PNG con R local…",async()=>{const v=await api("run",{Method:"image",Images:imageIDs});
  get("code").value=get("image-code").textContent;manualDirty=true;return render(v);});
};
function download(name,contents,type="text/plain;charset=utf-8"){downloadBlob(name,new Blob([contents],{type}));}
function downloadBlob(name,blob){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
get("download").onclick=()=>download("tagolab-resultados.txt",lastOutput);
get("csv").onclick=()=>{
 const quote=x=>{let v=String(x??"");if(/^[ \t\r]*[=+@-]/.test(v)&&!isNumeric(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';};
 const h=["Tipo","Variable / estrato","Término","Valor 1","Valor 2","Valor 3","Valor 4","Valor 5","Valor 6","Valor 7"];
 const out=[h,...lastRecords.map(r=>h.map((_,i)=>{const v=r[i]??"";return i>=3&&isNumeric(v)?v.replace(".",","):v;}))];
 download("tagolab-resumen.csv","\uFEFF"+out.map(row=>row.map(quote).join(";")).join("\r\n"),"text/csv;charset=utf-8");
};
get("download-code").onclick=()=>{
 if(!lastGuided||manualDirty){download("tagolab-script-manual.R",get("code").value);return;}
 task("Preparando un script reproducible…",async()=>{
  const x=await api("script",lastGuided);download("tagolab-analisis.R",x.Script);return "Archivo R con datos y modelo guardado.";
 });
};
document.querySelector("[data-site-fullscreen]").onclick=async()=>{
 try {if(window.toggleLabWindow){await window.toggleLabWindow();return;}if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
 catch{status("Para ampliar la ventana, usá el botón maximizar de Windows.");}
};
window.addEventListener("beforeunload",()=>previewURLs.forEach(URL.revokeObjectURL));

document.querySelector("#lab-exit").onclick = async () => {
 if (window.closeLabWindow) { await window.closeLabWindow(); return; }
 if (document.fullscreenElement) await document.exitFullscreen();
 document.querySelector("main").hidden = true;
 document.querySelector(".lab-view-actions").hidden = true;
 document.querySelector("#lab-exit").hidden = true;
 const reopen = document.createElement("button");
 reopen.textContent = "Volver a la vista previa";
 reopen.onclick = () => location.reload();
 document.querySelector("header").append(reopen);
};