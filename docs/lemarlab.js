"use strict";

const get = id => document.getElementById("lab-" + id);
const baseUrl = "https://webr.r-wasm.org/v0.6.0/";
const choices = ["response", "treatment", "block", "stratum"];
const run = get("run");
let enginePromise;
let currentTable = false;
let taskBusy = false;
let tableColumns = [], tableClasses = [], tableNumeric = [];
let tableRows = 0, sheetPage = 0, tableRevision = 0;
function guidedTagoSignature() {
  const method=get("method").value, special=["split","repeated"].includes(method);
  const unit=get("unit-mode").value;
  const relevant=[...choices,"method","alpha","transform","svg-plots",
    ...(method==="factorial"||special?["factor"]:[]),
    ...(special?["plot-id","unit-aggregate"]:["unit-mode",...(["row","column"].includes(unit)?["unit-column","unit-aggregate"]:[])]),
    ...(method==="repeated"?["fixed-effects"]:[])];
  return JSON.stringify([tableRevision,relevant.map(id=>get(id).type==="checkbox"?get(id).checked:get(id).value),
    [...get("batch").querySelectorAll("input:checked")].map(input=>input.value)]);
}
const sheetSize = 20, sheetEdits = new Map();
let imagePaths = [];
let previews = [];
let lastOutput = "";
// The visible result/export belongs to the last execution, not an unexecuted draft.
let tagoResultSnapshot = null;
const tagoResultFreshness = document.createElement("p");
tagoResultFreshness.id = "lab-result-freshness";
tagoResultFreshness.className = "lab-warning";
tagoResultFreshness.setAttribute("role","status");
tagoResultFreshness.hidden = true;
get("results-empty").before(tagoResultFreshness);

function tagoResultStaleness() {
  const snapshot=tagoResultSnapshot;
  if(!snapshot)return "";
  if(snapshot.abbott && snapshot.abbott!==signatureAbbott())return "Cambió la configuración de Abbott. Volvé a calcular en R.";
  if(sheetEdits.size)return "Hay cambios de tabla sin aplicar. Aplicalos y volvé a ejecutar, o descartalos para recuperar los resultados.";
  if(snapshot.revision!==tableRevision)return "Cambió la tabla. Volvé a ejecutar para ver y descargar los resultados.";
  if(snapshot.signature!==null&&snapshot.signature!==guidedTagoSignature())return "Cambió la configuración del análisis. Volvé a ejecutar en R o restaurá la configuración que usaste.";
  if(snapshot.editor!==null&&snapshot.editor!==get("code").value)return "Cambió el código R. Ejecutalo de nuevo o restaurá el código que usaste.";
  return "";
}
function syncTagoResultFreshness() {
  const note=tagoResultStaleness(),stale=!!note;
  if(tagoResultFreshness.textContent!==note)tagoResultFreshness.textContent=note;
  tagoResultFreshness.hidden=!stale;
  for(const id of ["tables","graphics","more-plots","console"]){
    get(id).inert=stale;
    get(id).style.display=stale?"none":"";
  }
  get("download").disabled=taskBusy||stale||!lastOutput;
  get("download-csv").disabled=taskBusy||stale||!lastResultRecords.length;
  get("result-csv-menu").inert=stale;
  if(stale){
    get("result-csv-menu").hidden=true;
    get("download-csv").setAttribute("aria-expanded","false");
  }
}
function discardTagoResults() {
  tagoResultSnapshot=null;
  lastOutput="";
  setResultDownloads([]);
  get("results-empty").hidden=false;
  for(const id of ["tables","graphics","more-plots"])get(id).hidden=true;
  for(const id of ["summary","plot-feature","plots"])get(id).replaceChildren();
  get("plot-count").textContent="";
  get("console").open=false;
  get("output").textContent="Los resultados aparecen aquí.";
  syncTagoResultFreshness();
}

function startR() {
  enginePromise ??= (async () => {
    get("engine-status").textContent="Descargando el motor WebR…";
    const {WebR, ChannelType} = await import(baseUrl + "webr.mjs");
    const engine = new WebR({baseUrl, channelType: ChannelType.PostMessage});
    let initializationTimeout;
    get("engine-status").textContent="Inicializando R en el navegador…";
    try {
      await Promise.race([
        engine.init(),
        new Promise((_, reject) => {
          initializationTimeout = setTimeout(() => reject(new Error("Se agotó la espera del motor de R. Revisá la conexión y volvé a intentar.")),60000);
        })
      ]);
      await engine.evalRVoid("imagenes <- character()");
      get("engine-status").textContent="WebR listo para analizar.";
      return engine;
    } catch (error) {
      engine.close();
      throw error;
    } finally {
      clearTimeout(initializationTimeout);
    }
  })().catch(error => {
    enginePromise = undefined;
    get("engine-status").textContent="No se cargó WebR. Revisá la conexión y volvé a intentar; el respaldo local no se borra.";
    throw new Error("No se pudo iniciar R. Si abriste el archivo directamente, probá desde el sitio o un servidor local. " + error.message);
  });
  return enginePromise;
}

async function task(message, action) {
  taskBusy = true;
  cancelSheetDeletion();
  scheduleUnitPreview();
  if (typeof cancelTagoPlotTimer === "function") cancelTagoPlotTimer();
  const controls = [...document.querySelectorAll(".lab-layout :is(input,select,button,textarea)")];
  const disabled = controls.map(control => control.disabled);
  controls.forEach(control => { control.disabled = true; });
  get("progress").hidden = false;
  get("status").textContent = enginePromise ? message : "Iniciando R en el navegador… La primera carga puede tardar unos segundos.";
  try {
    const engine = await startR();
    get("status").textContent = message;
    await action(engine);
    get("status").textContent = "Sesión de R activa.";
  } catch (error) {
    get("status").textContent = error.message;
  } finally {
    get("progress").hidden = true;
    controls.forEach((control, index) => { control.disabled = disabled[index]; });
    run.disabled = !currentTable || !get("response").options.length || sheetEdits.size > 0;
    syncSheetButtons();
    taskBusy = false;
    syncTagoResultFreshness();
    if(typeof refreshTagoBackupButtons==="function") refreshTagoBackupButtons();
    syncSheetButtons();
    if (typeof syncTagoPlotControls === "function") syncTagoPlotControls();
    scheduleUnitPreview();
  }
}

const rString = value => JSON.stringify(String(value));
const example = [
  "Suelo,Bloque,Tratamiento,Altura",
  ...["Pobre", "Rico"].flatMap((soil, s) =>
    [1,2,3].flatMap(block => ["Testigo","Hormonal","Aminoácidos","Trichoderma"].map((treatment, t) =>
      [soil,block,treatment,50 + s*8 + block + 4*t + ((t*block + s) % 5)].join(","))))
].join("\n");

async function loadTable(engine, bytes, format, filename) {
  await engine.FS.writeFile("/tmp/tagolab.csv", bytes);
  const csv = format.startsWith("semicolon") ? "read.csv2" : "read.csv";
  const decimal = ["semicolon","comma-comma"].includes(format) ? "," : ".";
  const expression = `${csv}("/tmp/tagolab.csv", dec=${rString(decimal)}, check.names = FALSE,
      fileEncoding = "UTF-8-BOM", na.strings = c("", "NA", "ND"))`;
  await importTable(engine,expression);
  await startTagoTrace(engine,{kind:filename?"csv":"example",file:filename,format,expression:expression.replace('"/tmp/tagolab.csv"',"archivo_original")});
}

async function importTable(engine, expression, structure) {
  const info = await engine.evalR(`
    candidato <- ${expression}
    if (!nrow(candidato) || ncol(candidato) < 2L) stop("Se necesita una tabla con datos y al menos dos columnas.")
    if (anyDuplicated(names(candidato)) || any(!nzchar(names(candidato)))) stop("Cada columna necesita un encabezado único.")
    datos <- candidato
    c(as.character(nrow(datos)), names(datos), ifelse(vapply(datos, is.numeric, logical(1)), "numeric", "other"),
      vapply(datos, function(x) class(x)[1], ""))
  `);
  let metadata;
  try { metadata = await info.toArray(); }
  finally { await engine.destroy(info); }
  const count = (metadata.length - 1) / 3;
  const columns = metadata.slice(1, 1 + count);
  tableColumns = columns;
  tableClasses = metadata.slice(1 + 2 * count);
  tableNumeric = metadata.slice(1 + count, 1 + 2 * count).map(type => type === "numeric");
  tableRows = Number(metadata[0]);
  refreshAbbottColumns(!!structure);
  sheetPage = structure ? Math.max(0, Math.min(structure.page, Math.ceil(tableRows / sheetSize) - 1)) : 0;
  sheetEdits.clear();
  for (const id of [...choices, "factor", "plot-id", "unit-column"]) {
    const select = get(id);
    select.replaceChildren();
    if (["factor", "plot-id", "unit-column", "response"].includes(id)) select.add(new Option("Elegí una columna", ""));
    if (id === "block" || id === "stratum") select.add(new Option(id === "block" ? "Sin bloque" : "Sin separar", ""));
    columns.forEach((column,index) => {
      const hint = id === "response" && !tableNumeric[index] ? " (no numérica)" : "";
      select.add(new Option(column + hint, String(index+1)));
    });
    const suggested = {treatment:"tratamiento",block:"bloque"}[id];
    const match = columns.findIndex(column => column.trim().toLowerCase() === suggested);
    if (match >= 0) select.value = String(match+1);
  }
  get("unit-mode").value = "";
  get("unit-aggregate").checked = false;
  get("method").onchange();
  const reserved = new Set(choices.slice(1).map(id => get(id).value));
  const response = Array.from(get("response").options).find(option => tableNumeric[Number(option.value)-1] && !reserved.has(option.value));
  if (response) get("response").value = response.value;
  get("batch").replaceChildren(...Array.from(get("response").options).filter(option => tableNumeric[Number(option.value)-1]).map(option => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = option.value;
    label.append(input,option.text);
    return label;
  }));
  get("batch-count").textContent = "";
  get("batch").closest("details").open = false;
  preflightStatus.hidden = true;
  if (structure) restoreSheetAnalysis(structure.state);
  currentTable = true;
  ++tableRevision;
  if(!structure){
    discardTagoResults();
    if(typeof invalidateTagoPlot === "function")invalidateTagoPlot();
  }
  get("data-status").textContent = metadata[0] + " filas · " + count + " columnas";
  get("sheet-preview").hidden = false;
  get("sheet-status").textContent = "";
  await renderSheet(engine);
}

function syncSheetButtons() {
  get("sheet-prev").disabled = sheetPage === 0;
  get("sheet-next").disabled = (sheetPage + 1) * sheetSize >= tableRows;
  get("sheet-apply").disabled = get("sheet-reset").disabled = !sheetEdits.size;
  const count = sheetEdits.size;
  get("sheet-export").disabled = !currentTable || !!count;
  get("run-code").disabled = taskBusy || !!count;
  get("abbott-run").disabled = taskBusy || !currentTable || !!count;
  scheduleAbbott();
  get("sheet-preview").classList.toggle("lab-sheet-has-pending", !!count);
  const message = count ? (count === 1 ? "Tenés 1 cambio sin aplicar. " : "Tenés " + count + " cambios sin aplicar. ") + "Aplicalos o descartalos antes de ejecutar." : "";
  if (get("sheet-pending").textContent !== message) get("sheet-pending").textContent = message;
  get("sheet-pending").hidden = !message;
  syncStructureButtons();
  syncTagoResultFreshness();
}

async function renderSheet(engine) {
  const first = sheetPage * sheetSize + 1;
  const last = Math.min(first + sheetSize - 1, tableRows);
  const cols = tableColumns.length;
  const vector = await engine.evalR(`unlist(lapply(seq.int(${first},${last}), function(i)
    vapply(datos, function(x) if (is.na(x[i])) "" else as.character(x[i]), "")), use.names=FALSE)`);
  let cells;
  try { cells = await vector.toArray(); } finally { await engine.destroy(vector); }
  const table = get("sheet-table");
  table.replaceChildren();
  const header = table.createTHead().insertRow();
  for (const name of ["Registro", ...tableColumns]) {
    const th = document.createElement("th"); th.scope = "col"; th.textContent = name; header.append(th);
  }
  const body = table.createTBody();
  for (let row = first; row <= last; row++) {
    const tr = body.insertRow();
    const th = document.createElement("th"); th.scope = "row"; th.textContent = row; tr.append(th);
    for (let j = 0; j < cols; j++) {
      const col = j + 1, key = row + ":" + col, cls = tableClasses[j];
      const value = cells[(row - first) * cols + j], cell = tr.insertCell();
      if (!["numeric","integer","character","logical"].includes(cls)) {
        cell.textContent = value;
        cell.title = "Solo lectura (" + cls + ")";
        continue;
      }
      const input = document.createElement("input");
      input.type = "text";
      input.value = sheetEdits.get(key)?.value ?? value;
      input.classList.toggle("lab-cell-edited",sheetEdits.has(key));
      input.spellcheck = false;
      if (["numeric","integer"].includes(cls)) input.inputMode = "decimal";
      input.setAttribute("aria-label", tableColumns[j] + ", registro " + row);
      input.oninput = () => {
        if (input.value === value) sheetEdits.delete(key);
        else sheetEdits.set(key, {row, col, value:input.value});
        input.classList.toggle("lab-cell-edited",sheetEdits.has(key));
        get("sheet-status").textContent = "";
        run.disabled = !!sheetEdits.size || !get("response").options.length;
        syncSheetButtons();
        scheduleUnitPreview();
      };
      cell.append(input);
    }
  }
  get("sheet-page").textContent = first + "–" + last + " de " + tableRows;
  populateStructureSelectors(first,last);
}
function navigateSheet(step) {
  task("Mostrando registros…", async engine => {
    const next = sheetPage + step;
    if (next < 0 || next * sheetSize >= tableRows) return;
    const previous = sheetPage;
    sheetPage = next;
    try { await renderSheet(engine); } catch (e) { sheetPage = previous; throw e; }
  });
}
get("sheet-prev").onclick = () => navigateSheet(-1);
get("sheet-next").onclick = () => navigateSheet(1);
get("sheet-reset").onclick = () => task("Descartando cambios pendientes…", async engine => {
  sheetEdits.clear();
  await renderSheet(engine);
  get("sheet-status").textContent = "No quedan cambios pendientes.";
});
get("sheet-apply").onclick = () => task("Validando cambios de la tabla…", async engine => {
  const values = Array.from(sheetEdits.values(), ({row,col,value}) => {
    const cls = tableClasses[col-1], clean = value.trim();
    let literal = "NA";
    if (clean) {
      if (["numeric","integer"].includes(cls)) {
        const normalized = clean.replace(",", ".");
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) || !Number.isFinite(Number(normalized)))
          throw new Error("Registro " + row + ", " + tableColumns[col-1] + ": ingresá un número válido.");
        literal = String(Number(normalized));
      } else if (cls === "logical") {
        if (!/^(?:true|false|verdadero|falso)$/i.test(clean)) throw new Error("Registro " + row + ", " + tableColumns[col-1] + ": ingresá Verdadero o Falso.");
        literal = /^(true|verdadero)$/i.test(clean) ? "TRUE" : "FALSE";
      } else literal = rString(value);
    }
    return `copia[[${col}]][${row}] <- ${literal}`;
  });
  const editCode = 'datos <- local({ copia <- datos;\n' + values.join('\n') + '\ncopia })';
  await engine.evalRVoid(editCode);
  ++tableRevision;
  traceTago("Edición de celdas aplicada",editCode,{dataEdit:true});
  await persistTagoTable(engine);
  sheetEdits.clear();
  await renderSheet(engine);
  get("sheet-status").textContent = "Cambios aplicados a la tabla de esta sesión.";
  get("data-status").textContent = tableRows + " filas · " + tableColumns.length + " columnas · editada en sesión";
});


