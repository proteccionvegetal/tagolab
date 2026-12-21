"use strict";
const form = document.querySelector("#abbott-form");
const input = document.querySelector("#abbott-input");
const output = document.querySelector("#abbott-results");
const chart = document.querySelector("#abbott-chart");
const pngButton = document.querySelector("#abbott-png");
const statusLine = document.querySelector("#abbott-status");
const format = new Intl.NumberFormat("es-AR", {maximumFractionDigits: 2});
const titles = ["Lectura", "Tratamiento", "Muertos", "Vivos", "Evaluados",
                "Mortalidad (%)", "Testigo (%)", "Abbott (%)", "Estado"];

form.elements.file.addEventListener("change", async () => {
 const file = form.elements.file.files[0];
 if (!file) return;
 try {
  if (file.size > 4 * 1024 * 1024) throw new Error("El archivo supera 4 MiB.");
  input.value = await file.text();
  statusLine.textContent = file.name + " listo para calcular.";
 } catch (error) {
  input.value = "";
  statusLine.textContent = error.message;
 }
});

document.querySelector("#abbott-example").onclick = () => {
 form.elements.file.value = "";
 form.elements.control.value = "Testigo";
 form.elements.separator.value = "semicolon";
 input.value = ["lectura;tratamiento;muertos;vivos",
  "24 h;Testigo;2;18", "24 h;Tratamiento A;10;10", "24 h;Tratamiento B;6;14",
  "48 h;Testigo;3;17", "48 h;Tratamiento A;15;5", "48 h;Tratamiento B;11;9"].join("\n");
 statusLine.textContent = "Ejemplo simulado cargado.";
};

function download(name, url) {
 const link = document.createElement("a");
 link.href = url;
 link.download = name;
 link.click();
}
function csvCell(value, isText) {
 const safe = isText && /^\s*[=+\-@]/.test(value) ? "'" + value : value;
 return '"' + safe.replace(/"/g, '""') + '"';
}
function present(result) {
 const table = document.createElement("table");
 const head = table.createTHead().insertRow();
 for (const title of titles) {
  const cell = document.createElement("th");
  cell.scope = "col";
  cell.textContent = title;
  head.append(cell);
 }
 const body = table.createTBody();
 for (const row of result.Rows) {
  const tr = body.insertRow();
  row.forEach((value, index) => {
   tr.insertCell().textContent = value === "" ? "—" :
     index >= 2 && index <= 7 ? format.format(Number(value)) : value;
  });
 }
 document.querySelector("#abbott-table").replaceChildren(table);
 document.querySelector("#abbott-figure").hidden = pngButton.hidden = !result.Plot;
 if (result.Plot) chart.src = result.Plot;
 else chart.removeAttribute("src");
 pngButton.onclick = () => download("Abbott-mortalidad.png", result.Plot);
 document.querySelector("#abbott-csv").onclick = () => {
  const csv = [titles, ...result.Rows].map(row =>
   row.map((value, index) => csvCell(value, index < 2 || index === 8)).join(",")
  ).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], {type:"text/csv;charset=utf-8"}));
  download("Abbott-mortalidad.csv", url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
 };
 output.hidden = false;
 const unresolved = result.Rows.filter(row => row[7] === "" && row[8] !== "Testigo").length;
 statusLine.textContent = unresolved
  ? unresolved + " resultados sin corrección. Revisá la columna Estado."
  : "Cálculo en R finalizado.";
 output.scrollIntoView({block:"start"});
}
form.addEventListener("submit", async event => {
 event.preventDefault();
 const button = form.querySelector('[type="submit"]');
 output.hidden = true;
 button.disabled = true;
 statusLine.textContent = "Calculando en R…";
 try {
  if (!input.value.trim()) throw new Error("Cargá una tabla o usá el ejemplo.");
  const response = await fetch("api/abbott", {
   method: "POST", headers: {"Content-Type":"application/json"},
   body: JSON.stringify({Csv:input.value, Control:form.elements.control.value.trim(),
                        Separator:form.elements.separator.value})
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.Error || "R no pudo calcular la corrección.");
  present(result);
 } catch (error) {
  statusLine.textContent = error.message;
 } finally {
  button.disabled = false;
 }
});
