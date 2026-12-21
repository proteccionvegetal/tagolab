"use strict";
let tagoTrace={source:null,steps:[]};
let lastResultRecords=[];
const resultSchemas={
 abbott:['Serie','Lectura','Detalle de lectura','Tratamiento','Vivos','Muertos','No encontrados','Mortalidad observada (%)','Mortalidad del testigo (%)','Mortalidad corregida Abbott (%)','Estado'],
 anova:['Análisis/estrato','Fuente de variación','SC','gl','CM','F','p','Alfa'],
 mixto:['Análisis/estrato','Efecto','gl num.','gl den.','F','p','Alfa'],
 media:['Análisis/estrato','Tratamiento','Media (escala del modelo)','Letras (CLD)','Variable','Método','Alfa','DE','EE','IC inferior','IC superior','Media re-transformada','n'],
 supuesto:['Análisis/estrato','Prueba','gl','Estadístico','p','Alfa'],
 prueba:['Análisis/estrato','Prueba o efecto','gl','Estadístico','p','Alfa'],
 descriptivo:['Análisis/estrato','Grupo','n','Media','DE'],
 auditoria:['Variable y alcance','Indicador','Cantidad'],
 balance:['Análisis/estrato','Nivel del diseño','Estado','Celda','Unidades'],
 atipico:['Análisis/estrato','Diagnóstico','Filas de tabla','Residuo','Umbral'],
 consolidado:['Análisis/estrato','Variable','Modelo','Transformación','Efecto principal','p','Normalidad','Homogeneidad']
};
const resultNumeric={abbott:[4,5,6,7,8,9],anova:[2,3,4,5,6,7],mixto:[2,3,4,5,6],media:[2,6,7,8,9,10,11,12],supuesto:[2,3,4,5],prueba:[2,3,4,5],descriptivo:[2,3,4],auditoria:[2],balance:[4],atipico:[3,4],consolidado:[5]};
let resultCsvFormat='semicolon';
function resultCsv(type,records,format='semicolon') {
 const numeric=resultNumeric[type], head=resultSchemas[type], decimalComma=format!=='comma';
 const table=[head,...records.filter(r=>r[0]===type).map(r=>head.map((_,i)=>{
  const v=String(r[i+1]??'');
  if(numeric.includes(i)) { const n=v.trim();return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(n)?(decimalComma?n.replace('.',','):n):''; }
  return /^[\s\u200b\ufeff]*[=+@-]|^[\t\r\n]/u.test(v)?"'"+v:v;
 }))];
 return '\uFEFF'+table.map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(decimalComma?';':',')).join('\r\n')+'\r\n';
}
function setResultDownloads(records) {
 lastResultRecords=records.filter(r=>Object.hasOwn(resultSchemas,r[0]));
 const wrap=document.getElementById('lab-result-csv-menu'),button=document.getElementById('lab-download-csv');
 if(!wrap||!button)return;
 wrap.replaceChildren();button.disabled=!lastResultRecords.length;button.setAttribute('aria-expanded','false');wrap.hidden=true;
 if(!lastResultRecords.length)return;
 const label=document.createElement('label'),format=document.createElement('select');
 label.textContent='Formato del CSV (último análisis ejecutado)';
 format.append(new Option('Excel (Argentina): punto y coma, decimal con coma','semicolon'),new Option('Estándar: coma, decimal con punto','comma'));
 format.value=resultCsvFormat;format.addEventListener('change',()=>{resultCsvFormat=format.value;});label.append(format);wrap.append(label);
 for(const [type,title] of [['abbott','CSV de mortalidad (Abbott)'],['auditoria','CSV de auditoría de datos'],['consolidado','CSV del resumen multivariable'],['balance','CSV de balance por celda'],['atipico','CSV de posibles atípicos'],['anova','CSV de ANOVA'],['mixto','CSV de efectos fijos'],['media','CSV de medias y letras'],['supuesto','CSV de supuestos'],['prueba','CSV de pruebas'],['descriptivo','CSV de descriptivos']]) {
  if(!lastResultRecords.some(r=>r[0]===type))continue;
  const option=document.createElement('button');option.type='button';option.textContent=title;
  option.onclick=()=>downloadBlob('tagolab-'+type+'.csv',new Blob([resultCsv(type,lastResultRecords,resultCsvFormat)],{type:'text/csv;charset=utf-8'}));wrap.append(option);
 }
}
document.getElementById("lab-download-csv")?.addEventListener("click",event=>{
  const menu=document.getElementById("lab-result-csv-menu");
  menu.hidden=!menu.hidden;
  event.currentTarget.setAttribute("aria-expanded",String(!menu.hidden));
});
async function startTagoTrace(engine,source) {
  await engine.evalRVoid(".tagolab_importada <- datos");
  tagoTrace={source,steps:[]};
}
function traceTago(kind,code,info={}) {
  if(code.trim())tagoTrace.steps.push({kind,code,...info,at:new Date().toISOString()});
}
function rDump(engine,expr) {
  return engine.evalRString('paste(capture.output(dput('+expr+',control=c("keepNA","keepInteger","niceNames","showAttributes","hexNumeric"))),collapse=intToUtf8(10L))');
}
async function buildTagoRepro(engine,hasTable,draft,plan=null) {
  const {source}=tagoTrace, steps=[...tagoTrace.steps];
  if(plan?.code) steps.push({kind:"Configuración guiada actual (no ejecutada en la web)",code:plan.code,meta:plan.meta});
  const applied=steps.filter(s=>s.dataEdit===true).length+(tagoTrace.restoredEdits||0);
  const lastModel=steps.findLast(step=>step.kind==="Análisis guiado"||step.kind==="Código R ejecutado");
  const lastPlot=steps.findLast(step=>step.kind==="Gráfico personalizado");
  const cleanComment = value => String(value).replace(/[\r\n\u2028\u2029]/g," ");
  const lines=[
    "# TagoLab™ | Guion reproducible en UTF-8",
    "# Exportado (UTC): "+new Date().toISOString(),
    "# Rscript tagolab-analisis.R [ruta/al/archivo-original]",
    "# El script contiene una copia de los datos importados; revisala antes de compartirlo.",
    "# El código manual puede requerir archivos, paquetes o semillas adicionales."
  ];
  const rq=JSON.stringify, codes=steps.map(s=>s.code).join("\n");
  const base=["base","stats","graphics","grDevices","utils","methods","grid","datasets","tools"];
  const namespaces=[...codes.matchAll(/\b([A-Za-z][A-Za-z0-9.]*)\s*::/g)].map(m=>m[1]);
  const candidates=[...new Set([...namespaces.filter(p=>!base.includes(p)),...(plan?.required??[]),...(source?.kind==="excel"?["readxl"]:[])])];
  const vec=candidates.length?"c("+candidates.map(rq).join(",")+")":"character()";
  const rv=await engine.evalRString("R.version.string");
  const refs=await engine.evalRString('paste(vapply('+vec+',function(p) if(requireNamespace(p,quietly=TRUE)) paste(p,as.character(utils::packageVersion(p))) else "", ""),collapse=" | ")');
  lines.push("# R.version.string en la web: "+rv,
    "# Fuente de datos: "+cleanComment(source?.kind==="backup"?"tabla aplicada recuperada de un respaldo local"+(source.restoredAt?" del "+source.restoredAt:""):source?.file||source?.kind||"sin tabla importada"),
    "# Último modelo ejecutado: "+(lastModel?.kind||"ninguno"),
    ...(lastModel?.meta||[]).map(value=>"#   "+cleanComment(value)),
    "# Último gráfico personalizado: "+(lastPlot?"incluido en el último paso de gráfico"+(lastPlot.at?" ("+lastPlot.at+")":""):"no generado"),"# Paquetes disponibles en la sesión: "+(refs||"ninguno adicional"),"# Operaciones de edición aplicadas: "+applied,
    'options(encoding="UTF-8")',"archivo_original <- if(length(commandArgs(TRUE))) commandArgs(TRUE)[1L] else "+rq(source?.file||""),
    "imagenes <- character()",'.tagolab_repro_dir <- "TagoLab-salidas"',"dir.create(.tagolab_repro_dir,showWarnings=FALSE,recursive=TRUE)",".tagolab_csv_coma <- "+(resultCsvFormat==="comma"?"TRUE":"FALSE"));
  const available=candidates.filter(p=>(plan?.required??[]).includes(p)||refs.split(" | ").some(v=>v.startsWith(p+" ")));
  if(available.length) lines.push(".tagolab_paquetes <- c("+available.map(rq).join(",")+")",
    ".tagolab_faltan <- .tagolab_paquetes[!vapply(.tagolab_paquetes,requireNamespace,logical(1),quietly=TRUE)]",
    'if(length(.tagolab_faltan)) utils::install.packages(.tagolab_faltan,repos="https://cloud.r-project.org")');
  if(hasTable) {
    const initial=await rDump(engine,source?".tagolab_importada":"datos");
    lines.push("# 1. Carga de la tabla original; se incorpora una copia de respaldo.",".tagolab_copia <- "+initial);
    if(source&&["csv","excel"].includes(source.kind)) {
      const notes=source.kind==="csv"?("CSV · separador "+(source.format.startsWith("semicolon")?"punto y coma":"coma")+"; decimal "+(["semicolon","comma-comma"].includes(source.format)?"coma":"punto")):"Excel · hoja "+rq(source.sheet);
      lines.push("# "+notes.replace(/[\r\n\u2028\u2029]/g," "),"datos <- if(nzchar(archivo_original) && file.exists(archivo_original)){",
        "  .tagolab_leida <- tryCatch("+source.expression+",error=function(e) NULL)",
        "  if(identical(.tagolab_leida,.tagolab_copia)) .tagolab_leida else {",
        '    warning("La lectura no coincide con la sesión; se usa la copia incorporada.")',
        "    .tagolab_copia","  }","} else .tagolab_copia");
    } else lines.push("datos <- .tagolab_copia");
  }
  const schemaR="list("+Object.entries(resultSchemas).map(([name,fields])=>name+"=c("+fields.map(rq).join(",")+")").join(",")+")";
  const numberR="list("+Object.entries(resultNumeric).map(([name,ids])=>name+"=c("+ids.map(i=>String(i+1)+"L").join(",")+")").join(",")+")";
  lines.push(".tagolab_esquemas <- "+schemaR,".tagolab_numericas <- "+numberR,`.tagolab_guardar <- function(salida,indice) {
  marcas <- grep("^@@tagolab[|]",salida,value=TRUE)
  parsear <- function(linea) {
    campos <- strsplit(paste0(linea,"|FIN"),"|",fixed=TRUE)[[1]]
    vapply(campos[-c(1L,length(campos))],utils::URLdecode,"",USE.NAMES=FALSE)
  }
  filas <- lapply(marcas,parsear)
  proteger <- function(x) {
    espacios <- paste0("[[:space:]",intToUtf8(c(160L,8203L,65279L)),"]")
    limpio <- trimws(x,which="left",whitespace=espacios)
    riesgo <- substr(limpio,1L,1L) %in% c("=","+","@","-") |
      substr(x,1L,1L) %in% intToUtf8(c(9L,13L,10L),multiple=TRUE)
    ifelse(!is.na(x) & riesgo,paste0("'",x),x)
  }
  for(tipo in names(.tagolab_esquemas)) {
    subset <- Filter(function(x) length(x)>0L && identical(x[1L],tipo),filas)
    if(!length(subset)) next
    columnas <- .tagolab_esquemas[[tipo]]
    matriz <- do.call(rbind,lapply(subset,function(x){ v<-x[-1L]; length(v)<-length(columnas); v }))
    tabla <- as.data.frame(matriz,stringsAsFactors=FALSE)
    names(tabla) <- columnas
    for(j in seq_along(tabla)) tabla[[j]] <- if(j %in% .tagolab_numericas[[tipo]]) suppressWarnings(as.numeric(tabla[[j]])) else proteger(tabla[[j]])
    utils::write.table(tabla,file.path(.tagolab_repro_dir,sprintf("paso-%02d-%s.csv",indice,tipo)),sep=if(.tagolab_csv_coma) "," else ";",dec=if(.tagolab_csv_coma) "." else ",",qmethod="double",row.names=FALSE,na="",fileEncoding="UTF-8")
  }
  writeLines(salida[!grepl("^@@tagolab[|]",salida)],file.path(.tagolab_repro_dir,sprintf("paso-%02d-salida.txt",indice)),useBytes=TRUE)
}`);
  if(plan?.note) lines.push("# "+cleanComment(plan.note));
  lines.push("# 2. Ediciones, análisis y gráficos en orden de ejecución.",
    'grDevices::pdf(file.path(.tagolab_repro_dir,"graficos-R.pdf"),width=9,height=6,onefile=TRUE)',
    ".tagolab_pdf <- grDevices::dev.cur()","tryCatch({");
  for(const [i,s] of steps.entries()) {
    const kind=s.kind.replace(/[\r\n\u2028\u2029]/g," ");
    let code=s.code;
    const guided=s.kind==="Análisis guiado"||s.kind==="Configuración guiada actual (no ejecutada en la web)";
    lines.push("# Paso "+(i+1)+": "+kind+(s.at?" · "+s.at:""));
    if(s.meta) lines.push(...s.meta.map(value=>"# "+cleanComment(value)));
    if(guided) {
      code=code.replaceAll('tempfile(fileext=".svg")','tempfile(pattern="grafico-",tmpdir=.tagolab_repro_dir,fileext=".svg")')
        .replaceAll("Las versiones PNG están en Gráficos de R.","Los gráficos base se guardan en graficos-R.pdf.")
        .replaceAll("Usá el PNG equivalente en Gráficos de R.","Usá el gráfico equivalente en graficos-R.pdf.")
        .replaceAll("se mantienen las versiones PNG","se mantienen los gráficos base del PDF");
      lines.push(".tagolab_salida <- capture.output({",code,"})",".tagolab_guardar(.tagolab_salida,"+(i+1)+"L)",
        'cat(grep("^@@tagolab[|]",.tagolab_salida,value=TRUE,invert=TRUE),sep="\\n")');
    } else lines.push(code);
  }
  lines.push("},finally={if(.tagolab_pdf %in% grDevices::dev.list()) grDevices::dev.off(.tagolab_pdf)})",
    'writeLines(capture.output(utils::sessionInfo()),file.path(.tagolab_repro_dir,"sesion-R.txt"))');
  if(draft.trim()&&!steps.some(s=>s.code===draft))
    lines.push("# Borrador actual del editor (no ejecutado).",...draft.split(/\r?\n/).map(l=>"# "+l));
  return lines.join("\n")+"\n";
}