const sheetSelectionFields = [...choices,"factor","plot-id","unit-column"];
function rememberSheetAnalysis() {
  return {
    fields: Object.fromEntries(sheetSelectionFields.map(id => [id,tableColumns[Number(get(id).value)-1]])),
    mode: get("unit-mode").value,
    aggregate: get("unit-aggregate").checked,
    batch: Array.from(get("batch").querySelectorAll(":checked"), input => tableColumns[Number(input.value)-1]),
    batchOpen: get("batch").closest("details").open
  };
}
function restoreSheetAnalysis(state) {
  get("unit-mode").value = state.mode;
  get("unit-aggregate").checked = state.aggregate;
  const assign = () => sheetSelectionFields.forEach(id => {
    const col = tableColumns.indexOf(state.fields[id]);
    get(id).value = col >= 0 ? String(col+1) : "";
  });
  assign();
  get("method").onchange();
  assign(); // No sustituir en silencio una columna que se acaba de borrar.
  for (const input of get("batch").querySelectorAll("input")) input.checked = state.batch.includes(tableColumns[Number(input.value)-1]);
  get("batch").closest("details").open = state.batchOpen;
  get("batch").onchange();
}

function populateStructureSelectors(first,last) {
  const rows = get("sheet-row"), cols = get("sheet-col");
  const previous = rows.value, previousCol = cols.value;
  rows.replaceChildren(...Array.from({length: last-first+1}, (_,i) => new Option("Fila " + (first+i), String(first+i))),new Option("Al final","end"));
  cols.replaceChildren(...tableColumns.map(name => new Option(name,name)),new Option("Al final",""));
  if ([...rows.options].some(option => option.value === previous)) rows.value = previous;
  cols.value = tableColumns.includes(previousCol) ? previousCol : "";
}
function syncStructureButtons() {
  const unavailable = !currentTable || !!sheetEdits.size || taskBusy;
  for (const id of ["sheet-row","sheet-col","sheet-col-name","sheet-col-type","sheet-row-add","sheet-col-add"]) get(id).disabled = unavailable;
  get("sheet-row-del").disabled = unavailable || tableRows <= 1 || !/^[0-9]+$/.test(get("sheet-row").value);
  get("sheet-col-del").disabled = unavailable || tableColumns.length <= 2 || !tableColumns.includes(get("sheet-col").value);
}

function editSheetStructure(expression, message, page = sheetPage, after) {
  if (sheetEdits.size || taskBusy || !currentTable) return;
  const state = rememberSheetAnalysis();
  task("Actualizando la tabla…", async engine => {
    try { await importTable(engine,expression,{state,page}); }
    catch (error) { get("sheet-status").textContent = error.message; throw error; }
    traceTago(message,"datos <- "+expression,{dataEdit:true});
    await persistTagoTable(engine);
    after?.();
    get("data-status").textContent += " · editada en sesión";
    get("sheet-status").textContent = message;
  });
}
let pendingSheetDeletion;
function cancelSheetDeletion() {
  pendingSheetDeletion = undefined;
  get("sheet-delete-confirm").hidden = true;
}
function confirmSheetDeletion(question, action) {
  pendingSheetDeletion = action;
  get("sheet-delete-prompt").textContent = question + " El archivo original no cambia.";
  get("sheet-delete-confirm").hidden = false;
  get("sheet-delete-yes").focus();
}
get("sheet-delete-no").onclick = cancelSheetDeletion;
get("sheet-delete-yes").onclick = () => {
  const action = pendingSheetDeletion;
  cancelSheetDeletion();
  action?.();
};
get("sheet-row").onchange = get("sheet-col").onchange = () => {
  cancelSheetDeletion();
  syncStructureButtons();
};
get("sheet-row-add").onclick = () => {
  const row = get("sheet-row").value === "end" ? tableRows+1 : Number(get("sheet-row").value);
  if (!Number.isSafeInteger(row) || row < 1 || row > tableRows+1) return;
  const expr = 'local({ i <- seq_len(nrow(datos)); d <- datos[c(i[i < ' + row + '], NA_integer_, i[i >= ' + row + ']),,drop=FALSE]; rownames(d)<-NULL; d })';
  editSheetStructure(expr,"Se insertó una fila vacía en la posición " + row + ".",Math.floor((row-1)/sheetSize), () => { get("sheet-row").value = String(row); });
};
get("sheet-row-del").onclick = () => {
  const row = Number(get("sheet-row").value);
  if (!Number.isSafeInteger(row) || row < 1 || row > tableRows || tableRows <= 1) return;
  confirmSheetDeletion("¿Borrar la fila " + row + " de esta sesión?", () =>
    editSheetStructure('datos[-' + row + ',,drop=FALSE]',"Se borró la fila " + row + "."));
};
get("sheet-col-add").onclick = () => {
  const field = get("sheet-col-name");
  const name = field.value.trim();
  if (!name) { get("sheet-status").textContent = "Escribí el nombre de la nueva columna."; field.focus(); return; }
  if (tableColumns.includes(name)) { get("sheet-status").textContent = "Ya existe una columna con ese nombre."; field.focus(); return; }
  const selected = tableColumns.indexOf(get("sheet-col").value);
  const index = selected < 0 ? tableColumns.length : selected;
  const n = tableColumns.length;
  const seq = Array.from({length:n},(_,i)=>i+1);
  seq.splice(index,0,n+1);
  const blank = get("sheet-col-type").value === "numeric" ? "NA_real_" : "NA_character_";
  const expr = 'local({ d<-datos; d[[ncol(d)+1L]] <- rep(' + blank + ',nrow(d)); names(d)[ncol(d)] <- ' + rString(name) + '; d[,c(' + seq.join(",") + '),drop=FALSE] })';
  editSheetStructure(expr,"Se insertó la columna «" + name + "».",sheetPage, () => { field.value = ""; get("sheet-col").value = name; });
};
get("sheet-col-del").onclick = () => {
  const name = get("sheet-col").value;
  const col = tableColumns.indexOf(name)+1;
  if (!col || tableColumns.length <= 2) return;
  confirmSheetDeletion("¿Borrar la columna «" + name + "» de esta sesión?", () =>
    editSheetStructure('datos[,-' + col + ',drop=FALSE]',"Se borró la columna «" + name + "»."));
};

get("sheet-export").onclick = () => task("Preparando la copia de la tabla…", async engine => {
  const dest = "/tmp/tagolab-export.csv";
  await engine.evalRVoid(`local({
    copia <- datos
    proteger <- function(x) ifelse(!is.na(x) & grepl("^[[:space:]]*[=+@-]|^[\\\\t\\\\r\\\\n]", x), paste0("'", x), x)
    names(copia) <- proteger(names(copia))
    copia[] <- lapply(copia, function(x) if (is.character(x)) proteger(x) else x)
    write.csv2(copia, "${dest}", row.names=FALSE, na="", fileEncoding="UTF-8")
  })`);
  try {
    const bytes = await engine.FS.readFile(dest);
    const url = URL.createObjectURL(new Blob(["\uFEFF", bytes], {type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a"); a.href = url; a.download = "TagoLab-tabla.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } finally { await engine.FS.unlink(dest); }
});

let workbook;
const isExcel = file => file && /\.xlsx?$/i.test(file.name);


function scanCsvRecords(text,delimiter,truncated) {
  const rows=[];
  let fields=[], value="", quoted=false, fieldStart=true, touched=false;
  const finish=()=>{if(touched)rows.push([...fields,value.trim()]);fields=[];value="";fieldStart=true;touched=false;};
  for(let i=0;i<text.length&&rows.length<32;i++){
    const ch=text[i];
    if(quoted) {
      if(ch==='"'){if(text[i+1]==='"'){value+='"';i++;}else quoted=false;}
      else value+=ch;
    } else if(ch==='"'&&fieldStart){quoted=true;fieldStart=false;touched=true;}
    else if(ch===delimiter){fields.push(value.trim());value="";fieldStart=true;touched=true;}
    else if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;finish();}
    else {value+=ch;if(ch!==' '&&ch!=='\t'){fieldStart=false;touched=true;}}
  }
  if(rows.length<32&&!quoted&&!truncated&&touched)finish();
  return rows;
}
function detectCsvFormat(sample,truncated=false) {
  const source=sample.replace(/^\uFEFF/,"");
  if(!source||source.includes("\0"))return "";
  const candidates=[["comma",","],["semicolon",";"]].flatMap(([format,delimiter])=>{
    const [head,...data]=scanCsvRecords(source,delimiter,truncated);
    if(!head||head.length<2||!data.length)return [];
    const rows=data.filter(row=>row.length===head.length), consistency=rows.length/data.length;
    return consistency>=.75?[{format,head,rows,consistency}]:[];
  }).sort((a,b)=>b.consistency-a.consistency);
  if(!candidates.length || (candidates.length>1 && (candidates[0].rows.length<2 || candidates[0].consistency-candidates[1].consistency<.20)))return "";
  const {format,head,rows}=candidates[0];
  let comma=0,dot=0;
  const number=/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[+-]?\d+)?$/i;
  const decimal=/^[+-]?\d*([.,])\d+(?:e[+-]?\d+)?$/i;
  for(let i=0;i<head.length;i++) {
    const cells=rows.map(row=>row[i]).filter(v=>v&&!/^(NA|ND)$/i.test(v));
    if(!cells.length||cells.filter(v=>number.test(v)).length/cells.length<.75)continue;
    for(const v of cells){const m=decimal.exec(v);if(m?.[1]===",")comma++;else if(m?.[1]===".")dot++;}
  }
  if(comma>0&&!dot)return format==="comma"?"comma-comma":"semicolon";
  if(dot>0&&!comma)return format==="semicolon"?"semicolon-dot":"comma";
  return format;
}
const csvFormatHint=document.createElement("small");
csvFormatHint.id="lab-csv-format-hint";
csvFormatHint.setAttribute("aria-live","polite");
get("format").setAttribute("aria-describedby",csvFormatHint.id);
get("format-field").append(csvFormatHint);
let currentCsvChoice;
get("format").addEventListener("change",()=>{
  if(!currentCsvChoice || currentCsvChoice.file!==get("file").files[0])return;
  currentCsvChoice.manual=true;
  csvFormatHint.textContent="Formato elegido manualmente.";
});
function startCsvDetection(file){
  const state=currentCsvChoice={file,manual:false,promise:null};
  csvFormatHint.textContent="Buscando el separador…";
  state.promise=(async()=>{
    let guess="";
    try{
      const limit=96*1024;
      const bytes=await file.slice(0,limit).arrayBuffer();
      guess=detectCsvFormat(new TextDecoder().decode(bytes),file.size>limit);
    }catch{
      // La lectura de una muestra no puede impedir la selección manual.
    }
    if(currentCsvChoice!==state||get("file").files[0]!==file||state.manual)return;
    if(guess){
      get("format").value=guess;
      csvFormatHint.textContent="Formato sugerido: "+get("format").selectedOptions[0].textContent+". Podés cambiarlo.";
    }else{
      csvFormatHint.textContent="Separador no confirmado. Revisá o cambiá el formato antes de cargar.";
    }
  })();
}

async function prepareWorkbook(engine, file) {
  if (workbook?.file === file) return workbook.path;
  if (!await engine.evalRBoolean('requireNamespace("readxl", quietly = TRUE)')) {
    await engine.installPackages(["readxl"]);
  }
  const path = /\.xlsx$/i.test(file.name) ? "/tmp/tabla.xlsx" : "/tmp/tabla.xls";
  await engine.FS.writeFile(path, new Uint8Array(await file.arrayBuffer()));
  const sheets = await engine.evalR(`readxl::excel_sheets(${rString(path)})`);
  try {
    const names = await sheets.toArray();
    if (!names.length) throw new Error("El libro no contiene hojas.");
    get("sheet").replaceChildren(...names.map(name => new Option(name, name)));
  } finally {
    await engine.destroy(sheets);
  }
  workbook = {file, path};
  get("sheet-field").hidden = false;
  return path;
}

get("file").onchange = () => {
  const file = get("file").files[0];
  workbook = undefined;
  get("sheet").replaceChildren();
  get("sheet-field").hidden = true;
  currentCsvChoice = undefined;
  csvFormatHint.textContent = "";
  get("format-field").hidden = !!isExcel(file);
  if (isExcel(file)) task("Leyendo hojas de Excel…", engine => prepareWorkbook(engine, file));
  else if (file) startCsvDetection(file);
};

get("load").onclick = () => {
  const file = get("file").files[0];
  if (!file) { get("status").textContent = "Elegí un archivo CSV o Excel."; return; }
  if (sheetEdits.size) { get("data-status").textContent = "Aplicá o descartá los cambios antes de reemplazar la tabla."; return; }
  const detection = currentCsvChoice;
  task("Cargando tabla en R…", async engine => {
    if (isExcel(file)) {
      const path = await prepareWorkbook(engine, file);
      const sheet = get("sheet").value;
      const expression = `as.data.frame(readxl::read_excel(${rString(path)}, sheet = ${rString(sheet)}, na = c("", "NA", "ND"), .name_repair = "minimal"))`;
      await importTable(engine,expression);
      await startTagoTrace(engine,{kind:"excel",file:file.name,sheet,expression:expression.replace(rString(path),"archivo_original")});
      get("data-status").textContent += " · " + sheet;
    } else {
      if (detection?.file === file) await detection.promise;
      if (get("file").files[0] !== file) return;
      await loadTable(engine, new Uint8Array(await file.arrayBuffer()), get("format").value, file.name);
    }
    await persistTagoTable(engine);
  });
};
get("example").onclick = () => {
  if (sheetEdits.size) { get("data-status").textContent = "Aplicá o descartá los cambios antes de reemplazar la tabla."; return; }
  return task("Preparando datos de ejemplo…", async engine => {
  await loadTable(engine, new TextEncoder().encode(example), "comma");
  get("data-status").textContent += " · Datos simulados para practicar";
  get("unit-mode").value = "independent";
    get("unit-mode").onchange();
  });
};

get("images").onchange = () => {
  const files = [...get("images").files];
  if (!files.length) return;
  task("Cargando imágenes…", async engine => {
    for (const file of files) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = "/tmp/tagolab-" + (imagePaths.length + 1) + "-" + safeName;
      await engine.FS.writeFile(path, new Uint8Array(await file.arrayBuffer()));
      await engine.evalRVoid("imagenes <- c(imagenes, " + rString(path) + ")");
      imagePaths.push(path);
      const url = URL.createObjectURL(file);
      previews.push(url);
      const figure = document.createElement("figure");
      const image = new Image();
      image.src = url;
      image.alt = file.name;
      const caption = document.createElement("figcaption");
      caption.textContent = file.name;
      figure.append(image, caption);
      get("gallery").append(figure);
    }
    get("image-status").textContent = imagePaths.length + " imágenes. Rutas disponibles en el vector imagenes.";
    get("image-count").textContent = "· " + imagePaths.length + (imagePaths.length === 1 ? " imagen" : " imágenes");
    get("images-extra").open = true;
    get("images").value = "";
  });
};

const matchColumn = (...aliases) => tableColumns.findIndex(column =>
  aliases.includes(column.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/_/g," "))) + 1;

function syncUnit() {
  const special = ["split", "repeated"].includes(get("method").value);
  const mode = get("unit-mode").value;
  const chooseId = !special && ["column","row"].includes(mode);
  get("unit-mode-field").hidden = special;
  get("unit-mode").required = !special;
  get("unit-column-field").hidden = !chooseId;
  get("unit-column").required = chooseId;
  get("unit-options").hidden = !(chooseId || special);
  get("unit-column-label").textContent = mode === "row" ? "Columna de posición" : "Columna con ID de unidad experimental";
  get("unit-description").textContent = special
    ? "Si hay submuestras, el promedio se calcula por unidad y momento, o por parcela principal y nivel del factor B."
    : mode === "row"
    ? "Ejemplo: con Bloque 3, F1 a F10 se agrupan en 3F. Si no elegís Bloque, usá códigos completos como 3F1. Para una columna que ya dice Fila, elegí «Identificar por columna»."
    : "Elegí la columna que identifica qué unidad recibió el tratamiento. Si hay bloques, los IDs se distinguen dentro de cada bloque.";
}
get("unit-mode").onchange = () => {
  const mode = get("unit-mode").value;
  const suggested = mode === "row" ? matchColumn("posicion", "posicion maceta", "codigo maceta")
    : matchColumn("unidad experimental", "id unidad", "unidad", "fila");
  get("unit-column").value = suggested ? String(suggested) : "";
  get("unit-aggregate").checked = mode === "row";
  syncUnit();
};

get("method").onchange = () => {
  const split = get("method").value === "split";
  const repeated = get("method").value === "repeated";
  const factorial = split || repeated || get("method").value === "factorial";
  get("factor-field").hidden = !factorial;
  get("factor").required = factorial;
  if (!split && !repeated && factorial && !get("factor").value) {
    const soil = matchColumn("suelo", "sustrato");
    if (soil && soil !== Number(get("stratum").value)) get("factor").value = String(soil);
  }
  get("plot-id-field").hidden = !(split || repeated);
  get("plot-id").required = split || repeated;
  get("fixed-effects-field").hidden = !repeated;
  get("factor-label").textContent = repeated ? "Momento de medición" : split ? "Segundo factor (B) · subparcelas" : "Segundo factor (B)";
  get("plot-id-label").textContent = repeated ? "Unidad experimental (columna de ID)" : "Identificador de parcela principal";
  get("unit-help").textContent = repeated ? "Una fila por unidad y momento. El momento se modela como categoría." :
    "El tratamiento es el factor de parcela principal. El factor B se aplica en las subparcelas.";
  get("assumption-note").hidden = split || repeated || get("method").value === "kruskal";
  syncUnit();
};

get("batch").onchange = () => {
  const total = get("batch").querySelectorAll(":checked").length;
  get("batch-count").textContent = total ? "(" + total + ")" : "";
};

const responseValidationR = "validar_blancos <- function(x) !is.na(x) & !nzchar(trimws(x,whitespace=\"[[:space:]\\u00a0\\u200b\\ufeff]\"))\nvalidar_respuesta <- function(x, nombre) {\n  if (is.numeric(x) && !is.complex(x) && is.null(dim(x)) && !inherits(x,c(\"Date\",\"POSIXt\",\"difftime\"))) return(x)\n  filas <- which(!is.na(x)); z <- as.character(x)\n  numero <- grepl(\"^[+-]?([0-9]+([.,][0-9]*)?|[.,][0-9]+)([eE][+-]?[0-9]+)?$\",z)\n  prioritarias <- filas[!numero[filas]]\n  muestra <- if(length(prioritarias)) prioritarias else filas\n  detalle <- if(length(muestra)) paste0(\" Filas a revisar: \",paste(head(muestra,8L),collapse=\", \"),if(length(muestra)>8L) \", …\" else \"\",\".\") else \" No hay valores numéricos ingresados.\"\n  stop(paste0(\"La respuesta «\",nombre,\"» debe ser numérica.\",detalle,\" Revisá textos, espacios invisibles y el separador decimal (un número guardado como texto no se convierte automáticamente).\"),call.=FALSE)\n}\n";
const replicateValidationR = "revisar_replicas <- function(grupo, factorial=FALSE) {\n  revisar <- function(secciones, etiqueta) {\n    if (!length(secciones)) return(character())\n    n <- vapply(secciones,function(g) length(unique(g$clave_unidad)),integer(1))\n    constante <- vapply(secciones,function(g) nrow(g)>=2L && length(unique(g$y))==1L,logical(1))\n    c(paste0(\"Réplicas independientes por \",etiqueta,\": \",paste(sprintf(\"%s = %d\",names(n),n),collapse=\"; \"),\".\"),\n      if(any(n<2L)) paste0(\"Atención: menos de dos réplicas independientes en \",paste(names(n)[n<2L],collapse=\", \"),\". Revisá la unidad y el diseño.\"),\n      if(any(constante & n>=2L)) paste0(\"Atención: varianza observada cero en \",paste(names(n)[constante & n>=2L],collapse=\", \"),\". Revisá los datos y los supuestos antes de interpretar.\"))\n  }\n  if (!nrow(grupo)) return(character())\n  a <- revisar(split(grupo,grupo$tratamiento,drop=TRUE),\"tratamiento\")\n  b <- if(factorial) revisar(split(grupo,interaction(grupo$tratamiento,grupo$factorB,drop=TRUE,sep=\" × \"),drop=TRUE),\"combinación A × B\")\n  c(a,b)\n}\n";

const preflightStatus = document.createElement("p");
preflightStatus.id = "lab-preflight";
preflightStatus.hidden = true;
preflightStatus.setAttribute("role", "status");
preflightStatus.style.whiteSpace = "pre-line";
run.before(preflightStatus);
get("form").addEventListener("change", () => { preflightStatus.hidden = true; });
async function reviewModelInputs(engine,responses) {
  preflightStatus.hidden = true;
  const messages = [];
  for (const response of responses) {
    if (!Number.isSafeInteger(response) || response < 1 || response > tableColumns.length) throw new Error("Elegí una columna como variable respuesta.");
    if (!tableNumeric[response-1]) await engine.evalRVoid("local({"+responseValidationR+"; validar_respuesta(datos[["+response+"]],names(datos)["+response+"]); invisible(NULL) })");
    const obj = await engine.evalR(analysisScript(response,responses.length>1,"preflight"));
    let notes;
    try { notes = await obj.toArray(); } finally { await engine.destroy(obj); }
    messages.push(tableColumns[response-1]+": "+notes.join("\n"));
  }
  preflightStatus.textContent = messages.join("\n\n");
  preflightStatus.hidden = false;
}

function analysisScript(response, batch, preview = false) {
  const countOnly = preview === true;
  const preflight = preview === "preflight";
  const indexes = choices.map(id => Number(get(id).value));
  indexes[0] = response;
  const [, treatment, block, stratum] = indexes;
  const method = get("method").value;
  const split = method === "split";
  const repeated = method === "repeated";
  const factorial = split || repeated || method === "factorial";
  const factor = factorial ? Number(get("factor").value) : 0;
  const plotId = split || repeated ? Number(get("plot-id").value) : 0;
  const unitMode = split || repeated ? "" : get("unit-mode").value;
  const unitColumn = split || repeated ? plotId : ["column","row"].includes(unitMode) ? Number(get("unit-column").value) : 0;
  const aggregateUnits = unitColumn && get("unit-aggregate").checked;
  if (!(split || repeated) && !unitMode) throw new Error("Elegí la unidad experimental o confirmá que cada registro es independiente.");
  if (["column","row"].includes(unitMode) && !unitColumn) throw new Error("Elegí la columna que identifica la unidad experimental.");
  if (factorial && !factor) throw new Error("Elegí el segundo factor.");
  if ((split || repeated) && !plotId) throw new Error("Elegí el identificador de la unidad experimental.");
  if (method === "kruskal" && block) throw new Error("Para Kruskal–Wallis, seleccioná «Sin bloque» si los grupos son independientes.");
  if (factor && factor === stratum) throw new Error("No uses la misma columna como segundo factor y para separar los análisis.");
  indexes.push(factor, plotId, plotId ? 0 : unitColumn);
  const selected = indexes.filter(Boolean);
  if (new Set(selected).size !== selected.length) throw new Error("Elegí columnas diferentes para la variable, el tratamiento, el bloque y la condición.");
  const preparation = `
  ${responseValidationR}
  respuesta <- validar_respuesta(datos[[${response}]], names(datos)[${response}])
  categoria <- function(x) {
    if (is.factor(x)) x <- as.character(x)
    if (is.character(x)) x[validar_blancos(x)] <- NA_character_
    factor(x)
  }
  condicion <- ${stratum ? "categoria(datos[[" + stratum + "]])" : 'factor(rep("Todos los registros", nrow(datos)))'}
  tabla <- data.frame(y = respuesta, tratamiento = categoria(datos[[${treatment}]]),
    bloque = ${block ? "categoria(datos[[" + block + "]])" : "1L"},
    factorB = ${factor ? "categoria(datos[[" + factor + "]])" : "1L"},
    parcela = ${plotId ? "categoria(datos[[" + plotId + "]])" : "1L"}, condicion)
  tabla$fila <- seq_len(nrow(datos))
  tabla$clave_unidad <- as.character(tabla$fila)
  fallas <- list(!is.finite(respuesta), is.na(tabla$tratamiento))
  ${block ? "fallas <- c(fallas,list(is.na(tabla$bloque)))" : ""}
  ${stratum ? "fallas <- c(fallas,list(is.na(tabla$condicion)))" : ""}
  ${factor ? "fallas <- c(fallas,list(is.na(tabla$factorB)))" : ""}
  ${unitColumn ? `origen <- as.character(datos[[${unitColumn}]])
  origen[validar_blancos(origen)] <- NA_character_
  origen <- trimws(origen)
  fallas <- c(fallas,list(is.na(origen)))` : ""}
  names(fallas) <- names(datos)[c(${[response,treatment,block,stratum,factor,unitColumn].filter(Boolean).join(",")})]
  por_columna <- vapply(fallas,sum,integer(1))
  ausentes <- Reduce(function(a,b) a | b, fallas[-1L], init=is.na(respuesta))
  infinitos_sin_ausencia <- !ausentes & !is.finite(respuesta)
  faltantes <- ausentes | infinitos_sin_ausencia
  bloque_auditoria <- as.character(tabla$bloque)
  tabla <- tabla[!faltantes,,drop=FALSE]
  niveles_sin_datos <- setdiff(levels(tabla$tratamiento), unique(as.character(tabla$tratamiento)))
  detalle_faltantes <- paste(sprintf("%s: %d",names(por_columna)[por_columna>0],por_columna[por_columna>0]),collapse="; ")
  nota_faltantes <- sprintf("Validación antes del ajuste: %d registros válidos de %d; %d excluidos por NA, valores no finitos o campos del modelo incompletos.%s", nrow(tabla),nrow(datos),sum(faltantes),if(nzchar(detalle_faltantes)) paste0(" Faltantes por columna (pueden coincidir): ",detalle_faltantes,".") else "")
  if(length(niveles_sin_datos)) nota_faltantes <- paste0(nota_faltantes," Tratamientos sin réplicas válidas: ",paste(niveles_sin_datos,collapse=", "),".")
  n_registros_validos <- nrow(tabla)
  ${unitColumn ? `
  ${unitMode === "row" ? `
  origen <- toupper(origen)
  origen_posicion <- origen
  patron <- ${block ? '"^([0-9]*)([A-Z]+)[0-9]+$"' : '"^([0-9]+)([A-Z]+)[0-9]+$"'}
  if (any(!grepl(patron, origen[tabla$fila]) | is.na(origen[tabla$fila])))
    stop("La posición debe tener formato F6 con Bloque seleccionado, o 3F6 con el bloque incluido. Si tu columna ya indica la fila, elegí Identificar por columna.")
  ${block ? `
  prefijo <- sub(patron, "\\\\1", origen[tabla$fila])
  bloque_texto <- trimws(as.character(tabla$bloque))
  if (any(nzchar(prefijo) & grepl("^[0-9]+$", bloque_texto) & suppressWarnings(as.integer(prefijo)) != suppressWarnings(as.integer(bloque_texto)), na.rm=TRUE))
    stop("El bloque del código de posición no coincide con la columna Bloque.")
  origen <- sub(patron, "\\\\2", origen)
  ` : `origen <- sub(patron, "\\\\1\\\\2", origen)`}
  ` : ""}
  id <- origen[tabla$fila]
  if (any(is.na(id) | !nzchar(id))) stop("Hay registros válidos sin ID de unidad experimental.")
  bloque_id <- as.character(tabla$bloque)
  clave <- paste0(nchar(bloque_id), ":", bloque_id, id)
  tabla$clave_unidad <- clave
  n_unidades <- length(unique(clave))
  {
    verificable <- !is.na(bloque_auditoria) & !is.na(origen) & nzchar(origen)
    ${unitMode === "row" ? `verificable <- verificable & grepl(patron,origen_posicion)
    ${block ? `prefijo_auditoria <- sub(patron,"\\\\1",origen_posicion)
    discrepa <- nzchar(prefijo_auditoria) & grepl("^[0-9]+$",bloque_auditoria) & suppressWarnings(as.integer(prefijo_auditoria))!=suppressWarnings(as.integer(bloque_auditoria))
    verificable[which(discrepa)] <- FALSE` : ""}` : ""}
    keys_auditoria <- paste0(nchar(bloque_auditoria[verificable]),":",bloque_auditoria[verificable],origen[verificable])
    excluidas_completas <- length(setdiff(unique(keys_auditoria),unique(clave)))
    no_identificables <- sum(faltantes & !verificable)
    nota_faltantes <- paste0(nota_faltantes," Unidades identificables excluidas por completo: ",excluidas_completas,
      ". Registros descartados sin unidad verificable: ",no_identificables,".")
  }
  ${split || repeated ? `
  unidades <- unique(data.frame(clave, tratamiento=tabla$tratamiento, condicion=tabla$condicion))
  if (anyDuplicated(unidades$clave)) stop("La unidad debe mantener el mismo tratamiento y estrato.")
  clave <- paste0(nchar(clave), ":", clave, as.character(tabla$factorB))
  ` : ""}
  miembros <- unname(split(seq_len(nrow(tabla)), clave))
  compatibles <- vapply(miembros, function(i)
    nrow(unique(tabla[i, c("tratamiento","factorB","condicion"), drop=FALSE])) == 1L, logical(1))
  if (any(!compatibles)) stop("Una misma unidad tiene tratamientos, factores o estratos distintos. Revisá el ID o el tipo de diseño.")
  ${countOnly ? "" : `
  if (any(lengths(miembros)>1L) && !${aggregateUnits ? "TRUE" : "FALSE"})
    stop("Hay submuestras con el mismo ID. Confirmá el promedio o elegí la unidad correcta.")
  tabla$n_submuestras <- rep(1L, nrow(tabla))
  tabla$origen <- as.list(tabla$fila)
  if (length(miembros)) {
    original <- tabla
    tabla <- original[vapply(miembros, function(i) i[1L], integer(1)), , drop=FALSE]
    tabla$y <- vapply(miembros, function(i) mean(original$y[i]), numeric(1))
    tabla$n_submuestras <- lengths(miembros)
    tabla$origen <- lapply(miembros, function(i) original$fila[i])
  }
  `}
  ` : ""}
  ${unitColumn ? "" : 'n_unidades <- nrow(tabla); excluidas_completas <- sum(faltantes); no_identificables <- 0L; nota_faltantes <- paste0(nota_faltantes," Unidades excluidas (un registro por unidad): ",excluidas_completas,".")'}
  ${!countOnly ? 'nota_faltantes <- paste0(nota_faltantes," Datos preparados: ",nrow(tabla)," observaciones en ",n_unidades," unidades experimentales.")' : ""}
  ${countOnly ? (unitColumn ? "c(n_registros_validos, n_unidades, length(miembros), as.integer(any(lengths(miembros)>1L)), excluidas_completas, no_identificables)" : "c(n_registros_validos, n_unidades, n_registros_validos, 0L, excluidas_completas, no_identificables)") : ""}
`;
  if (countOnly) return `local({${preparation}})`;
  const transformation = {
    sqrt: ["sqrt(x + 0.5)", "x < -0.5"],
    log: ["log(x + 1)", "x <= -1"],
    asin: ["asin(sqrt(x))", "x < 0 | x > 1"],
    percent: ["asin(sqrt(x / 100))", "x < 0 | x > 100"]
  }[get("transform").value];
  // Read-only preview for Tago. Use the same prepared units and domain as the analysis.
  if (preview === "guide-transform") return `local({${preparation}
    x <- tabla$y
    c(sum(${transformation ? transformation[1] : "rep(FALSE,length(x))"}),sum(x==0),sum(x<0))
  })`;
  if (preflight) return `local({${preparation}
  ${replicateValidationR}
  bloques <- split(tabla, tabla$condicion, drop=TRUE)
  avisos <- unlist(Map(function(g,n) c(paste0(n,":"),revisar_replicas(g,${factor ? "TRUE" : "FALSE"})),bloques,names(bloques)),use.names=FALSE)
  c(nota_faltantes,"No se descartan grupos por pocas réplicas: si el diseño no admite el ajuste, se informa y no se calcula.",avisos)
  })`;
  const fixed = ({interaction:"tratamiento * factorB",additive:"tratamiento + factorB",time:"factorB",treatment:"tratamiento"})[get("fixed-effects").value] || "tratamiento * factorB";
  const alpha = Number(get("alpha").value);
  const comparison = {
    duncan: ["duncan.test", "Duncan"],
    tukey: ["HSD.test", "Tukey"],
    lsd: ["LSD.test", "LSD de Fisher"]
  }[method];
  return `local({
  variable <- names(datos)[${response}]
  ${transformation ? `variable <- paste(variable, "· ${transformation[0]}")` : ""}
  nivel <- variable
  emitir <- function(tipo, ...) {
    campos <- vapply(list(...), function(x) utils::URLencode(as.character(x), reserved=TRUE, repeated=TRUE), "")
    cat(paste(c("@@tagolab",tipo,campos),collapse="|"), "\\n", sep="")
  }
  cat("Variable:", variable, "\\n")
  registrar_anova <- function(tabla, grupo, estrato="") {
    for (i in seq_len(nrow(tabla))) {
      termino <- trimws(rownames(tabla)[i])
      termino <- switch(termino, tratamiento=names(datos)[${treatment}],
        ${factor ? `factorB=names(datos)[${factor}], "tratamiento:factorB"=paste(names(datos)[${treatment}], "×", names(datos)[${factor}]),` : ""}
        bloque=${block ? `names(datos)[${block}]` : '"Bloque"'}, Residuals="Residuos", termino)
      if (nzchar(estrato)) termino <- paste(estrato, "·", termino)
      emitir("anova",grupo,termino,tabla[i,"Sum Sq"],tabla[i,"Df"],tabla[i,"Mean Sq"],
        if ("F value" %in% names(tabla)) tabla[i,"F value"] else NA,
        if ("Pr(>F)" %in% names(tabla)) tabla[i,"Pr(>F)"] else NA,${alpha})
    }
  }
  solicita_svg <- ${get("svg-plots")?.checked ? "TRUE" : "FALSE"}
  aviso_svg <- function(grupo, texto) {
    cat(texto, "\\n")
    emitir("aviso",grupo,texto)
  }
  tiene_ggplot2 <- solicita_svg && isTRUE(tryCatch(requireNamespace("ggplot2",quietly=TRUE),error=function(e) FALSE))
  tiene_svglite <- solicita_svg && isTRUE(tryCatch(requireNamespace("svglite",quietly=TRUE),error=function(e) FALSE))
  tiene_cairo <- solicita_svg && isTRUE(capabilities("cairo"))
  graficos_publicables <- tiene_ggplot2 && (tiene_svglite || tiene_cairo)
  if (solicita_svg && !graficos_publicables) {
    falta <- paste(c(if(!tiene_ggplot2) "el paquete ggplot2",if(!tiene_svglite && !tiene_cairo) "un dispositivo SVG (svglite o Cairo)"),collapse=" y ")
    aviso_svg(nivel,paste0("SVG no disponible: falta ",falta,". Las versiones PNG están en Gráficos de R."))
  }
  if (graficos_publicables && !tiene_svglite)
    aviso_svg(nivel,"svglite no está disponible. Se intenta el dispositivo SVG de Cairo; se mantienen las versiones PNG.")
  exportar_grafico <- function(grafico, nombre, grupo) {
    destino <- tempfile(fileext=".svg")
    tryCatch({
      dispositivo <- if (tiene_svglite) svglite::svglite else grDevices::svg
      ggplot2::ggsave(destino, force(grafico), device=dispositivo, width=8, height=5, bg="white")
      if (!file.exists(destino) || !isTRUE(file.info(destino)$size > 0)) stop("el dispositivo no produjo un archivo utilizable")
      emitir("grafico",grupo,nombre,destino)
    }, error=function(error) {
      unlink(destino)
      aviso_svg(grupo,paste0("No se pudo generar el SVG «",nombre,"»: ",conditionMessage(error),". Usá el PNG equivalente en Gráficos de R."))
    })
  }
  ${preparation}
  ${replicateValidationR}
  cat(nota_faltantes, "\\n")
  emitir("aviso",nivel,nota_faltantes)
  inversa <- function(x) ${({sqrt:"x^2 - 0.5",log:"expm1(x)",asin:"sin(x)^2",percent:"100 * sin(x)^2"})[get("transform").value] || "NA_real_"}
  diagnostico_panel <- function(ajustados,residuos,titulo_diag="") {
    ok <- is.finite(ajustados) & is.finite(residuos)
    if(sum(ok)<2) return(invisible(NULL))
    op <- par(mfrow=c(1,2),mar=c(4,4,4,1)); on.exit(par(op))
    plot(ajustados[ok],residuos[ok],pch=19,col="#24688a",main="Residuos vs. ajustados",xlab="Valores ajustados",ylab="Residuos",sub=titulo_diag)
    abline(h=0,lty=2)
    qqnorm(residuos[ok],main="Q-Q normal de residuos",pch=19,col="#24688a")
    if(length(unique(residuos[ok]))>1) qqline(residuos[ok])
  }
  presentar_medias <- function(grupos, letras, metodo, destino, mse=NA_real_, gl=NA_real_, dibujar=FALSE) {
    grupos <- grupos[order(vapply(grupos,mean,numeric(1)),decreasing=TRUE)]
    n <- lengths(grupos); m <- vapply(grupos,mean,numeric(1)); de <- vapply(grupos,sd,numeric(1))
    ee <- if(is.finite(mse) && is.finite(gl) && gl>0) sqrt(mse/n) else de/sqrt(n)
    grados <- if(is.finite(gl) && gl>0) rep(gl,length(n)) else ifelse(n>=2,n-1,NA_real_)
    crit <- qt(1-${alpha}/2,grados)
    cld <- if(length(letras)) unname(letras[names(grupos)]) else rep("—",length(n))
    aprox <- rep_len(inversa(m),length(m)); inf <- m-ee*crit; sup <- m+ee*crit
    cat("\\n",metodo," · ",destino,"\\n",sep="")
    print(data.frame(n=n,Media=m,EE=ee,IC_inferior=inf,IC_superior=sup,CLD=cld${transformation ? ", Aproximada_original=aprox" : ""}))
    cat("IC marginales de cada media: nivel ",100*(1-${alpha}),"%. No son IC simultáneos de las diferencias.\\n",sep="")
    if(length(letras)) cat("Compartir letra no demuestra equivalencia.\\n")
    for(j in seq_along(m)) emitir("media",destino,names(grupos)[j],m[j],cld[j],variable,metodo,${alpha},de[j],ee[j],inf[j],sup[j],aprox[j],n[j])
    if(!dibujar) return(invisible(NULL))
    error <- ifelse(is.finite(ee),ee,0)
    dat <- data.frame(grupo=factor(names(m),levels=names(m)),media=unname(m),ee=unname(error),letra=ifelse(is.na(cld)|cld=="—","",cld))
    lim <- range(c(0,m-error,m+error)); margen <- max(.12*diff(lim),.5)
    pos <- barplot(m,names.arg=names(m),col="#24688a",ylim=lim+c(-margen,margen),main="Medias por tratamiento",ylab=variable,sub=paste("Barras: ± EE ·",metodo))
    ok <- error>0
    if(any(ok)) arrows(pos[ok],m[ok]-error[ok],pos[ok],m[ok]+error[ok],angle=90,code=3,length=.05)
    text(pos,m+error,dat$letra,pos=3)
    if(graficos_publicables) exportar_grafico({
      g <- ggplot2::ggplot(dat,ggplot2::aes(grupo,media)) + ggplot2::geom_col(width=.62,fill="#24688a") +
        ggplot2::geom_errorbar(ggplot2::aes(ymin=media-ee,ymax=media+ee),width=.2) +
        ggplot2::geom_text(ggplot2::aes(y=media+ee,label=letra),vjust=-.6) +
        ggplot2::scale_y_continuous(expand=ggplot2::expansion(mult=c(.07,.19))) +
        ggplot2::labs(title="Medias por tratamiento",subtitle=paste("Barras de error: ± EE ·",metodo),x=NULL,y=variable) +
        ggplot2::theme_minimal(base_size=12)
      g
    },"Medias ± EE y letras",destino)

  }
  interaccion_publicacion <- function(grupo,letras=NULL) {
    celdas <- stats::aggregate(y ~ tratamiento + factorB,grupo,function(x)c(media=mean(x),ee=sd(x)/sqrt(length(x))))
    dat <- data.frame(tratamiento=celdas$tratamiento,nivelB=celdas$factorB,media=celdas$y[,"media"],ee=celdas$y[,"ee"])
    dat$letra <- if(is.null(letras)) "" else unname(letras[paste(dat$tratamiento,dat$nivelB,sep=" × ")]); dat$letra[is.na(dat$letra)] <- ""
    x <- as.integer(dat$nivelB); colores <- hcl.colors(nlevels(dat$tratamiento),"Dark 3")
    error <- ifelse(is.finite(dat$ee),dat$ee,0); lim <- range(c(dat$media-error,dat$media+error)); margen <- max(.15*diff(lim),.05)
    plot(x,dat$media,type="n",xaxt="n",ylim=lim+c(-margen,margen),main="Interacción de tratamientos",xlab=names(datos)[${factor}],ylab=variable,sub="Barras: ± EE muestral por combinación")
    axis(1,seq_len(nlevels(dat$nivelB)),levels(dat$nivelB))
    for(j in seq_len(nlevels(dat$tratamiento))) {
      i <- which(as.integer(dat$tratamiento)==j); i <- i[order(x[i])]
      xj <- x[i]+(j-(nlevels(dat$tratamiento)+1)/2)*.035
      lines(xj,dat$media[i],col=colores[j],type="b",pch=19)
      ok <- error[i]>0
      if(any(ok)) arrows(xj[ok],dat$media[i[ok]]-error[i[ok]],xj[ok],dat$media[i[ok]]+error[i[ok]],angle=90,code=3,length=.04,col=colores[j])
      text(xj,dat$media[i]+error[i],dat$letra[i],pos=3,col=colores[j])
    }
    legend("topleft",levels(dat$tratamiento),col=colores,pch=19,lty=1,bty="n",cex=.8)
    if(graficos_publicables) exportar_grafico({
      pos <- ggplot2::position_dodge(.21)
      g <- ggplot2::ggplot(dat,ggplot2::aes(nivelB,media,colour=tratamiento,group=tratamiento)) +
        ggplot2::geom_line(position=pos,linewidth=.65) + ggplot2::geom_point(position=pos,size=2) +
        ggplot2::geom_errorbar(ggplot2::aes(ymin=media-ee,ymax=media+ee),position=pos,width=.12,na.rm=TRUE) +
        ggplot2::geom_text(ggplot2::aes(y=media+ifelse(is.na(ee),0,ee),label=letra),position=pos,vjust=-.65) +
        ggplot2::scale_y_continuous(expand=ggplot2::expansion(mult=c(.07,.17))) +
        ggplot2::labs(title="Interacción de tratamientos",subtitle="Barras de error: ± EE muestral por combinación",x=names(datos)[${factor}],y=variable,colour=names(datos)[${treatment}]) +
        ggplot2::theme_minimal(base_size=12)
      g
    },"Interacción ± EE",nivel)

  }
  reportar_balance <- function(g,campos,etiqueta) {
    d <- unique(g[c(campos,'clave_unidad')])
    f <- lapply(d[campos],function(x) if(is.factor(x)) x else factor(x))
    niveles <- lapply(f,levels)
    esperadas <- prod(as.double(lengths(niveles)))
    n <- table(do.call(paste,c(lapply(f,as.integer),list(sep=':'))))
    if(!length(n)) return(invisible(NULL))
    faltan <- esperadas-length(n)
    estado <- if(faltan==0 && diff(range(n))==0) 'Balanceado' else 'Desbalanceado'
    msg <- sprintf('%s: %s · %d a %d unidades por celda observada · %s celdas vacías.',etiqueta,estado,min(n),max(n),format(faltan,scientific=FALSE))
    cat(msg,'\\n'); emitir('aviso',nivel,msg)
    if(esperadas>120) {
      emitir('aviso',nivel,'Se resume el balance porque hay más de 120 celdas. El diagnóstico incluye todas las celdas.')
      return(invisible(NULL))
    }
    rejilla <- expand.grid(niveles,KEEP.OUT.ATTRS=FALSE,stringsAsFactors=FALSE)
    indices <- do.call(paste,c(Map(match,rejilla,niveles),list(sep=':')))
    etiquetas <- do.call(paste,c(rejilla,list(sep=' × ')))
    conteos <- as.integer(n[indices]); conteos[is.na(conteos)] <- 0L
    for(i in seq_along(conteos)) emitir('balance',nivel,etiqueta,estado,etiquetas[i],conteos[i])
  }
  reportar_atipicos <- function(r,g,metodo) {
    if(!length(r)||length(r)!=nrow(g)||!any(is.finite(r))) {
      emitir('aviso',nivel,paste(metodo,'no estimable para estos datos.')); return(invisible(NULL))
    }
    j <- which(is.finite(r) & abs(r)>2.5)
    msg <- sprintf('%s: %d con |residuo| > 2,5; %d por encima de 3. Revisá las filas; no se excluyó ninguna por este criterio.',metodo,length(j),sum(abs(r[j])>3))
    cat(msg,'\\n'); emitir('aviso',nivel,msg)
    for(i in j[order(abs(r[j]),decreasing=TRUE)]) {
      filas <- paste(if('origen' %in% names(g)) g$origen[[i]] else g$fila[i],collapse=', ')
      cat('Filas de la tabla ',filas,': ',format(signif(r[i],5)),'\\n',sep='')
      emitir('atipico',nivel,metodo,filas,r[i],if(abs(r[i])>3) 3 else 2.5)
    }
  }
  p_efecto <- function(t,fila,col='Pr(>F)') if(!is.null(t) && fila %in% rownames(t) && col %in% colnames(t)) as.numeric(t[fila,col]) else NA_real_
  estado_supuesto <- function(p) if(!is.finite(p)) 'No evaluado' else if(p < ${alpha}) 'Revisar' else 'Sin señal al nivel α'
  ajuste <- function(grupo) {
    reportar_balance(grupo,c('tratamiento' ${block ? ", 'bloque'" : ""} ${factor ? ", 'factorB'" : ""}),'Celdas del diseño')
    ${split ? `reportar_balance(grupo,c('tratamiento' ${block ? ", 'bloque'" : ""}),'Parcelas principales')` : ''}
    grupo <- droplevels(grupo)
    for (aviso in revisar_replicas(grupo,${factor ? "TRUE" : "FALSE"})) {
      cat(aviso, "\\n"); emitir("aviso",nivel,aviso)
    }
    ${unitMode || unitColumn ? `
    n_registros <- ${unitColumn ? "sum(grupo$n_submuestras)" : "nrow(grupo)"}
    nota_unidades <- sprintf("%d registros válidos · %d ${split || repeated ? "observaciones por unidad y nivel" : "unidades experimentales"}${unitColumn ? "" : " (cada registro es independiente)"}", n_registros, nrow(grupo))
    cat(nota_unidades, "\\n")
    emitir("aviso", nivel, nota_unidades)
    ` : ""}
    ${transformation ? `x <- grupo$y
    if (any(${transformation[1]})) stop("Hay valores fuera del dominio de la transformación elegida.")
    grupo$y <- ${transformation[0]}
    nota_escala <- "El modelo, las comparaciones y los IC usan la escala transformada. La media retransformada es una estimación puntual aproximada, no la media aritmética observada; no se aplica corrección de sesgo."
    cat(nota_escala,"\\n"); emitir("aviso",nivel,nota_escala)` : ""}
    if (exists(".tagolab_contextos", envir=.GlobalEnv, inherits=FALSE)) {
      contextos_grafico <- get(".tagolab_contextos",envir=.GlobalEnv,inherits=FALSE)
      id_grafico <- length(contextos_grafico)+1L
      muestras_fuente <- if("origen" %in% names(grupo)) grupo$origen else as.list(grupo$fila)
      contextos_grafico[[id_grafico]] <- grupo[c("y","tratamiento","factorB")]
      contextos_grafico[[id_grafico]]$origen_grafico <- muestras_fuente
      contextos_grafico[[id_grafico]]$unidad_grafico <- grupo$clave_unidad
      attr(contextos_grafico[[id_grafico]],"calendario_grafico") <- levels(tabla$factorB)
      assign(".tagolab_contextos",contextos_grafico,envir=.GlobalEnv)
      contexto_pendiente <<- c(id_grafico,${factor ? "TRUE" : "FALSE"},names(datos)[${treatment}],
        ${factor ? `names(datos)[${factor}]` : '""'},variable,nrow(grupo),${aggregateUnits ? "TRUE" : "FALSE"},"${method}")
    }
    agrupacion <- ${factor ? 'interaction(grupo$tratamiento, grupo$factorB, sep=" × ", drop=TRUE)' : 'grupo$tratamiento'}
    muestras <- split(grupo$y, agrupacion)
    ${method === "descriptive" || (repeated && fixed === "factorB") ? "" : 'if (nlevels(grupo$tratamiento) < 2) stop("Se requieren al menos dos tratamientos.")'}
    ${repeated ? 'if(nlevels(grupo$factorB)<2) stop("Se requieren al menos dos momentos observados.")' : factor ? 'if (nlevels(grupo$factorB) < 2 || any(table(grupo$tratamiento,grupo$factorB)==0)) stop("El factorial requiere al menos dos niveles por factor y todas las combinaciones A × B.")' : ""}
    resumen <- t(vapply(muestras, function(x) c(n=length(x), media=mean(x),
      DE=sd(x), EE=sd(x)/sqrt(length(x)), mediana=median(x),
      min=min(x), max=max(x), RIC=IQR(x)), numeric(8)))
    print(round(resumen, 3))
    for (j in seq_len(nrow(resumen)))
      emitir("descriptivo",nivel,rownames(resumen)[j],resumen[j,"n"],resumen[j,"media"],resumen[j,"DE"])
    boxplot(muestras, outline=FALSE, main="Diagrama de caja con observaciones",ylab=variable,col="#c9e3ed")
    stripchart(muestras,vertical=TRUE,method="stack",add=TRUE,pch=16,col="#215b73")
    if (graficos_publicables) exportar_grafico({
      ggplot2::ggplot(data.frame(grupo=agrupacion, valor=grupo$y),
        ggplot2::aes(grupo, valor)) +
        ggplot2::geom_boxplot(fill="#c9e3ed",width=.55,outlier.shape=NA) +
        ggplot2::geom_point(position=ggplot2::position_jitter(width=.14,height=0,seed=1),
          color="#215b73",alpha=.72) +
        ggplot2::labs(title="Distribución por grupo",subtitle=nivel,x=NULL,y=variable) +
        ggplot2::theme_minimal(base_size=12) +
        ggplot2::theme(axis.text.x=ggplot2::element_text(angle=30,hjust=1))
    },"Diagrama de caja con observaciones",nivel)
    ${method === "descriptive" ? 'presentar_medias(muestras,NULL,"Medias descriptivas",nivel,dibujar=TRUE); return(invisible(NULL))' : ""}
    ${block && (split || repeated) ? 'if(nlevels(grupo$bloque)<2L) stop("Se requieren al menos dos bloques con registros válidos.")' : ""}
    ${repeated ? `
    grupo$unidad <- interaction(as.integer(factor(grupo$bloque)), as.integer(grupo$parcela), drop=TRUE)
    unidades <- unique(grupo[c("unidad","tratamiento")]); calendario <- table(grupo$unidad,grupo$factorB)
    if(anyDuplicated(unidades$unidad)) stop("Cada unidad debe mantener el mismo tratamiento a lo largo del tiempo.")
    if(any(calendario>1L)) stop("Se requiere una sola observación por unidad y momento. Si son submuestras, confirmá el promedio.")
    if(nrow(unidades)<2L || sum(rowSums(calendario)>1L)<2L)
      stop("Se necesitan al menos dos unidades con dos o más mediciones para ajustar el modelo de repetidas.")
    formula_fija <- y ~ ${block ? "bloque + " : ""}${fixed}
    if("tratamiento" %in% all.vars(formula_fija) && (nlevels(grupo$tratamiento)<2L || any(table(unidades$tratamiento)<2L)))
      stop("Con tratamiento como efecto fijo se necesitan dos o más unidades experimentales por tratamiento.")
    if(any(attr(terms(formula_fija),"term.labels")=="tratamiento:factorB") && any(table(grupo$tratamiento,grupo$factorB)==0L))
      stop("Hay combinaciones tratamiento × momento sin observaciones. Evaluá un modelo aditivo si responde al objetivo.")
    if("tratamiento" %in% all.vars(formula_fija)) contrasts(grupo$tratamiento) <- contr.sum(nlevels(grupo$tratamiento))
    if("factorB" %in% all.vars(formula_fija)) contrasts(grupo$factorB) <- contr.sum(nlevels(grupo$factorB))
    diseno <- model.matrix(formula_fija,grupo)
    if(qr(diseno)$rank<ncol(diseno) || nrow(diseno)<=ncol(diseno)) stop("Efectos fijos confundidos o sin grados de libertad residual. Revisá bloques, tratamientos y momentos.")
    nota_cal <- sprintf("Mediciones válidas: %d · unidades experimentales distintas: %d · unidades con una sola medición: %d · celdas unidad × momento sin observación: %d (entre momentos observados).",nrow(grupo),nrow(unidades),sum(rowSums(calendario)==1L),sum(calendario==0L))
    nota_momentos <- paste(paste0(colnames(calendario),": ",colSums(calendario>0L)),collapse=" · ")
    cat(nota_cal,"\\nUnidades por momento: ",nota_momentos,"\\n",sep="")
    emitir("aviso",nivel,nota_cal); emitir("aviso",nivel,paste("Unidades por momento:",nota_momentos))
    momentos <- colnames(calendario)
    tiempos <- suppressWarnings(as.numeric(momentos))
    if(anyNA(tiempos) && all(grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$",momentos))) tiempos <- as.numeric(as.Date(momentos,format="%Y-%m-%d"))
    if(length(tiempos)>2L && all(is.finite(tiempos))) {
      paso <- diff(sort(tiempos)); es_irregular <- diff(range(paso))>sqrt(.Machine$double.eps)*max(1,max(abs(paso)))
      if(es_irregular) {
        nota <- "Los momentos numéricos o fechas no son equidistantes. Se modelan como categorías: no se supone un intervalo fijo ni se ajusta una correlación AR(1)."
        cat(nota,"\\n"); emitir("aviso",nivel,nota)
      }
    }
    if(any(calendario==0L)) {
      nota <- "Calendario incompleto: no se imputaron faltantes. El modelo usa las observaciones disponibles; si las ausencias son informativas, la interpretación puede sesgarse."
      cat(nota,"\\n"); emitir("aviso",nivel,nota)
    }
    mixto <- nlme::lme(formula_fija,random=~1|unidad,data=grupo,method="REML",na.action=na.fail)
    gl_nlme <- "Pruebas F marginales; gl del denominador por contención de nlme, no Satterthwaite ni Kenward–Roger."
    nombres_fijos <- c(y=names(datos)[${response}],tratamiento=names(datos)[${treatment}],factorB=names(datos)[${factor}]${block ? `,bloque=names(datos)[${block}]` : ""})
    traduccion <- function(termino) paste(vapply(strsplit(termino,":",fixed=TRUE)[[1]], function(t) if(t %in% names(nombres_fijos)) nombres_fijos[[t]] else t, ""),collapse=" × ")
    terminos_modelo <- attr(terms(formula_fija),"term.labels")
    fijos_texto <- paste(vapply(terminos_modelo,traduccion,""),collapse=" + ")
    unidad_texto <- paste0(names(datos)[${plotId}]${block ? `," dentro de ",names(datos)[${block}]` : ""})
    nota_modelo <- paste0("nlme::lme (REML). ",nombres_fijos[["y"]]," ~ ",fijos_texto,"; intercepto aleatorio: ",unidad_texto,". Varianza residual constante y sin correlación serial residual adicional. ",gl_nlme)
    cat(nota_modelo,"\\n"); emitir("aviso",nivel,nota_modelo)
    pruebas <- anova(mixto,type="marginal"); print(pruebas); print(nlme::VarCorr(mixto))
    for(efecto in setdiff(rownames(pruebas),"(Intercept)"))
      emitir("mixto",nivel,traduccion(efecto),pruebas[efecto,"numDF"],pruebas[efecto,"denDF"],pruebas[efecto,"F-value"],pruebas[efecto,"p-value"],${alpha})
    termino_principal <- ${rString(fixed==='factorB'?'factorB':fixed==='tratamiento * factorB'?'tratamiento:factorB':'tratamiento')}
    efecto_principal <<- traduccion(termino_principal)
    p_principal <<- p_efecto(pruebas,termino_principal,'p-value')
    nota_homogeneidad <<- 'Dispersión por momento (descriptiva)'
    residuos <- residuals(mixto,type="normalized")
    reportar_atipicos(residuos,grupo,'Residuo normalizado del modelo mixto')
    diagnostico_panel(fitted(mixto),residuos,"Modelo mixto · residuos normalizados")
    dx <- t(vapply(split(residuos,grupo$factorB),function(x)c(n=length(x),media=mean(x),DE=sd(x)),numeric(3)))
    cat("Dispersión de residuos normalizados por momento (descriptiva):\\n"); print(dx)
    de_momento <- paste(paste0(rownames(dx)," = ",format(round(dx[,"DE"],3),trim=TRUE)),collapse=" · ")
    emitir("aviso",nivel,paste("DE de residuos normalizados por momento (descriptivo):",de_momento))
    sh_ok <- length(residuos)>=3L && length(residuos)<=5000L && is.finite(sd(residuos)) && sd(residuos)>0
    if(sh_ok) {
      sh <- shapiro.test(residuos)
      nota_normalidad <<- paste(estado_supuesto(sh$p.value),'(exploratorio)')
      nota_sh <- sprintf("Shapiro–Wilk exploratorio sobre residuos normalizados: W = %.4f; p = %s. No es una prueba confirmatoria con datos agrupados.",sh$statistic,format.pval(sh$p.value,digits=4))
      cat(nota_sh,"\\n"); emitir("aviso",nivel,nota_sh)
      emitir("supuesto",nivel,"Shapiro–Wilk exploratorio (residuos agrupados)","",sh$statistic,sh$p.value,${alpha})
      if(sh$p.value<${alpha}) {
        nota <- "Revisá el Q–Q, la influencia por unidad y la escala de la respuesta antes de interpretar las pruebas F."
        cat(nota,"\\n"); emitir("aviso",nivel,nota)
      }
    } else cat("Shapiro–Wilk exploratorio no disponible para estos residuos.\\n")
    nota_levene <- "No se aplica Levene estándar: las observaciones de una misma unidad no son independientes. Compará la dispersión por momento; si se sostiene la heterogeneidad considerá un modelo de varianza por momento."
    cat(nota_levene,"\\n"); emitir("aviso",nivel,nota_levene)
    for(b in levels(grupo$factorB)) {
      sub <- droplevels(grupo[grupo$factorB==b,])
      presentar_medias(split(sub$y,sub$tratamiento),NULL,"Medias descriptivas",paste(nivel,"· Momento =",b))
    }
    interaccion_publicacion(grupo)
    return(invisible(NULL))
    ` : ""}
    ${split ? `
    grupo$unidad <- interaction(grupo$bloque,grupo$parcela,drop=TRUE)
    unidades <- unique(grupo[c("unidad","bloque","tratamiento")])
    if (anyDuplicated(unidades$unidad)) stop("Cada parcela principal debe tener un solo nivel del factor A dentro del bloque.")
    if (any(table(grupo$unidad,grupo$factorB) != 1L))
      stop("El análisis requiere una observación por cada combinación de parcela principal y factor B.")
    repeticiones <- table(unidades$bloque,unidades$tratamiento)
    if (length(unique(as.vector(repeticiones))) != 1L || any(repeticiones == 0))
      stop("El análisis requiere parcelas principales balanceadas por bloque y factor A.")
    if (nrow(unidades) <= nlevels(grupo$tratamiento) + length(unique(grupo$bloque)) - 1)
      stop("Faltan grados de libertad para estimar el error de parcela principal.")
    modelo <- aov(y ~ tratamiento * factorB + Error(${block ? "bloque/parcela" : "parcela"}),data=grupo)
    cat("Parcelas divididas: y ~ tratamiento * factorB + Error(${block ? "bloque/parcela" : "parcela"})\\n")
    estratos <- summary(modelo); print(estratos)
    for(j in seq_along(estratos)) {
      nombre <- if(names(estratos)[j] == "Error: Within") "Subparcela" else if(names(estratos)[j] == "Error: bloque") "Bloque" else "Parcela principal"
      registrar_anova(estratos[[j]][[1]],nivel,nombre)
      if(nombre=='Subparcela') {
        efecto_principal <<- 'Tratamiento × factor B (subparcela)'
        p_principal <<- p_efecto(estratos[[j]][[1]],'tratamiento:factorB')
      }
    }
    nota_split <- "Parcela principal y subparcela tienen errores distintos. Medias ± EE descriptivo por combinación. Sin letras: no se aplicó un post hoc entre estratos."
    cat(nota_split,"\\n"); emitir("aviso",nivel,nota_split)
    medias_parcela <- aggregate(y ~ unidad + bloque + tratamiento,grupo,mean)
    diagnostico_principal <- lm(y ~ ${block ? "bloque + " : ""}tratamiento,medias_parcela)
    diagnostico_subparcela <- lm(y ~ unidad + factorB + tratamiento:factorB,grupo)
    nota_normalidad <<- nota_homogeneidad <<- 'Diagnóstico gráfico por estrato'
    referencia_principal <- data.frame(fila=rep(NA_integer_,nrow(medias_parcela)))
    referencia_principal$origen <- lapply(as.character(medias_parcela$unidad),function(u) {
      idx <- which(as.character(grupo$unidad)==u)
      if('origen' %in% names(grupo)) sort(unique(unlist(grupo$origen[idx]))) else sort(grupo$fila[idx])
    })
    reportar_atipicos(tryCatch(suppressWarnings(rstandard(diagnostico_principal)),error=function(e) numeric()),referencia_principal,'Residuo estandarizado de parcela principal')
    reportar_atipicos(tryCatch(suppressWarnings(rstandard(diagnostico_subparcela)),error=function(e) numeric()),grupo,'Residuo estandarizado dentro de parcela')
    diagnostico_panel(fitted(diagnostico_principal),residuals(diagnostico_principal),"Parcela principal · medias por parcela")
    diagnostico_panel(fitted(diagnostico_subparcela),residuals(diagnostico_subparcela),"Subparcela · residuos dentro de parcela")
    for(b in levels(grupo$factorB)) {
      sub <- droplevels(grupo[grupo$factorB==b,])
      presentar_medias(split(sub$y,sub$tratamiento),NULL,"Medias descriptivas",paste(nivel,"· B =",b))
    }
    interaccion_publicacion(grupo)
    return(invisible(NULL))
    ` : ""}
    if (${method === "kruskal" ? "TRUE" : "FALSE"}) {
      if (length(unique(grupo$y)) < 2L) stop("Kruskal–Wallis requiere variación en la respuesta.")
      prueba <- kruskal.test(y ~ tratamiento, data=grupo)
      print(prueba)
      efecto_principal <<- 'Kruskal–Wallis global'; p_principal <<- prueba$p.value
      nota_normalidad <<- nota_homogeneidad <<- 'No aplica' 
      emitir("prueba",nivel,"Kruskal–Wallis",prueba$parameter,prueba$statistic,prueba$p.value,${alpha})
      boxplot(muestras, main=paste("Kruskal–Wallis ·", nivel), ylab=variable, col="#cae0ee")
      return(invisible(NULL))
    }
    hist(grupo$y, main=paste("Histograma ·", nivel), xlab=variable, col="#9bc6de")
    tonos <- hcl.colors(length(muestras), "Dark 3")
    plot(range(grupo$y), c(0,1), type="n", main=paste("Distribución acumulada ·", nivel),
      xlab=variable, ylab="Proporción acumulada")
    for (j in seq_along(muestras)) lines(ecdf(muestras[[j]]), col=tonos[j], lwd=2, do.points=FALSE)
    legend("bottomright", legend=names(muestras), col=tonos, lty=1, cex=.7)
    if (any(is.finite(resumen[,"DE"]))) {
      dotchart(resumen[,"DE"], labels=rownames(resumen), main=paste("Desvío por tratamiento ·", nivel),
        xlab=paste("Desvío estándar de", variable), pch=16, color="#19557a")
    }
    medias <- resumen[, "media"]
    ee <- resumen[, "EE"]
    plot(seq_along(muestras), medias, ylim=range(c(medias,medias-ee,medias+ee),finite=TRUE),
      xaxt="n", xlab="Tratamiento", ylab=variable, main=paste("Media ± EE ·", nivel), pch=19)
    axis(1, at=seq_along(muestras), labels=names(muestras))
    i <- which(is.finite(ee) & ee > 0)
    if (length(i)) arrows(i, medias[i]-ee[i], i, medias[i]+ee[i], angle=90, code=3, length=.05)

    titulo <- function(texto) paste(texto, "·", nivel)
    barplot(lengths(muestras), col=tonos, ylab="Observaciones válidas", main=titulo("Tamaño de muestra"))
    probs <- seq(0, 1, length.out=21)
    cuantiles <- vapply(muestras, quantile, numeric(length(probs)), probs=probs, names=FALSE)
    matplot(probs, cuantiles, type="l", lty=1, col=tonos, xlab="Probabilidad", ylab=variable,
      main=titulo("Cuantiles por tratamiento"))
    legend("topleft", names(muestras), lty=1, col=tonos, cex=.7)
    aptas <- which(vapply(muestras, function(x) length(unique(x)) > 1, logical(1)))
    if (length(aptas)) {
      dens <- lapply(muestras[aptas], density)
      plot(range(unlist(lapply(dens, "[[", "x"))), c(0,max(unlist(lapply(dens,"[[","y")))),
        type="n", main=titulo("Densidades"), xlab=variable, ylab="Densidad estimada")
      for (k in seq_along(dens)) lines(dens[[k]], col=tonos[aptas[k]], lwd=2)
      legend("topright",names(dens),col=tonos[aptas],lty=1,cex=.7)
      plot(seq_along(muestras), medias, type="n", axes=FALSE, xlim=c(.5,length(muestras)+.5),
        ylim=range(grupo$y), xlab="Tratamiento", ylab=variable, main=titulo("Violines y medianas"))
      axis(1, at=seq_along(muestras), labels=names(muestras)); axis(2); box()
      for (k in seq_along(dens)) {
        j <- aptas[k]; curva <- dens[[k]]; dentro <- curva$x >= min(muestras[[j]]) & curva$x <= max(muestras[[j]])
        ancho <- .35 * curva$y[dentro] / max(curva$y)
        polygon(c(j-ancho,rev(j+ancho)),c(curva$x[dentro],rev(curva$x[dentro])),col=tonos[j],border=NA)
      }
      points(seq_along(muestras), resumen[,"mediana"],pch=18)
    }
    if (length(unique(grupo$bloque)) > 1)
      interaction.plot(grupo$bloque, grupo$tratamiento, grupo$y, type="b", col=tonos,
        xlab="Bloque", ylab=paste("Media de", variable), trace.label="Tratamiento", main=titulo("Perfil por bloque"))
    otras <- setdiff(which(vapply(datos,is.numeric,logical(1))), c(${indexes.join(",")}))
    for (columna in ${batch ? "integer()" : "otras"}) {
      x <- ${unitColumn ? 'vapply(grupo$origen, function(i) { v <- datos[[columna]][i]; v <- v[is.finite(v)]; if (length(v)) mean(v) else NA_real_ }, numeric(1))' : 'datos[[columna]][grupo$fila]'}
      ok <- is.finite(x)
      if (length(unique(x[ok])) < 2) next
      plot(x[ok], grupo$y[ok], col=tonos[as.integer(grupo$tratamiento[ok])], pch=16,
        main=titulo("Dispersión"), xlab=names(datos)[columna], ylab=variable)
      legend("topright",names(muestras),pch=16,col=tonos,cex=.7)
    }
    if (nlevels(grupo$tratamiento) < 2) stop("Se requieren al menos dos tratamientos.")
    ${block ? 'if (nlevels(grupo$bloque) < 2) stop("Se requieren al menos dos bloques.")' : ""}
    modelo <- aov(y ~ ${block ? "bloque + " : ""}tratamiento${factor ? " * factorB" : ""}, data = grupo)
    if (df.residual(modelo) < 1 || anyNA(coef(modelo))) stop("El diseño no permite estimar todos los efectos y el error residual.")
    cat("Observaciones:", nrow(grupo), "\\n")
    print(summary(modelo))
    tabla_anova <- anova(modelo)
    efecto_principal <<- ${factor ? '"Tratamiento × factor B"' : '"Tratamiento"'}
    p_principal <<- p_efecto(tabla_anova,${factor ? '"tratamiento:factorB"' : '"tratamiento"'})
    registrar_anova(tabla_anova,nivel)
    if (${factor ? 'length(unique(as.vector(table(grupo$bloque, grupo$tratamiento, grupo$factorB)))) > 1' : 'FALSE'}) {
      cat("Diseño desbalanceado: el ANOVA usa sumas de cuadrados secuenciales (tipo I).\\n")
      emitir("aviso",nivel,"Diseño desbalanceado. El ANOVA usa sumas de cuadrados secuenciales (tipo I).")
    }
    ${method === "factorial" ? `
    p_interaccion <- tabla_anova["tratamiento:factorB","Pr(>F)"]
    conteos <- table(grupo$bloque,grupo$tratamiento,grupo$factorB)
    error_medio <- deviance(modelo)/df.residual(modelo)
    comparar <- is.finite(p_interaccion) && p_interaccion < ${alpha} && length(unique(as.vector(conteos)))==1L && error_medio>0
    if(!comparar) emitir("aviso",nivel,"Medias por combinación sin letras. El desglose Tukey requiere interacción significativa, diseño balanceado y error residual positivo.")
    letras_interaccion <- character()
    for(b in levels(grupo$factorB)) {
      sub <- droplevels(grupo[grupo$factorB==b,]); destino <- paste(nivel,"· B =",b); letras <- NULL
      if(comparar) {
        l <- agricolae::HSD.test(sub$y,sub$tratamiento,df.residual(modelo),error_medio,alpha=${alpha},group=TRUE)$groups
        letras <- setNames(as.character(l$groups),rownames(l))
        letras_interaccion[paste(names(letras),b,sep=" × ")] <- letras
        emitir("aviso",destino,"Tukey dentro de este nivel de B; ajuste de pares por nivel, no entre niveles.")
      }
      presentar_medias(split(sub$y,sub$tratamiento),letras,if(comparar) "Tukey" else "Medias descriptivas",destino,
        if(comparar) error_medio else NA_real_,if(comparar) df.residual(modelo) else NA_real_)
    }
    interaccion_publicacion(grupo,if(length(letras_interaccion)) letras_interaccion else NULL)
    ` : ""}
    residuos <- residuals(modelo)
    reportar_atipicos(tryCatch(suppressWarnings(rstandard(modelo)),error=function(e) numeric()),grupo,'Residuo estandarizado del ANOVA')
    diagnostico_panel(fitted(modelo),residuos)
    p_shapiro <- NA_real_
    cat("\\nSupuestos del ANOVA · alfa = ${alpha}\\n")
    informar <- function(nombre, estadistico, p) {
      emitir("supuesto",nivel,nombre,"",estadistico,p,${alpha})
      cat(nombre, " = ", signif(estadistico,4), " · p = ", format.pval(p,digits=4), " · ",
        if (p < ${alpha}) "se rechaza H0" else "sin evidencia para rechazar H0", "\\n", sep="")
    }
    if (length(residuos) >= 3L && length(residuos) <= 5000L && sd(residuos) > 0) {
      normalidad <- shapiro.test(residuos)
      p_shapiro <- normalidad$p.value
      informar("Shapiro-Wilk de residuos · W", normalidad$statistic, normalidad$p.value)
    } else {
      cat("Shapiro-Wilk: se requieren de 3 a 5000 residuos con variación.\\n")
      emitir("aviso",nivel,"Shapiro–Wilk requiere de 3 a 5000 residuos con variación.")
    }

    ${block ? 'base_levene <- residuos; cat("Levene sobre residuos con ajuste por bloque (p orientativo).\\n")' : 'base_levene <- grupo$y'}
    ${block ? 'emitir("aviso",nivel,"Levene sobre los residuos ajustados por bloque se interpreta como diagnóstico orientativo.")' : ""}
    desviacion <- abs(base_levene - ave(base_levene, agrupacion, FUN=median))
    homogeneidad <- anova(lm(desviacion ~ agrupacion))
    p_levene <- homogeneidad["agrupacion","Pr(>F)"]
    if (all(lengths(muestras) >= 2L) && is.finite(p_levene)) {
      informar("Levene centrado en la mediana · F", homogeneidad["agrupacion","F value"], p_levene)
    } else {
      cat("Levene: dispersión no estimable o menos de dos observaciones por grupo.\\n")
      emitir("aviso",nivel,"Levene no disponible. Revisá la dispersión y el tamaño de los grupos.")
    }

    nota_normalidad <<- estado_supuesto(p_shapiro)
    nota_homogeneidad <<- estado_supuesto(if(all(lengths(muestras)>=2L)) p_levene else NA_real_)
    if(any(c(is.finite(p_shapiro) && p_shapiro<${alpha},all(lengths(muestras)>=2L) && is.finite(p_levene) && p_levene<${alpha}))) {
      advertencia <- paste("El diagnóstico detectó desviaciones. Revisá residuos, valores atípicos y el diseño; considerá una transformación justificada o un modelo que represente la varianza heterogénea.","Kruskal–Wallis solo corresponde a un factor con observaciones independientes, sin bloques ni interacción. Duncan es más liberal y LSD protegido exige un F global significativo; ninguno corrige los supuestos incumplidos.")
      cat("Advertencia:",advertencia,"\\n"); emitir("aviso",nivel,advertencia)
    }
    ${comparison ? `
    p_tratamiento <- tabla_anova["tratamiento","Pr(>F)"]
    comparacion <- NULL
    nota_post <- NULL
    if(deviance(modelo)<=0 || !is.finite(p_tratamiento)) {
      nota_post <- "La comparación requiere varianza residual positiva."
    } else if(${block ? 'length(unique(as.vector(table(grupo$bloque, grupo$tratamiento)))) != 1L' : 'FALSE'}) {
      nota_post <- "El post hoc sobre medias observadas en bloques requiere balance. No se presentan letras."
    } else if(${method === "lsd" ? `p_tratamiento >= ${alpha}` : 'FALSE'}) {
      nota_post <- "LSD protegido: el ANOVA del tratamiento no es significativo. No se presentan letras."
    } else {
      comparacion <- agricolae::${comparison[0]}(modelo,"tratamiento",alpha=${alpha},group=TRUE)$groups
    }
    if(length(nota_post)) { cat(nota_post,"\\n"); emitir("aviso",nivel,nota_post) }
    letras <- if(!is.null(comparacion)) setNames(as.character(comparacion$groups),rownames(comparacion)) else NULL
    presentar_medias(muestras,letras,if(length(letras)) "${comparison[1]}" else "Medias descriptivas",nivel,
      if(length(letras)) deviance(modelo)/df.residual(modelo) else NA_real_,if(length(letras)) df.residual(modelo) else NA_real_,dibujar=TRUE)
    ` : !factor ? 'presentar_medias(muestras,NULL,"Medias descriptivas",nivel,dibujar=TRUE)' : ""}
    plot(fitted(modelo), grupo$y, main=titulo("Observado y ajustado"), xlab="Valor ajustado", ylab=variable, pch=16)
    abline(a=0,b=1,lty=2)
    hist(residuos, main=titulo("Distribución de residuos"), xlab="Residuo", col="#9bc6de")
    boxplot(residuos ~ agrupacion, main=titulo("Residuos por grupo"), xlab="Grupo", ylab="Residuo", col=tonos)
    abline(h=0,lty=2)
    cook <- cooks.distance(modelo)
    if (any(is.finite(cook))) {
      plot(which(is.finite(cook)), cook[is.finite(cook)], type="h", main=paste("Influencia ·", nivel),
        xlab="Observación en el ajuste", ylab="Distancia de Cook")
    }
  }
  n_analizado <- 0L
  n_registros_analizados <- 0L
  claves_analizadas <- character()
  n_ceros_analizados <- 0L
  if (!nrow(tabla)) emitir("aviso",nivel,"No quedan observaciones completas.")
  for (condicion_actual in levels(droplevels(tabla$condicion))) {
    nivel <- paste(variable, "·", condicion_actual)
    cat("\\n", nivel, "\\n", sep = "")
    efecto_principal <- if(${method==='descriptive'?'TRUE':'FALSE'}) 'No aplica' else 'No disponible'
    p_principal <- NA_real_
    nota_normalidad <- nota_homogeneidad <- if(${method==='descriptive'?'TRUE':'FALSE'}) 'No aplica' else 'No evaluado'
    contexto_pendiente <- NULL
    preparado <- tabla[tabla$condicion == condicion_actual, , drop = FALSE]
    tryCatch({
      ajuste(preparado)
      n_analizado <- n_analizado + nrow(preparado)
      n_registros_analizados <- n_registros_analizados + ${unitColumn ? "sum(preparado$n_submuestras)" : "nrow(preparado)"}
      claves_analizadas <- c(claves_analizadas,unique(preparado$clave_unidad))
      n_ceros_analizados <- n_ceros_analizados + sum(preparado$y==0)
      if(length(contexto_pendiente))
        do.call(emitir,as.list(c("contexto",nivel,contexto_pendiente)))
    }, error = function(error) {
      nota_sin_ajuste <- sprintf("Sin ajuste válido: %d observaciones preparadas en %d unidades. No se descartaron grupos por falta de réplicas.",nrow(preparado),length(unique(preparado$clave_unidad)))
      cat("Análisis no disponible:", conditionMessage(error), "\\n",nota_sin_ajuste,"\\n")
      emitir("aviso",nivel,conditionMessage(error))
      emitir("aviso",nivel,nota_sin_ajuste)
      efecto_principal <<- 'Sin resultado válido'; p_principal <<- NA_real_
      nota_normalidad <<- nota_homogeneidad <<- 'No evaluado'
    })
    if(${batch?'TRUE':'FALSE'}) {
      nombre_modelo <- ${rString(get('method').selectedOptions[0]?.textContent.trim()||method)}
      escala_modelo <- ${rString(transformation ? transformation[0] : 'Escala original')}
      cat('Resumen: ',variable,' · ',nombre_modelo,' · ',escala_modelo,' · ',efecto_principal,
        ' (p = ',if(is.finite(p_principal)) format.pval(p_principal,digits=4) else '—',') · normalidad: ',nota_normalidad,
        ' · homogeneidad: ',nota_homogeneidad,'\\n',sep='')
      emitir('consolidado',nivel,variable,nombre_modelo,escala_modelo,efecto_principal,p_principal,nota_normalidad,nota_homogeneidad)
    }
  }
  if(!nrow(tabla) && ${batch?'TRUE':'FALSE'})
    emitir('consolidado',nivel,variable,${rString(get('method').selectedOptions[0]?.textContent.trim()||method)},${rString(transformation ? transformation[0] : 'Escala original')},'Sin datos completos',NA_real_,'No evaluado','No evaluado')
  auditoria <- c(
    "n total cargado (filas)"=nrow(datos),
    "Filas excluidas por NA o campos vacíos"=sum(ausentes),
    "Filas excluidas por respuesta infinita (sin NA)"=sum(infinitos_sin_ausencia),
    "Filas válidas antes de promediar"=n_registros_validos,
    "Unidades identificables perdidas por datos incompletos"=excluidas_completas,
    "Filas descartadas sin ID de unidad verificable"=no_identificables,
    "Observaciones preparadas después de agrupar, si aplica"=nrow(tabla),
    "Observaciones preparadas sin resultado válido"=nrow(tabla)-n_analizado,
    "Filas originales representadas en los resultados"=n_registros_analizados,
    "n analizado (observaciones con resultado válido)"=n_analizado,
    "Unidades experimentales analizadas"=length(unique(claves_analizadas)),
    "Ceros en la respuesta cargada (escala original)"=sum(respuesta==0,na.rm=TRUE),
    "${transformation ? "Ceros en las observaciones analizadas antes de transformar" : "Ceros en las observaciones analizadas (escala original)"}"=n_ceros_analizados
  )
  nivel_auditoria <- paste(variable,"· Auditoría de datos")
  cat("\\n",nivel_auditoria,"\\n",sep="")
  for (indicador in names(auditoria)) {
    cat(indicador,": ",auditoria[[indicador]],"\\n",sep="")
    emitir("auditoria",nivel_auditoria,indicador,auditoria[[indicador]])
  }
})`;
}


function renderAnalysisReview() {
  const summary=get("analysis-review"), warning=get("analysis-warning");
  if(!summary||!warning)return;
  const setWarning=message=>{ if(warning.textContent!==message)warning.textContent=message; warning.hidden=!message; };
  if(!currentTable){
    summary.textContent="Cargá una tabla para ver la configuración del análisis.";
    setWarning("");
    return;
  }
  const value=id=>get(id).value, option=id=>get(id).selectedOptions[0]?.textContent.trim()||"";
  const col=id=>tableColumns[Number(value(id))-1];
  const method=value("method"), split=method==="split", repeated=method==="repeated", special=split||repeated;
  const factor=special||method==="factorial", mode=value("unit-mode");
  const fields=[["response","la variable respuesta"],["treatment","el tratamiento"]];
  if(factor)fields.push(["factor",repeated?"el momento de medición":"el factor B"]);
  if(special)fields.push(["plot-id",repeated?"el ID de la unidad medida":"el ID de la parcela principal"]);
  else if(["row","column"].includes(mode))fields.push(["unit-column",mode==="row"?"la columna de posición":"el ID de unidad experimental"]);
  else if(!mode)fields.push(["unit-mode","la unidad experimental"]);
  const missing=fields.filter(([id])=>!value(id)).map(([,label])=>label);
  const warnings=missing.length?["Falta elegir "+new Intl.ListFormat("es-AR").format(missing)+"."]:[];
  const names=[...fields.filter(([id])=>id!=="unit-mode").map(([id])=>value(id)),value("block"),value("stratum")].filter(Boolean);
  if(new Set(names).size!==names.length)warnings.push("Usá una columna distinta para cada función del modelo.");
  if(value("response")&&!tableNumeric[Number(value("response"))-1])warnings.push("La respuesta debe ser numérica.");
  if(method==="kruskal"&&value("block"))warnings.push("Kruskal–Wallis no admite bloques.");
  if(!get("alpha").validity.valid)warnings.push("Revisá α: ingresá un valor entre 0,001 y 0,2.");
  if(sheetEdits.size)warnings.push("Aplicá o descartá los cambios pendientes de la tabla.");
  const variables=[...new Set([col("response"),...Array.from(get("batch").querySelectorAll("input:checked"),input=>tableColumns[Number(input.value)-1])].filter(Boolean))];
  const grouping=special?col("plot-id"):mode==="independent"?"un registro por unidad":col("unit-column");
  const first = variables.length && col("treatment")
    ? "Vas a analizar "+new Intl.ListFormat("es-AR").format(variables)+" según "+col("treatment")+"."
    : "Completá la variable y el tratamiento para preparar el análisis.";
  const rest=[
    option("method")+(method==="descriptive"?"":" · α = "+(value("alpha").replace(".",",")||"sin elegir")),
    "Bloque: "+(col("block")||"sin bloque"),
    ...(factor&&col("factor")?[(repeated?"Momento: ":"Factor B: ")+col("factor")]:[]),
    ...(grouping?[(split?"Parcela principal: ":"Unidad: ")+grouping+(!special&&mode==="row"?" (fila de macetas)":"")]:[]),
    ...(col("stratum")?["Separar por: "+col("stratum")]:[]),
    ...(repeated?["Efectos fijos: "+option("fixed-effects")]:[]),
    ...(value("transform")?["Transformación: "+option("transform")]:[]),
    ...((special||["column","row"].includes(mode))&&get("unit-aggregate").checked?["Promedio de submuestras"]:[])
  ];
  summary.textContent=first+" "+rest.join(" · ")+".";
  setWarning(warnings.join(" "));
}
function refreshGuidedReview() {
  renderAnalysisReview();
  syncTagoResultFreshness();
  if(typeof syncTagoPlotControls==="function")syncTagoPlotControls();
}
get("form").addEventListener("change",refreshGuidedReview);
get("alpha").addEventListener("input",refreshGuidedReview);
get("alpha").addEventListener("invalid",()=>{get("alpha").closest("details").open=true;});
renderAnalysisReview();

let unitPreviewTimer, unitPreviewVersion = 0;
const unitCountFormat = new Intl.NumberFormat("es-AR");
function scheduleUnitPreview() {
  renderAnalysisReview();
  scheduleSubsampleReview();
  if (typeof syncTagoPlotControls === "function") syncTagoPlotControls();
  clearTimeout(unitPreviewTimer);
  const version = ++unitPreviewVersion;
  const output = get("unit-preview");
  const method = get("method").value;
  const special = ["split", "repeated"].includes(method);
  const mode = get("unit-mode").value;
  const selected = special ? get("plot-id").value : mode;
  if (!currentTable || !selected || taskBusy) {
    output.hidden = true;
    return;
  }
  output.hidden = false;
  if (sheetEdits.size) {
    output.textContent = "Aplicá o descartá los cambios de la tabla para actualizar el conteo.";
    return;
  }
  if (!get("response").value || !get("treatment").value) {
    output.textContent = "Elegí la variable y el tratamiento para calcular el conteo.";
    return;
  }
  if (["row", "column"].includes(mode) && !special && !get("unit-column").value) {
    output.textContent = "Elegí la columna para contar las unidades experimentales.";
    return;
  }
  output.textContent = "Contando unidades experimentales…";
  unitPreviewTimer = setTimeout(async () => {
    try {
      const script = analysisScript(Number(get("response").value), false, true);
      const engine = await startR();
      if (version !== unitPreviewVersion) return;
      const value = await engine.evalR(script);
      let counts;
      try { counts = await value.toArray(); } finally { await engine.destroy(value); }
      if (version !== unitPreviewVersion) return;
      const [records, units, observations, hasSubsamples, excludedUnits, unknownUnit] = counts;
      const count = n => unitCountFormat.format(n);
      const unitLabel = method === "split" ? (units === 1 ? "parcela principal" : "parcelas principales")
        : (units === 1 ? "unidad experimental" : "unidades experimentales");
      const title = document.createElement("strong");
      title.textContent = count(units) + " " + unitLabel + " · " + count(records) + (records === 1 ? " registro válido" : " registros válidos");
      const notes = [];
      if (tableRows > records) notes.push(count(tableRows - records) + " registros incompletos excluidos; " + count(excludedUnits) + " unidades identificables excluidas por completo");
      if (unknownUnit) notes.push(count(unknownUnit) + " registros excluidos sin unidad verificable");
      if (special) notes.push(count(observations) + (method === "repeated" ? " combinaciones unidad × momento" : " combinaciones parcela × factor B"));
      if (hasSubsamples && !get("unit-aggregate").checked) notes.push("Hay submuestras: activá el promedio si corresponde");
      output.replaceChildren(title, ...(notes.length ? [document.createElement("br"), notes.join(" · ")] : []));
    } catch (error) {
      if (version === unitPreviewVersion) output.textContent = "No se pudo contar: " + error.message.replace(/^Error:\s*/, "");
    }
  }, 100);
}
get("form").addEventListener("change", event => {
  if (["response","treatment","block","stratum","method","factor","plot-id","unit-mode","unit-column","unit-aggregate"]
      .some(id => event.target === get(id))) scheduleUnitPreview();
});

let submuestrasTimer, submuestrasVersion=0, submuestrasCache=null;
function scheduleSubsampleReview() {
  clearTimeout(submuestrasTimer);
  const version=++submuestrasVersion, out=get("subsamples-review");
  const [y,a,b,f,estrato]=["response","treatment","block","factor","stratum"].map(id=>Number(get(id).value));
  const metodo=get("method").value;
  const necesitaSegundo=["factorial","split","repeated"].includes(metodo);
  const filtros=[a,...(b?[b]:[]),...(necesitaSegundo?[f]:[]),...(estrato?[estrato]:[])];
  const columnas=[y,...filtros];
  const valid=i=>Number.isInteger(i)&&i>0&&i<=tableColumns.length;
  out.hidden=true;
  if(!currentTable||taskBusy||sheetEdits.size||!columnas.every(valid)||new Set(columnas).size!==columnas.length)return;
  const key=JSON.stringify([tableRevision,metodo,...columnas]);
  const show=([cells,maxN])=>{
    if(version!==submuestrasVersion||cells<1)return;
    const fmt=n=>unitCountFormat.format(n);
    const partes=["tratamiento",...(b?["bloque"]:[]),
      ...(necesitaSegundo?[(metodo==="repeated"?"momento":"factor B")+" «"+tableColumns[f-1]+"»"]:[])];
    const grupo=partes.join(" × ")+(estrato?" dentro de cada nivel de «"+tableColumns[estrato-1]+"»":"");
    out.textContent=`Hay más de una fila con respuesta válida en ${fmt(cells)} ${cells===1?"celda":"celdas"} de ${grupo} (hasta ${fmt(maxN)} filas por celda). Pueden ser réplicas independientes o submuestras. Revisá la Unidad experimental; activá «Promediar las submuestras» solo para mediciones de la misma unidad y, si corresponde, del mismo momento o subparcela.`;
    out.hidden=false;
  };
  if(submuestrasCache?.key===key){show(submuestrasCache.counts);return;}
  submuestrasTimer=setTimeout(async()=>{
    try {
      const engine=await startR();
      if(version!==submuestrasVersion)return;
      const obj=await engine.evalR(`local({
        ${responseValidationR}
        y <- validar_respuesta(datos[[${y}]],names(datos)[${y}])
        grupo <- function(x) { z <- as.character(x); z[validar_blancos(z)] <- NA_character_; as.integer(factor(z)) }
        factores <- lapply(c(${filtros.join(",")}),function(i) grupo(datos[[i]]))
        ok <- Reduce(function(prev,x) prev & !is.na(x),factores,init=is.finite(y))
        celdas <- do.call(paste,c(lapply(factores,function(x) x[ok]),list(sep=":")))
        conteos <- table(celdas)
        c(sum(conteos>1L),max(c(0L,conteos)))
      })`);
      let counts;
      try{counts=await obj.toArray();}finally{await engine.destroy(obj);}
      if(version!==submuestrasVersion)return;
      submuestrasCache={key,counts};
      show(counts);
    } catch { /* La validación principal informa si la respuesta no es numérica. */ }
  },110);
}

const formatResult = new Intl.NumberFormat("es-AR", {maximumSignificantDigits: 5});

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
  const audits = new Map();
  for (const [type,level,...values] of records) {
    if(type==="consolidado"||type==="abbott")continue;
    if(type==="auditoria"){
      if(!audits.has(level))audits.set(level,[]);
      audits.get(level).push(values);
      continue;
    }
    if (!groups.has(level)) groups.set(level, {anova:[], mixto:[], prueba:[], supuesto:[], aviso:[], descriptivo:[], media:[], grafico:[], balance:[], atipico:[]});
    groups.get(level)[type]?.push(values);
  }
  const number = value => value && Number.isFinite(Number(value)) ? formatResult.format(value) : "—";
  const meanSD = (mean, sd) => number(mean) + " ± " + number(sd);
  const abbott=records.filter(row=>row[0]==="abbott");
  if(abbott.length){
    const table=resultTable(resultSchemas.abbott,abbott.map(row=>row.slice(1).map((n,i)=>
      resultNumeric.abbott.includes(i)?(n?number(n):"—"):n)));
    table.createCaption().textContent="Mortalidad observada y corregida (Abbott, 1925)";
    const wrap=document.createElement("div"); wrap.style.overflowX="auto";
    wrap.append(table);output.append(wrap,tableActions(table,"Abbott"));
  }
  const compact=records.filter(row=>row[0]==="consolidado");
  if(compact.length){
    const t=resultTable(["Variable","Análisis/estrato","Modelo","Transformación","Efecto principal","p","Normalidad","Homogeneidad"],
      compact.map(r=>[r[2],r[1],r[3],r[4],r[5],number(r[6]),r[7],r[8]]));
    t.createCaption().textContent="Resumen de variables respuesta";
    const wrap=document.createElement("div"); wrap.style.overflowX="auto"; wrap.append(t); output.append(wrap);
  }
  const auditCount = new Intl.NumberFormat("es-AR",{maximumFractionDigits:0});
  for(const [level,rows] of audits){
    const table=resultTable(["Indicador","Cantidad"],rows.map(([label,count])=>[label,auditCount.format(Number(count))]));
    table.createCaption().textContent=level;
    output.append(table);
  }
  let chartIndex = 0;
  for (const [level, group] of groups) {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = level;
    section.append(title);
    for(const [data,headers,caption] of [
      [group.balance, ["Nivel del diseño","Estado","Celda","Unidades"], "Balance de unidades por celda"],
      [group.atipico.map(r=>[r[0],r[1],number(r[2]),number(r[3])]), ["Diagnóstico","Filas de la tabla","Residuo","Umbral superado"], "Posibles valores atípicos (sin excluir)"]
    ]) {
      if(!data.length) continue;
      const detail=document.createElement("details"), summary=document.createElement("summary"), wrap=document.createElement("div");
      summary.textContent=caption; wrap.style.overflowX="auto"; wrap.append(resultTable(headers,data));
      detail.append(summary,wrap);section.append(detail);
    }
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
      const original = group.media.some(row => row[10] && Number.isFinite(Number(row[10])));
      const table = resultTable(["Tratamiento","n","Media",...(original ? ["En escala original (aprox.)"] : []),"DE","EE","IC inferior","IC superior","Letras"], group.media.map(
        ([name,mean,letters,,,,sd,se,lo,hi,back,n]) => [name,number(n),number(mean),...(original ? [number(back)] : []),number(sd),number(se),number(lo),number(hi),letters]
      ));
      const caption = table.createCaption();
      const descriptive = group.media[0][4] === "Medias descriptivas";
      caption.textContent = descriptive ? "Medias descriptivas" : group.media[0][4] + " · Letras de significancia";
      section.append(table,tableActions(table,level));
    }
    for (const [name,url] of group.grafico) {
      section.append(publicationFigure(name,url,++chartIndex));
    }
    output.append(section);
  }
}

async function evaluate(engine, script, installPosthoc = false, installPlots = false, signature = null, modelMeta = null, fromEditor = false) {
  if (installPosthoc && !(await engine.evalRBoolean('requireNamespace("agricolae", quietly = TRUE)'))) {
    get("status").textContent = "Preparando las pruebas de comparación de medias…";
    await engine.installPackages(["agricolae"]);
    if (!(await engine.evalRBoolean('requireNamespace("agricolae", quietly = TRUE)'))) throw new Error("No se pudo instalar agricolae. Podés ejecutar ANOVA y volver a intentar la comparación.");
  }
  let plotNotice;
  if (installPlots && get("svg-plots")?.checked) {
    try {
      if (!await engine.evalRBoolean('requireNamespace("ggplot2",quietly=TRUE) && (requireNamespace("svglite",quietly=TRUE) || isTRUE(capabilities("cairo")))')) {
        get("status").textContent = "Preparando los gráficos SVG opcionales…";
        await engine.installPackages(["ggplot2","svglite"]);
      }
    } catch (error) {
      plotNotice = "No se completó la instalación de paquetes SVG en WebR: " +
        String(error?.message || error).slice(0,280) +
        ". R intentará el SVG si dispone de un dispositivo compatible; se mantienen los PNG.";
    }
  }
  if (installPlots) get("status").textContent = "Calculando resultados y preparando gráficos…";
  const shelter = await new engine.Shelter();
  try {
    const capture = await shelter.captureR(script, {withAutoprint: true, captureGraphics: true});
    traceTago(signature!==null?"Análisis guiado":"Código R ejecutado",script,{meta:modelMeta});
    const lines = capture.output.map(item => typeof item.data === "string" ? item.data : "").filter(Boolean).join("\n").split(/\r?\n/);
    const records = [];
    lastOutput = lines.filter(line => {
      if (!line.startsWith("@@tagolab|")) return true;
      try { records.push(line.split("|").slice(1).map(decodeURIComponent)); }
      catch { return true; }
      return false;
    }).join("\n");
    const plotNotes = plotNotice ? [plotNotice] : [];
    if (plotNotice) records.unshift(["aviso","Gráficos",plotNotice]);
    for (const record of records.filter(row => row[0] === "grafico")) {
      const path = record[3];
      try {
        const svg = new TextDecoder().decode(await engine.FS.readFile(path));
        if (!svg.trim() || new DOMParser().parseFromString(svg,"image/svg+xml").documentElement?.localName !== "svg")
          throw new Error("archivo SVG vacío o dañado");
        record[3] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      } catch (error) {
        const note = "No se pudo leer el SVG «" + record[2] + "»: " +
          String(error?.message || error).slice(0,280) + ". Usá el PNG equivalente en Gráficos de R.";
        plotNotes.push(note);
        record.splice(0,record.length,"aviso",record[1],note);
      } finally {
        try { await engine.FS.unlink(path); } catch { /* Ya no existe o no es accesible. */ }
      }
    }
    if (plotNotes.length) lastOutput = [lastOutput,...plotNotes].filter(Boolean).join("\n");
    const statisticalRecords=records.filter(row=>row[0]!=="contexto");
    renderSummary(statisticalRecords);
    setResultDownloads(statisticalRecords);
    tagoResultSnapshot={revision:tableRevision,signature,editor:fromEditor&&signature===null?script:null};
    if(signature!==null) acceptTagoPlotResults(records,signature);
    get("results-empty").hidden = true;
    get("tables").hidden = !statisticalRecords.length;
    get("console").open = !statisticalRecords.length && !capture.images.length;
    get("output").textContent = lastOutput || "La ejecución terminó sin salida de texto.";
    get("graphics").hidden = !capture.images.length;
    const figures = capture.images.map((bitmap, index) => {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.setAttribute("aria-label", "Gráfico generado en R");
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      bitmap.close();
      const title = "Gráfico " + (index + 1);
      const png = canvas.toDataURL("image/png");
      const figure = document.createElement("figure");
      const open = document.createElement("a");
      open.href = png;
      open.title = "Ampliar " + title.toLowerCase();
      const image = new Image();
      image.alt = title + " generado en R";
      image.src = png;
      open.append(image);
      const caption = document.createElement("figcaption");
      const download = document.createElement("a");
      download.href = png;
      download.download = "grafico-R-" + (index + 1) + ".png";
      download.textContent = "PNG ↓";
      download.setAttribute("aria-label", "Descargar " + title.toLowerCase() + " en PNG");
      caption.append(title, download);
      figure.append(open, caption);
      return figure;
    });
    get("plot-feature").replaceChildren(...figures.slice(0,1));
    get("plots").replaceChildren(...figures.slice(1));
    get("more-plots").hidden = figures.length < 2;
    get("more-plots").open = false;
    get("plot-count").textContent = figures.length > 1 ? "(" + (figures.length - 1) + ")" : "";
  } finally {
    await shelter.purge();
  }
}

function buildGuidedScript(responses) {
  return [".tagolab_contextos <- list()\n.tagolab_fuente_graficos <- datos",...responses.map(response => analysisScript(response,responses.length > 1))].join("\n\n");
}
let lastGeneratedGuided=null;
function syncRCodeOrigin(){
  const editor=get("code"), status=get("code-origin");
  const manual=editor.value!==(lastGeneratedGuided??editor.defaultValue);
  status.classList.toggle("lab-warning",manual);
  status.textContent=manual?"Código R modificado manualmente. «Ejecutar código» usa este texto, no los selectores del análisis guiado."
    :lastGeneratedGuided?"Código generado por el análisis guiado; sin ediciones manuales."
      :"Editor de R: todavía no se generó código desde un análisis guiado.";
}
get("code").addEventListener("input",()=>{
  syncRCodeOrigin();
  syncTagoResultFreshness();
});
syncRCodeOrigin();

function selectedTagoResponses() {
  return [...new Set([get("response").value,...Array.from(get("batch").querySelectorAll(":checked"), input => input.value)])].map(Number);
}
const abbottColumns = {
  treatment:["tratamiento","insecticida","curasemilla"],
  reading:["lectura","dia","momento"],
  detail:["hora"],
  series:["serie","estadio","ensayo"],
  alive:["vivos","vivos confirmados"],
  dead:["muertos","muertos confirmados"],
  missing:["no encontrados","no encontrado","ausentes"]
};
function refreshAbbottColumns(preserve=false){
  const normalized = value=>value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("_"," ");
  for(const [field, aliases] of Object.entries(abbottColumns)){
    const select=get("abbott-"+field);
    const previous=preserve?select.selectedOptions[0]?.textContent:null;
    const optional=["detail","series","missing"].includes(field);
    select.replaceChildren(new Option(optional?"Sin columna":"Elegí una columna",""));
    tableColumns.forEach((name,i)=>select.add(new Option(name,String(i+1))));
    const match=aliases.map(a=>tableColumns.findIndex(name=>normalized(name)===a)).find(i=>i>=0);
    if(match!==undefined && field!=="series") select.value=String(match+1);
    if(field==="detail" && normalized(tableColumns[Number(get("abbott-reading").value)-1]??"")==="lectura")select.value="";
    if(previous!==null){const index=tableColumns.indexOf(previous);if(index>=0)select.value=String(index+1);}

  }
}
function signatureAbbott(){
  return JSON.stringify([...Object.keys(abbottColumns),"control"].map(name=>get("abbott-"+name).value.trim()));
}
let abbottTimer,abbottAttempt="";
function scheduleAbbott(){
  clearTimeout(abbottTimer);
  if(!get("abbott-panel").open||taskBusy||!currentTable||sheetEdits.size)return;
  abbottTimer=setTimeout(()=>executeAbbott(false),240);
}
for(const event of ["input","change"]) get("abbott-form").addEventListener(event,()=>{
  syncTagoResultFreshness();scheduleAbbott();
});
get("abbott-panel").addEventListener("toggle",scheduleAbbott);
get("abbott-form").onsubmit=event=>{event.preventDefault();executeAbbott(true);};
function executeAbbott(manual){
  if(taskBusy||!currentTable||sheetEdits.size||(!manual&&!get("abbott-panel").open))return;
  const selection=signatureAbbott();
  const [tr,lectura,detalle,serie,vivos,muertos,ausentes,testigo]=JSON.parse(selection);
  const required=[tr,lectura,vivos,muertos].map(Number);
  const chosen=[...required,...[detalle,serie,ausentes].filter(Boolean).map(Number)];
  if(!testigo||!chosen.every(i=>Number.isSafeInteger(i)&&i>=1&&i<=tableColumns.length)||new Set(chosen).size!==chosen.length){
    if(manual)get("status").textContent="Elegí columnas distintas para Abbott y escribí el nombre del testigo.";
    return;
  }
  const fingerprint=tableRevision+":"+selection;
  if(!manual&&abbottAttempt===fingerprint)return;
  abbottAttempt=fingerprint;
  task("Calculando la mortalidad de Abbott en R.",async engine=>{
    const response=await fetch(new URL("abbott.R?v=1",document.baseURI));
    if(!response.ok)throw new Error("No se pudo cargar el script R de Abbott.");
    const source=await response.text();
    const script="local({\n"+source+"\ntabla_abbott <- tagolab_abbott(datos,"+
      [tr,lectura,vivos,muertos,rString(testigo),Number(detalle),Number(serie),Number(ausentes)].join(",")+
      ")\ntagolab_emitir_abbott(tabla_abbott)\ntagolab_graficar_abbott(tabla_abbott)\n})";
    invalidateTagoPlot();
    get("code").value=script;
    syncRCodeOrigin();
    await evaluate(engine,script,false,false,null,["Análisis: mortalidad corregida de Abbott; testigo: "+testigo],true);
    tagoResultSnapshot.abbott=selection;
    syncTagoResultFreshness();
  });
};
get("form").onsubmit = event => {
  event.preventDefault();
  task("Ejecutando el análisis…", async engine => {
    if (sheetEdits.size) throw new Error("Aplicá o descartá los cambios pendientes antes de analizar.");
    const responses = selectedTagoResponses();
    get("status").textContent = "Validando datos y contando réplicas antes de ajustar…";
    await reviewModelInputs(engine,responses);
    invalidateTagoPlot();
    const script = buildGuidedScript(responses);
    lastGeneratedGuided=script;
    get("code").value = script;
    syncRCodeOrigin();
    if (get("method").value === "repeated" && !await engine.evalRBoolean('requireNamespace("nlme",quietly=TRUE)')) {
      get("status").textContent = "Preparando el paquete para modelos mixtos…";
      await engine.installPackages(["nlme"]);
    }
    await evaluate(engine, script, ["duncan","tukey","lsd","factorial"].includes(get("method").value), true, guidedTagoSignature(), describeGuidedTagoModel(responses));
  });
};
get("run-code").onclick = () => {
  if (sheetEdits.size) { get("status").textContent = "Aplicá o descartá los cambios de la tabla antes de ejecutar."; return; }
  return task("Ejecutando el código R…", async engine => {
    const script=get("code").value;
    let signature=null;
    try {
      if (currentTable && script===buildGuidedScript(selectedTagoResponses())) signature=guidedTagoSignature();
    } catch { /* El código manual no depende de la configuración guiada. */ }
    invalidateTagoPlot();
    await evaluate(engine,script,false,false,signature,signature!==null?describeGuidedTagoModel(selectedTagoResponses()):["Origen: editor manual; el modelo es el definido en este bloque de código."],true);
  });
};
get("image-example").onclick = () => {
  if (!imagePaths.some(path => /\.png$/i.test(path))) {
    get("image-status").textContent = "Adjuntá un archivo PNG para ejecutar este ejemplo.";
    return;
  }
  task("Abriendo la imagen en R…", async engine => {
    if (!await engine.evalRBoolean('requireNamespace("png", quietly=TRUE)')) {
      get("status").textContent = "Preparando el lector de imágenes PNG…";
      await engine.installPackages(["png"]);
      if (!await engine.evalRBoolean('requireNamespace("png", quietly=TRUE)')) {
        throw new Error("No se pudo preparar el lector PNG. Volvé a intentar.");
      }
    }
    invalidateTagoPlot();
    await evaluate(engine, get("image-code").textContent);
  });
};

function download(name, contents) {
  downloadBlob(name, new Blob([contents], {type:"text/plain;charset=utf-8"}));
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
get("download").onclick = () => {
  if(lastOutput&&!tagoResultStaleness())download("tagolab-resultados.txt",lastOutput);
};
function describeGuidedTagoModel(ids){
  const method=get("method").value;
  const label=id=>get(id).selectedOptions[0]?.textContent?.trim()||"sin elegir";
  const field=id=>tableColumns[Number(get(id).value)-1];
  const special=["split","repeated"].includes(method), block=field("block"), factor=field("factor"), treatment=field("treatment")||"Tratamiento";
  const unitMode=get("unit-mode").value;
  const unit=special?field("plot-id"):["row","column"].includes(unitMode)?field("unit-column"):undefined;
  const ag=!!unit&&(special||["row","column"].includes(unitMode))&&get("unit-aggregate").checked;
  const factors=({interaction:treatment+" × "+factor,additive:treatment+" + "+factor,time:factor,treatment})[get("fixed-effects").value]||treatment+" × "+factor;
  let rhs=[block,treatment].filter(Boolean).join(" + ");
  if(method==="factorial")rhs=[block,treatment+" × "+factor].filter(Boolean).join(" + ");
  if(method==="repeated")rhs=[block,factors,"intercepto aleatorio: "+unit+(block?" dentro de "+block:"")].filter(Boolean).join(" + ");
  if(method==="split")rhs=treatment+" × "+factor+" + Error("+(block?block+"/":"")+unit+")";
  if(method==="kruskal")rhs=treatment+" (Kruskal–Wallis)";
  if(method==="descriptive")rhs="estadística descriptiva, sin ajuste inferencial";
  return ["Fecha y hora de la sesión: "+new Date().toISOString(),
    "Diseño: "+label("method"),"Respuesta(s): "+ids.map(id=>tableColumns[id-1]).join(", "),
    "Estructura: respuesta ~ "+rhs,
    "Bloque: "+(block||"sin bloque"),"Unidad: "+(unit||label("unit-mode")),
    "Separar por: "+label("stratum"),"Promedio de submuestras: "+(ag?"sí":"no"),
    "Transformación: "+label("transform"),"α: "+get("alpha").value];
}

async function prepareCurrentTagoPlan(engine) {
  if (!currentTable) return null;
  const ids = selectedTagoResponses();
  if (!ids.length || ids.some(id=>!Number.isSafeInteger(id)||id<1||id>tableColumns.length)) return {note:"La configuración guiada actual está incompleta (falta la respuesta)."};
  if(tagoTrace.steps.some(step=>step.kind==="Análisis guiado"||step.kind==="Código R ejecutado"))
    return {note:"Se reproducen los análisis y gráficos que se ejecutaron. Los cambios guiados o visuales pendientes no se ejecutan automáticamente."};
  try {
    const script = buildGuidedScript(ids);
    for (const id of ids) {
      const value=await engine.evalR(analysisScript(id,ids.length>1,"preflight"));
      await engine.destroy(value);
    }
    const method=get("method").value;
    const meta=describeGuidedTagoModel(ids);
    return {code:script,meta,required:[...(["duncan","tukey","lsd","factorial"].includes(method)?["agricolae"]:[]),...(method==="repeated"?["nlme"]:[])]};
  } catch(error) { return {note:"No se añadió un ajuste nuevo con la configuración actual: "+error.message}; }
}
get("download-code").onclick = () => {
  if (sheetEdits.size) { get("status").textContent = "Aplicá o descartá los cambios pendientes antes de exportar el .R."; return; }
  task("Preparando el archivo para R de escritorio…", async engine => {
    if(!currentTable&&!tagoTrace.steps.length){
      const version=await engine.evalRString("R.version.string");
      download("tagolab-analisis.R","# TagoLab™ | Guion R en UTF-8\n# Exportado (UTC): "+new Date().toISOString()+"\n# R.version.string en la web: "+version+"\n# Editor sin análisis guiado ejecutado.\n"+get("code").value);
      return;
    }
    const plan=await prepareCurrentTagoPlan(engine);
    download("tagolab-analisis.R",await buildTagoRepro(engine,currentTable,get("code").value,plan));
  });
};
window.addEventListener("pagehide", event => {
  if (!event.persisted) previews.forEach(url => URL.revokeObjectURL(url));
});


(() => {
  const editor = get("sheet-preview");
  const button = get("sheet-fullscreen");
  const expandedClass = "lab-sheet-expanded";
  const isExpanded = () => document.fullscreenElement === editor || editor.classList.contains(expandedClass);
  const sync = () => {
    const expanded = isExpanded();
    button.setAttribute("aria-pressed", String(expanded));
    button.textContent = expanded ? "Salir de pantalla completa" : "Pantalla completa";
  };
  async function leave() {
    if (document.fullscreenElement === editor) {
      try { await document.exitFullscreen(); } catch { /* The browser may already be exiting. */ }
    }
    if (editor.classList.contains(expandedClass)) {
      editor.classList.remove(expandedClass);
      document.documentElement.classList.remove("lab-sheet-scroll-lock");
      editor.removeAttribute("role");
      editor.removeAttribute("aria-modal");
      editor.removeAttribute("aria-label");
    }
    sync();
    (editor.open ? button : editor.querySelector("summary")).focus({preventScroll: true});
  }
  button.addEventListener("click", async () => {
    if (isExpanded()) { await leave(); return; }
    if (document.fullscreenEnabled && editor.requestFullscreen) {
      try { await editor.requestFullscreen(); sync(); return; }
      catch { /* The expanded editor also works in browsers that block fullscreen. */ }
    }
    editor.classList.add(expandedClass);
    document.documentElement.classList.add("lab-sheet-scroll-lock");
    editor.setAttribute("role", "dialog");
    editor.setAttribute("aria-modal", "true");
    editor.setAttribute("aria-label", "Editor de tabla");
    sync();
    button.focus({preventScroll: true});
  });
  document.addEventListener("fullscreenchange", sync);
  editor.addEventListener("toggle", () => {
    if (!editor.open && isExpanded()) void leave();
  });
  document.addEventListener("keydown", event => {
    if (!editor.classList.contains(expandedClass)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      void leave();
    } else if (event.key === "Tab") {
      const entries = [...editor.querySelectorAll("summary, button, input, select, textarea, a[href], [tabindex]")].filter(
        node => !node.disabled && node.tabIndex >= 0 && node.getClientRects().length
      );
      if (!entries.length) return;
      const current = document.activeElement;
      const first = entries[0], last = entries[entries.length - 1];
      if (!editor.contains(current) || (event.shiftKey ? current === first : current === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  });
})();
