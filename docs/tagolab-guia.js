"use strict";

(() => {
  const $ = id => document.getElementById("lab-"+id);
  if(! $("form") || typeof guidedTagoSignature!=="function")return;

  const steps=[
    ["Datos","Cargar y validar datos","La tabla reúne tus observaciones. Revisá encabezados, separador y decimal. NA es un dato faltante; 0 es un valor. El respaldo local conserva la última tabla aplicada.","Confundir un cero con un faltante o importar números como texto cambia qué registros entran en el análisis."],
    ["Diseño","Unidad experimental y diseño","La unidad es lo que recibió el tratamiento. Factor A es el tratamiento; B es una segunda condición o un momento. Un bloque agrupa unidades comparables. En parcelas divididas y medidas repetidas identificá la parcela principal o la unidad medida.","Diez plantas de una misma fila no son diez réplicas si el tratamiento se asignó a la fila. Si corresponde, promediá dentro de cada unidad y condición, no entre unidades."],
    ["Chequeo","Opciones avanzadas y chequeo previo","La transformación cambia la escala del modelo; α es el umbral que fijás antes de ver los resultados. Confirmá tus elecciones en «Antes de ejecutar».","La transformación debe tener sentido para la variable y su rango. Un cero no se elimina automáticamente, y un p bajo no mide el tamaño del efecto."],
    ["Resultados","Ejecutar en R y leer resultados","Revisá cuántas observaciones y unidades se analizaron, y los diagnósticos de residuos. Si hay un post hoc válido, las letras (CLD) resumen sus comparaciones. TXT guarda la salida; CSV las tablas; .R permite reproducir el trabajo.","Un p alto no demuestra igualdad. Mirá también las medias, la incertidumbre y si el modelo respetó el diseño."],
    ["Gráfico","Personalizar el gráfico y exportar","Tipo de gráfico, leyenda, paleta y texto cambian la presentación, no el modelo. Los controles atenuados no aplican a ese tipo. SVG es vectorial; si falta soporte, usá PNG.","No mezcles letras o barras de error de otro ajuste. La vista previa del código y el .R conservan el último gráfico generado."]
  ];
  const nextStep=[
    "Cargá el archivo, revisá que encabezados y valores queden en su propia columna y guardá las ediciones con «Aplicar cambios». Si importás CSV y queda todo en una columna, cambiá el separador.",
    "Elegí primero la respuesta y el tratamiento. Después indicá dónde se asignó el tratamiento. Si se asignó a la fila, elegí fila como unidad y verificá el conteo. Promediá solo mediciones de esa unidad y condición cuando el diseño lo requiera.",
    "Revisá el dominio y la unidad de medida antes de transformar. Si un valor está fuera del rango, contrastalo con tu planilla y elegí una escala adecuada; no lo elimines solo para ejecutar.",
    "Tocá «Ejecutar en R». Leé primero las filas analizadas y excluidas; después mirá las medias, su incertidumbre y los gráficos de residuos. Guardá el script si necesitás repetir el análisis.",
    "Elegí un gráfico que responda a tu pregunta y revisá el subtítulo de las barras de error. Si cambiaste datos o diseño, repetí el análisis antes de regenerar. Descargá SVG para edición vectorial o PNG si no está disponible."
  ];
  const focusHelp={
    file:"CSV y Excel: cargá una fila de encabezados únicos y una fila por observación.",
    format:"Separador y decimal: una coma decimal no es lo mismo que la coma que separa columnas.",
    "sheet-preview":"Editor de tabla: aplicá los cambios para que entren en el análisis. Tu archivo original no se modifica.",
    "backup-restore":"Respaldo: recupera la última tabla aplicada en este navegador, no los resultados.",
    response:"Respuesta: es lo que mediste, por ejemplo peso seco. Para estas pruebas debe ser numérica.",
    treatment:"Tratamiento (factor A): identifica qué condición le asignaste a cada unidad.",
    block:"Bloque: agrupa unidades comparables (por ejemplo, dentro del mismo invernadero). No lo confundas con el ID individual.",
    factor:"Factor B: segunda condición probada o momento de medición si seguís la misma unidad.",
    "plot-id":"ID de parcela o unidad: le dice a R qué observaciones pertenecen a la misma parcela o individuo.",
    "unit-mode":"Unidad experimental: lo que recibió la asignación del tratamiento, no necesariamente cada medición.",
    "unit-column":"Columna de unidad: ayuda a reunir registros que comparten una asignación.",
    "unit-aggregate":"Promediar: sirve para submuestras de una misma unidad, no para borrar réplicas independientes.",
    method:"Diseño: elegilo según cómo se asignaron los tratamientos y cómo se tomaron las mediciones.",
    transform:"Transformación: raíz(x + 0,5) admite x ≥ −0,5; log(x + 1), x > −1; arcoseno requiere proporciones 0–1 o porcentajes 0–100. Todas admiten cero.",
    alpha:"Alfa: umbral para la prueba. Elegilo antes de mirar los datos; no lo ajustes para obtener significancia.",
    stratum:"Separar por: ejecuta un análisis por nivel. No es equivalente a probar una interacción.",
    run:"Ejecutar en R ajusta el modelo guiado con la tabla aplicada y la configuración de arriba.",
    "download-code":"El .R conserva el análisis ejecutado, los datos y el código del último gráfico generado.",
    "download-csv":"El CSV contiene tablas estructuradas. Podés elegir separador y decimal de exportación.",
    "download":"El TXT guarda la salida de R, incluidos avisos y supuestos.",
    "plot-type":"Elegí según lo que querés mirar: comparación, distribución, relación, evolución o composición.",
    "plot-error":"Barras: EE, DE e intervalo de confianza comunican cosas distintas. Revisá qué dice la figura.",
    "plot-letters":"Las letras solo corresponden a comparaciones post hoc compatibles. Compartir letra no prueba igualdad.",
    "plot-legend":"La leyenda identifica series o categorías cuando el gráfico las necesita.",
    "plot-order":"El orden de categorías cambia la presentación, no la asignación del tratamiento.",
    "plot-text-scale":"El tamaño del texto también queda guardado en el código del gráfico.",
    "plot-fit":"La tendencia de un gráfico XY es descriptiva; no reemplaza la prueba del modelo.",
    "plot-svg":"SVG se puede ampliar sin pixelar. Si WebR no tiene soporte, el PNG queda disponible."
  };
  const marks={wait:"…",attention:"!",success:"✓",teach:"?"};
  const phase={wait:"Analizando",attention:"Por revisar",success:"¡Ahora sí!",teach:"Explicando"};
  const domains={sqrt:"La raíz de x + 0,5 admite x ≥ −0,5.",log:"El logaritmo de x + 1 requiere x > −1.",asin:"La proporción debe estar entre 0 y 1.",percent:"El porcentaje debe estar entre 0 y 100."};
  const mk=(step,tone,label,text,action="")=>({step,tone,label,text,action});
  function assess(s){
    if(!s.hasTable)return s.busy?mk(1,"wait","Revisando la tabla","Estoy esperando la lectura de los datos y la validación de los encabezados."):
      mk(1,"attention","Primero, cargá tu tabla",s.analysisError||"Elegí un CSV, un Excel o recuperá tu respaldo local.","data");
    if(s.busy){
      const step=s.plotBusy?5:s.activeStep;
      return mk(step,"wait",s.plotBusy?"Preparando el gráfico":"Trabajando en R","Esperá a que termine la operación. No cambié tu tabla ni tus elecciones desde la guía.");
    }
    if(s.dirtySheet)return mk(1,"attention","Hay cambios sin aplicar","Aplicá o descartá las ediciones antes de ejecutar. Así R usa la versión correcta.","data");
    if(s.loadedJustNow)return mk(1,"success","¡Tabla cargada!","Ya podés revisar la tabla y elegir a qué unidad se asignó cada tratamiento.","setup");
    if(s.setupMessage){
      const advanced=/^Revisá α|Kruskal–Wallis no admite/i.test(s.setupMessage);
      return mk(advanced?3:2,"attention",advanced?"Revisá las opciones":"Revisá el diseño",s.setupMessage,advanced?"advanced":"setup");
    }
    if(s.subsampleMessage)return mk(2,"attention","Revisá tu unidad",s.subsampleMessage,"setup");
    if(s.domainWaiting)return mk(3,"wait","Comprobando la transformación","Reviso los datos que entrarían al modelo, después de agrupar si corresponde.");
    if(s.domain?.bad>0)return mk(3,"attention","Hay datos fuera del rango",`${s.domain.bad} ${s.domain.bad===1?"valor preparado queda":"valores preparados quedan"} fuera del dominio. ${domains[s.transform]} Revisá la escala; no borres valores solo para que corra.`,"advanced");
    if(s.analysis==="error")return mk(4,"attention","El análisis necesita revisión",s.analysisError||"No quedó un ajuste válido. Revisá los avisos antes de volver a ejecutar.","result");
    if(s.analysis==="stale")return mk(4,"attention","Cambió el análisis","La tabla o la configuración cambió. Ejecutá de nuevo para que el informe y el gráfico correspondan a los datos vigentes.","run");
    if(s.analysis==="ok"){
      if(s.plot==="error")return mk(5,"attention","No se actualizó el gráfico",s.plotHint||"Revisá el tipo y las variables. Si hay una imagen anterior, no refleja esos cambios.","plot");
      if(s.plot==="stale")return mk(5,"attention","Hay un gráfico pendiente",s.plotHint||"Si no se actualiza solo, tocá «Generar gráfico». El .R conserva el último gráfico generado.","plot");
      if(s.plot==="ok")return mk(5,"success","¡Gráfico listo!",s.plotHint||"Podés descargar la figura. Estos ajustes visuales no cambiaron el modelo.","plot");
      return mk(4,s.analysisError?"attention":"success",s.analysisError?"Hay resultados parciales":"¡Análisis listo!",s.analysisError||"Revisá el n analizado, los supuestos y las comparaciones antes de interpretar.","result");
    }
    if(s.transform&&s.domain&&(s.domain.zero||s.domain.negative)){
      const d=s.domain;
      return mk(3,"teach","La transformación admite estos datos",`Encontré ${d.zero} ceros y ${d.negative} valores negativos en los datos preparados. Están dentro del rango. ${domains[s.transform]} Confirmá si la escala responde a tu pregunta.`,"advanced");
    }
    if(s.transform)return mk(3,"teach","Revisá el rango antes de ejecutar",`${domains[s.transform]} Un cero por sí solo no invalida ninguna de estas transformaciones.`,"advanced");
    return mk(4,"teach","Listo para ejecutar","Contrastá «Antes de ejecutar» con tu ensayo. Después, leé los diagnósticos junto con las medias y su variación.","run");
  }

  const actorMarkup=`<span class="tago-actor-scene" aria-hidden="true">
    <span class="tago-actor">
      <span class="tago-actor-render"><span class="tago-floor-contact" aria-hidden="true"></span><img class="tago-render-natural" alt="" decoding="async"><canvas class="tago-blender-figure" aria-hidden="true"></canvas></span>
      <span class="tago-living-signal"><i></i><i></i><i></i></span>
<svg class="tago-actor-body" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 224" aria-hidden="true" focusable="false">
<defs><linearGradient id="tago-rig-vest" x2="1" y2=".3"><stop stop-color="#4f593a"/><stop offset=".47" stop-color="#76805a"/><stop offset="1" stop-color="#465135"/></linearGradient><linearGradient id="tago-rig-shirt" x2="1" y2=".1"><stop stop-color="#a78c5c"/><stop offset=".54" stop-color="#ddc396"/><stop offset="1" stop-color="#a4895c"/></linearGradient><linearGradient id="tago-rig-pants" x2="1" y2="1"><stop stop-color="#586044"/><stop offset="1" stop-color="#30382c"/></linearGradient><linearGradient id="tago-rig-skin" x2=".8" y2="1"><stop stop-color="#d49c73"/><stop offset="1" stop-color="#a96d50"/></linearGradient><radialGradient id="tago-ground-shadow"><stop stop-color="#122820" stop-opacity=".48"/><stop offset="1" stop-color="#122820" stop-opacity="0"/></radialGradient></defs>
<ellipse class="tago-rig-shadow" cx="70" cy="218" rx="49" ry="5.8" fill="url(#tago-ground-shadow)"/>
<g class="tago-rig-legs" stroke="#283127" stroke-width="1.1" stroke-linejoin="round"><path d="M45 130 95 130 98 149 96 184 92 209 77 209 72 176 70 155 66 176 62 209 46 209 42 178 42 146Z" fill="url(#tago-rig-pants)"/><path d="M43 146q9 2 16-10m37 11q-7 1-16-11m-38 29 14-1m26 0 15 2m-51 27 11 2m24-2 12-2m-23-34 2-17" fill="none" stroke="#a0a683" stroke-opacity=".46"/><path d="m43 163 15 1-1 14-12 1zm39 1 14 1-2 14-12-1z" fill="#444e37"/><path d="M45 203q7 5 17 0l.8 10q0 4-3 5H32q-3-3-.5-5q5-4 13-5zm32 0q7 4 15 0l1 5q11 2 15 6q1 3-3 4H79q-3-.5-3-4z" fill="#48382d" stroke="#312820"/><path d="M33 216h27m20 0h26m-66-5 15-1m30 0 14 1m-57 2 12-1m32 0 12 1" fill="none" stroke="#af9876" stroke-opacity=".7"/></g>
<g class="tago-rig-upper">
<path d="M61 58q8 6 18 0v13l-9 8-9-8z" stroke="#925c44" stroke-width="1.2" fill="url(#tago-rig-skin)"/><path d="M58 67q12 7 24 0l17 3-2 65q-12 9-27 7-22 1-28-9l-1-62z" stroke="#4a4930" stroke-width="1.3" fill="url(#tago-rig-shirt)"/><path d="m43 72 13-6 8 18 2 52q-14 4-25-3l-2-52zm53 0-12-6-9 18-1 52q15 4 25-3l2-53z" stroke="#39452e" stroke-width="1.3" fill="url(#tago-rig-vest)"/><path d="m59 64 11 10-8 8-6-14zm22 0L70 74l8 8 6-14z" stroke="#9f855a" stroke-width="1.1" fill="#d9bd8d"/><path d="M45 86q6 2 13 3l2 22-15-1zm37 3q9-1 14-3l-1 24-15 1zm-38 29 17-1 1 14-16 1zm35-1 16 1-1 14-16-1z" fill="#505d3e" stroke="#34432d" stroke-width=".85"/><path d="M45 90q6 2 13 3m24 0q9-1 14-3m-52 31 17-1m18 0 16 1m-26-42v54m-27 5q29 6 55 0" fill="none" stroke="#b4ab79" stroke-width=".8" stroke-opacity=".7"/><g fill="#4e4736"><circle cx="70" cy="91" r="1.3"/><circle cx="70" cy="108" r="1.3"/><circle cx="70" cy="125" r="1.3"/></g>
<g class="tago-rig-arm tago-rig-arm-left" stroke="#76603f" stroke-width="1.3" stroke-linejoin="round"><path d="M43 70Q31 69 24 79l-6 25 2 4 14 1 3-7 8-17z" fill="url(#tago-rig-shirt)"/><g class="tago-rig-elbow tago-rig-elbow-left"><g class="tago-rig-wrist tago-rig-wrist-left"><path d="M24 124q-5 4-4 11l4 7q2 2 4 0 2 2 4-1 3 0 3-3l-2-9-3-6z" fill="url(#tago-rig-skin)" stroke="#8a533d"/></g><path d="m18 104 19-2-3 27-14-1z" fill="url(#tago-rig-shirt)"/><path d="m20 122 15 .7-.5 7-15-1z" fill="#b59766"/><path d="m23 111 7 1m-6 20 .5 5m4-6 1 7" fill="none" stroke-opacity=".62"/></g></g>
<g class="tago-rig-arm tago-rig-arm-right" stroke="#76603f" stroke-width="1.3" stroke-linejoin="round"><path d="M97 70q13-2 20 9l6 25-2 5-14 1-3-8-9-17z" fill="url(#tago-rig-shirt)"/><g class="tago-rig-elbow tago-rig-elbow-right"><g class="tago-rig-wrist tago-rig-wrist-right"><path d="M110 123q-1 3-4 7l-.5 8q1 3 3 2 2 3 5 1 3 1 5-4l1-7-3-6z" fill="url(#tago-rig-skin)" stroke="#8a533d"/></g><path d="m104 102 19 2-2 24-14 1z" fill="url(#tago-rig-shirt)"/><path d="m106 122 15-.7-.5 7-15 1z" fill="#b59766"/><path d="m117 111-8 1m0 20-1 5m5-5-1 6" fill="none" stroke-opacity=".62"/></g></g>
</g></svg>
      <span class="tago-actor-head tago-actor-photo">
        <svg viewBox="0 0 48 57" class="tago-actor-head-fallback"><path d="M8 22C7 9 14 4 25 4s17 6 16 19l-2 15c-2 8-8 14-15 15-8-1-15-8-16-16z" fill="#c99168"/><path d="M6 22C5 9 12 3 24 3c11 0 19 6 19 19-11-5-25-5-37 0z" fill="#a48759"/><path d="M9 24c9-4 20-4 30 0" fill="none" stroke="#6c573e" stroke-width="2" stroke-linecap="round"/><path d="M9 39c5 8 9 13 15 14 7-2 12-7 15-14-5 1-9 2-15 2s-10-1-15-2z" fill="#6d6758"/><g class="tago-rig-brows" fill="none" stroke="#604536" stroke-width="1.1" stroke-linecap="round"><path d="M14 25q3-1 6 0m9 0q3-1 6 0"/></g><g class="tago-rig-eye-pose"><g class="tago-rig-eyes" fill="#27221b"><ellipse cx="17" cy="29" rx="1.9" ry="2.05"/><ellipse cx="32" cy="29" rx="1.9" ry="2.05"/></g></g><path class="tago-rig-smile" d="M18 41q6 6 13 0" fill="none" stroke="#fff8e7" stroke-width="1.8" stroke-linecap="round"/><g class="tago-rig-mouth"><ellipse cx="24.5" cy="42.2" rx="5.3" ry="3.3" fill="#442724"/><path d="M21 44q3.3 1.5 7 0" fill="none" stroke="#c38873" stroke-width="1.25" stroke-linecap="round"/></g></svg>
      </span>
    </span>
  </span>`;
  const boot=document.getElementById("tago-guide-boot");
  const bootOpen=!!boot?.querySelector("details")?.open;
  const bootFocused=!!boot?.contains(document.activeElement);
  const home=document.createComment("Tago · inicio");
  const box=document.createElement("aside");
  box.className="tago-guide";box.dataset.art="symbol";box.dataset.open="false";
  box.setAttribute("aria-label","Tago, guía de TagoLab");
  box.innerHTML=`
    <div class="tago-guide-balloon" id="tago-guide-panel" hidden>
    <section class="tago-guide-card" aria-labelledby="tago-guide-title">
      <header class="tago-guide-header"><div class="tago-guide-headcopy"><h2 id="tago-guide-title">Tago</h2><p>Tu guía de análisis</p></div>
        <button type="button" class="tago-guide-icon-btn" data-tago-guide="sound" aria-pressed="false" aria-label="Activar sonidos de Tago" title="Activar sonidos de Tago" hidden><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 8h4l4-3v10l-4-3H3zM14 8l4 4m0-4-4 4"/></svg></button>
        <button type="button" class="tago-guide-icon-btn" data-tago-guide="motion" aria-pressed="false" aria-label="Pausar animaciones" title="Pausar animaciones"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M7 5v10m6-10v10"/></svg></button>
        <button type="button" class="tago-guide-icon-btn" data-tago-guide="side" aria-label="Cambiar de esquina" title="Cambiar de esquina"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M2.5 6h14m-4-3.5L16.5 6l-4 3.5M17.5 14h-14m4-3.5L3.5 14l4 3.5"/></svg></button>
        <button type="button" class="tago-guide-icon-btn" data-tago-guide="close" aria-label="Plegar guía" title="Plegar guía"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 10h10"/></svg></button>
      </header>
      <div class="tago-guide-inner">
        <nav class="tago-guide-steps" aria-label="Etapas guiadas">${steps.map((s,i)=>`<button class="tago-guide-step" type="button" data-step="${i+1}" aria-label="Etapa ${i+1}: ${s[1]}">${i+1} ${s[0]}</button>`).join("")}</nav>
        <div class="tago-guide-current" role="status" aria-live="polite"><strong data-tago-guide="state-label"></strong><p data-tago-guide="state-text"></p></div>
        <p class="tago-guide-aside" data-tago-guide="actor-aside" hidden></p>
        <div class="tago-guide-voice" role="group" aria-label="Voz y sonidos de Tago">
          <div class="tago-guide-voice-actions">
            <button type="button" data-tago-guide="speak">Hablar ahora</button>
            <button type="button" data-tago-guide="stop" disabled>Detener voz</button>
          </div>
          <label><input type="checkbox" data-tago-guide="auto-voice"> Hablar automáticamente, incluso con la guía cerrada</label>
          <span class="tago-guide-voice-status" data-tago-guide="voice-status" role="status"></span>
        </div>
        <details class="tago-guide-lesson" open><summary id="tago-guide-lesson-title"></summary><dl><dt>Qué es y para qué sirve</dt><dd data-tago-guide="lesson-what"></dd><dt>Por qué importa</dt><dd data-tago-guide="lesson-why"></dd><dt>Qué hacer ahora</dt><dd data-tago-guide="lesson-next"></dd></dl></details>
        <div class="tago-guide-focus" data-tago-guide="focus" hidden><b>En el campo que estás usando</b><p data-tago-guide="focus-text"></p></div>
        <div class="tago-guide-footer"><button type="button" class="tago-guide-action" data-tago-guide="action"></button><button type="button" class="tago-guide-follow" data-tago-guide="follow" hidden>Seguir mi progreso</button></div>
        <details class="tago-guide-notebook" data-tago-guide="notebook">
          <summary><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5zm0 4H3m2 3H3m2 3H3m5-6h4m-4 3h5m-5 3h3"/></svg> Libreta de Tago <span data-tago-guide="note-count">0</span></summary>
          <p>Pasos de esta sesión, sin copiar datos de tu tabla.</p>
          <ol data-tago-guide="note-list"><li>Todavía no hay acciones anotadas.</li></ol>
        </details>
        <a class="tago-guide-reference" href="https://proteccionvegetal.github.io/lemarscience.github.io/proteccion-vegetal/terapeutica-vegetal.html" target="_blank" rel="noopener">Personaje de la portada de Terapéutica Vegetal</a>
      </div>
    </section></div>
    <div class="tago-guide-stage">
      <button type="button" class="tago-guide-icon-btn tago-guide-external-sound" data-tago-guide="sound-quick" aria-pressed="false" aria-label="Silenciar a Tago" title="Silenciar a Tago" hidden><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 8h4l4-3v10l-4-3H3zM14 7q3 3 0 6m2-8q5 5 0 10"/></svg></button>
      <button type="button" class="tago-guide-icon-btn tago-guide-external-voice" data-tago-guide="voice-quick" aria-label="Hablar ahora" title="Hablar ahora" hidden><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 4l10 6-10 6z"/></svg></button>
      <span class="tago-guide-mini-speech tago-guide-hint" data-tago-guide="dock-hint" aria-hidden="true">Primero, cargá tu tabla</span>
      <span class="tago-guide-mini-speech" data-tago-guide="mini-speech" aria-hidden="true" hidden></span>
      <button type="button" class="tago-guide-launch" data-tago-guide="launch" aria-expanded="false" aria-controls="tago-guide-panel" aria-label="Abrir la guía de Tago">${actorMarkup}<span class="tago-guide-name"><i data-tago-guide="mark" aria-hidden="true">?</i> Tago <span class="tago-guide-chevron" aria-hidden="true">⌃</span></span></button>
    </div>`;
  if(boot){boot.replaceWith(home,box);}else document.body.append(home,box);

  const el=id=>box.querySelector(`[data-tago-guide="${id}"]`);
  const panel=box.querySelector("#tago-guide-panel");
  const lessonTitle=box.querySelector("#tago-guide-lesson-title");
  const sameText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  let chosen=null, lastFocus="", activeStep=1, frame=0, reveal=false, attempt=null, priorTable=false, loadedUntil=0;
  let checkKey="", checkValue=null, checkTimer=0, checkRevision=0, checkPending=false;
  const actor=box.querySelector(".tago-actor");
  const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=false, gestureTimer=0, dialogTimer=0, gestureVersion=0;
  let lastMood="", lastCelebratedGraph="", lastCelebratedRun="";
  let noteTimer=0, lastTableRevision=0, notes=[];
  const audio=typeof tagoAudio==="undefined"?null:tagoAudio;
  const muteKey="tagolab-tago-silenciado";
  let soundWanted=true,soundPending=false;
  try{soundWanted=localStorage.getItem(muteKey)!=="si";}catch{}
  const voiceKey="tagolab-tago-voz-automatica";
  let autoVoice=true, voiceState="idle", autoTimer=0, dialogueKey="", lastSpokenKey="", canAutoSpeak=false;
  try{autoVoice=localStorage.getItem(voiceKey)!=="no";}catch{}
  let lastAutoAt=-Infinity, welcomed=false, manualSpeech=false, readySince=0, nudged=false;
  const signing=new Intl.NumberFormat("es-AR",{maximumSignificantDigits:3});
  const voice=typeof createTagoVoice==="function"?createTagoVoice(state=>{
    voiceState=state;
    box.dataset.speaking=String(state==="speaking");
    syncVoice();
  }, beat=>{box.dataset.voiceBeat=beat;}):null;
  function syncVoice(){
    el("speak").disabled=!voice?.supported||!soundWanted;
    el("stop").disabled=!voice?.active;
    el("auto-voice").checked=autoVoice;
    el("auto-voice").disabled=!voice?.supported||!soundWanted;
    const message=!voice?.supported?"Este navegador no ofrece lectura en voz alta.":!soundWanted?"Sonido y voz silenciados.":
      voiceState==="speaking"?"Tago está leyendo.":voiceState==="pending"?"Preparando la voz…":
      voiceState==="error"?"No se pudo iniciar la voz. Tocá «Hablar ahora» o revisá las voces de español del dispositivo.":"Algunas frases de la guía usan la voz sintetizada de Tago. Para los textos variables, se usa la voz del dispositivo.";
    sameText(el("voice-status"),message);
    sameText(el("speak"),voice?.active?"Repetir lectura":"Hablar ahora");
    const quick=el("voice-quick");
    quick.hidden=!voice?.supported;
    quick.disabled=!soundWanted;
    const action=voice?.active?"Detener voz":"Hablar ahora";
    quick.title=action;quick.setAttribute("aria-label",action);
    quick.querySelector("path").setAttribute("d",voice?.active?"M6 6h8v8H6z":"M5 4l10 6-10 6z");
  }
  function cancelSpeech(){clearTimeout(autoTimer);voice?.stop();}
  function speakDialogue(state,full){
    if(!state||!soundWanted||!voice?.supported||document.hidden)return;
    const lesson=steps[state.step-1];
    lastSpokenKey=dialogueKey;manualSpeech=full;
    voice.play([state.label,state.text,...(full?[lastFocus,lesson[2],lesson[3],nextStep[state.step-1]]:[])].filter(Boolean).join(" "));
  }
  function canTalk(){
    return autoVoice&&canAutoSpeak&&soundWanted&&voice?.supported&&!box.hidden&&!document.hidden&&
      (document.querySelector(".tagolab-intro")?.hidden!==false);
  }
  function sayShort(words){
    if(!canTalk()||!words)return;
    manualSpeech=false;lastAutoAt=Date.now();
    voiceLine(words.length>145?words.slice(0,142).replace(/\s+\S*$/,"")+"…":words, true);
    voice.play(words);
  }
  function readResult(){
    if(typeof lastResultRecords==="undefined")return "";
    const rows=lastResultRecords;
    const estimates=rows.filter(r=>r[0]==="consolidado"&&r[6]?.trim()&&Number.isFinite(Number(r[6])));
    const sup=rows.filter(r=>r[0]==="supuesto"&&r[5]?.trim()&&r[6]?.trim());
    const fail=sup.some(r=>Number(r[5])<Number(r[6]));
    const diag=fail?" Hay un supuesto para revisar: mirá los residuos antes de sacar conclusiones.":"";
    // Single-response reports may omit the consolidated table. Use the actual model rows, never the smallest p.
    if(!estimates.length){
      const finite=rows.filter(r=>["anova","mixto","prueba"].includes(r[0])&&r.at(-2)?.trim()&&Number.isFinite(Number(r.at(-2))));
      const treatment=$("treatment").selectedOptions[0]?.textContent.trim()||"";
      const cleaned=x=>String(x||"").toLowerCase().replace(/^.* · /,"").trim();
      for(const group of new Set(finite.map(r=>r[1]))){
        const groupRows=finite.filter(r=>r[1]===group);
        const treatmentRows=treatment?groupRows.filter(r=>cleaned(r[2])===cleaned(treatment)):[];
        const chosen=treatmentRows.length===1?treatmentRows[0]:groupRows.length===1?groupRows[0]:null;
        if(chosen){
          const transform=$("transform").value;
          estimates.push(["consolidado",group,group.split(" · ")[0],"",transform||"Escala original",cleaned(chosen[2]),chosen.at(-2)]);
        }
      }
    }
    if(!estimates.length)return "El análisis terminó. Revisá el cuadro de pruebas y elegí el efecto o la comparación que responde a tu pregunta."+diag;
    if(estimates.length>1)return `Buen trabajo. Hay ${estimates.length} resultados principales para comparar por variable o estrato. Miralos por separado en el resumen.`+diag;
    const [,level,variable,,scale,effect,value]=estimates[0];
    const p=Number(value), alpha=Number($("alpha").value);
    const matched=rows.filter(r=>r[1]===level&&["anova","mixto","prueba"].includes(r[0]));
    const interaction=matched.some(r=>/×|:/.test(r[2])&&r.at(-2)?.trim()&&Number(r.at(-2))<Number(r.at(-1)));
    const label=effect?.trim()||"efecto principal";
    const pText=p===0?"p prácticamente cero":p<.001?"p menor a 0,001":"p igual a "+signing.format(p);
    const reading=interaction?" Hay interacción significativa. Compará los tratamientos dentro de cada nivel antes de interpretar el promedio general.":
      p<alpha?" Hay evidencia de un efecto al nivel elegido. Mirá cuánto cambió y con qué incertidumbre.":
      " No hay evidencia suficiente al nivel elegido; eso no demuestra que los grupos sean iguales.";
    return `Buen trabajo. Para ${variable}, el resultado de ${label} fue ${pText}.`+reading+diag+
      (scale&&scale!=="Escala original"?" La prueba se hizo en la escala transformada.":"");
  }
  function automaticLine(s,state){
    if(s.analysis==="ok"&&state.step===5&&s.plot==="ok")return "Buen gráfico. Seguí así. Revisá qué representan las barras de error antes de descargarlo.";
    if(s.analysis==="ok"&&state.step===4&&!s.analysisError)return readResult()||"Buen trabajo. Revisá el resumen y los gráficos de residuos.";
    if(s.loadedJustNow)return "Bien, la tabla ya está cargada. Ahora elegí qué mediste y cuál fue la unidad del ensayo.";
    if(state.label==="Listo para ejecutar")return "Está todo listo. Dale, ejecutá el análisis y después miramos los resultados.";
    if(state.tone==="attention"){
      if(state.label==="Primero, cargá tu tabla")return "Para empezar, cargá un archivo o probá con los datos de ejemplo.";
      return state.label+". "+state.text;
    }
    return state.tone==="teach"&&reveal?state.label+". "+state.text:"";
  }
  const fmtNoteTime=new Intl.DateTimeFormat("es-AR",{hour:"2-digit",minute:"2-digit"});
  const configFields=new Set(["response","treatment","block","factor","method","plot-id","unit-mode","unit-column","unit-aggregate","stratum","transform","alpha","fixed-effects"]);
  let configTimer=0;

  function syncSound(){
    syncVoice();
    if(!audio?.supported&&!voice?.supported)return;
    for(const key of ["sound","sound-quick"]){
      const button=el(key);
      button.hidden=false;
      const label=soundWanted?"Silenciar sonido y voz de Tago":"Activar sonido y voz de Tago";
      button.setAttribute("aria-pressed",String(soundWanted));
      button.setAttribute("aria-label",label);
      button.title=soundWanted&&audio?.supported&&!audio.enabled?"Sonidos activos desde la primera interacción. Tocá para silenciar.":label;
      button.querySelector("path").setAttribute("d",soundWanted?
        "M3 8h4l4-3v10l-4-3H3zM14 7q3 3 0 6m2-8q5 5 0 10":
        "M3 8h4l4-3v10l-4-3H3zM14 8l4 4m0-4-4 4");
    }
  }
  async function unlockSound(){
    if(!audio?.supported||!soundWanted||audio.enabled||soundPending)return;
    soundPending=true;
    try{
      const ready=await audio.setEnabled(true);
      if(ready&&soundWanted&&reveal&&!voice?.active)audio.play("pop");
    }finally{soundPending=false;syncSound();}
  }
  function firstInteraction(event){
    if(!event.isTrusted||event.target?.closest?.('[data-tago-guide="sound"],[data-tago-guide="sound-quick"]'))return;
    if(event.type==="keydown"&&["Escape","Tab","Shift","Alt","Control","Meta"].includes(event.key))return;
    void unlockSound();
    canAutoSpeak=true;
    if(!welcomed&&canTalk()&&!event.target?.closest?.("[data-tago-guide]")){
      welcomed=true;
      const greeting=!currentTable?"Hola, soy Tago. Para empezar, cargá una tabla o probá con los datos de ejemplo.":"Hola, soy Tago. Seguimos con el ensayo cuando quieras.";
      lastSpokenKey=dialogueKey;
      clearTimeout(autoTimer);
      sayShort(greeting);
    }
  }
  function addNote(message,opts={}){
    const now=Date.now();
    if(notes[0]?.message===message&&now-notes[0].now<1500)return;
    notes=[{message,now},...notes].slice(0,16);
    sameText(el("note-count"),String(notes.length));
    el("note-list").replaceChildren(...notes.map(({message,now})=>{
      const row=document.createElement("li"), time=document.createElement("time");
      time.dateTime=new Date(now).toISOString();time.textContent=fmtNoteTime.format(now);
      row.append(time,document.createTextNode(message));
      return row;
    }));
    if(!opts.celebrate){
      actor.dataset.writing="true";
      clearTimeout(noteTimer);
      noteTimer=setTimeout(()=>{delete actor.dataset.writing;},4700);
    }
    if(!voice?.active)audio?.play(opts.celebrate?"success":"write");
  }
  function watchTable(){
    if(taskBusy||!currentTable||tableRevision===lastTableRevision)return;
    lastTableRevision=tableRevision;
    const trace=tagoTrace.steps.at(-1)?.kind||"";
    const restored=$("data-status").textContent.includes("respaldo local recuperado");
    const what=restored?"Tabla recuperada del respaldo.":trace.startsWith("Edición")?
      "Cambios de celdas aplicados.":/fila|columna/i.test(trace)?"Estructura de la tabla actualizada.":"Tabla cargada: "+tableRows+" filas.";
    addNote(what);
  }
  try{paused=localStorage.getItem("tagolab-tago-motion")==="off";}catch{}

  function motionOff(){return paused||reduceMotion.matches||document.hidden;}
  function syncMotion(){
    box.dataset.motion=motionOff()?"off":"on";
    const button=el("motion");
    button.setAttribute("aria-pressed",String(paused));
    const label=paused?"Reanudar animaciones":"Pausar animaciones";
    button.title=label;button.setAttribute("aria-label",label);
    const icon=button.querySelector("path");
    icon.setAttribute("d",paused?"M7 5l8 5-8 5z":"M7 5v10m6-10v10");
    if(motionOff()){++gestureVersion;clearTimeout(gestureTimer);actor.removeAttribute("data-gesture");}
  }

  function voiceLine(words,brief=false){
    clearTimeout(dialogTimer);
    for(const key of ["actor-aside","mini-speech"]){
      const node=el(key);
      sameText(node,words);
      node.hidden=!words||(key==="actor-aside"?!reveal:reveal);
    }
    showDockHint();
    if(words)dialogTimer=setTimeout(()=>{
      el("actor-aside").hidden=el("mini-speech").hidden=true;
      showDockHint();
    },brief?3300:4700);
  }

  function pose(kind,duration=2300){
    if(motionOff()||box.hidden)return;
    const rev=++gestureVersion;
    clearTimeout(gestureTimer);actor.removeAttribute("data-gesture");
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(rev!==gestureVersion||motionOff()||box.hidden)return;
      actor.dataset.gesture=kind;
      gestureTimer=setTimeout(()=>{
        if(rev===gestureVersion)actor.removeAttribute("data-gesture");
      },duration);
    }));
  }

  function idleLoop(){
    setTimeout(()=>{
      if(!nudged&&readySince&&Date.now()-readySince>47000&&canTalk()&&!voice?.active&&!taskBusy&&!tagoPlotRunning){
        nudged=true;pose("impatient",2200);
        sayShort("Dale, cuando estés listo, tocá Ejecutar en erre. Después te cuento qué encontró el modelo.");
      }
      idleLoop();
    },8200);
  }
  function react(s,state){
    if(state.tone!==lastMood){
      lastMood=state.tone;
      if(state.tone==="attention")pose("notice",2100);
      if(state.tone==="teach")pose("point",2000);
      if(state.tone==="wait")pose("think",2100);
    }
    if(s.plot==="ok"&&s.graphVersion&&s.graphVersion!==lastCelebratedGraph){
      lastCelebratedGraph=s.graphVersion;
      addNote("Gráfico generado y listo para revisar.",{celebrate:true});
      pose("celebrate",2600);if(!canTalk())voiceLine("¡Buen gráfico! Ya lo podés revisar y descargar.");
    }else if(s.analysis==="ok"&&!s.analysisError&&s.analysisVersion&&s.analysisVersion!==lastCelebratedRun){
      lastCelebratedRun=s.analysisVersion;
      addNote("Análisis completado en R.",{celebrate:true});
      pose("nod",2350);if(!canTalk())voiceLine("Análisis terminado. Ya podés revisar el resumen.");
    }
  }

  function setArt(){
    const still=actor.querySelector(".tago-render-natural");
    still.onload=()=>{box.dataset.art="render";};
    still.onerror=()=>{
      // Leave the built-in illustration in place or the live mesh if it started.
      if(!actor.dataset.figure)box.dataset.art="symbol";
      still.removeAttribute("src");
    };
    still.src="tagolab-tago-3d-respaldo.webp?v=6";
    if(typeof mountTago3D==="function"){
      mountTago3D(actor,box,actor.querySelector(".tago-blender-figure")).then(()=>{
        box.dataset.art="render";
      }).catch(()=>{
        actor.dataset.engine="static";
        if(!still.naturalWidth)box.dataset.art="symbol";
      });
    }
  }
  setArt();
  try{if(localStorage.getItem("tagolab-tago-guide-side")==="left")box.dataset.side="left";}catch{}

  function updateDomain(sig,eligible){
    if(!eligible){
      clearTimeout(checkTimer);checkPending=false;
      if(checkKey){checkKey="";checkValue=null;++checkRevision;}
      return;
    }
    if(checkKey===sig)return;
    checkKey=sig;checkValue=null;checkPending=true;
    clearTimeout(checkTimer);
    const rev=++checkRevision;
    checkTimer=setTimeout(async()=>{
      try{
        if(taskBusy||tagoPlotRunning||rev!==checkRevision){
          if(rev===checkRevision)checkKey="";
          return;
        }
        const ids=selectedTagoResponses().filter(i=>Number.isSafeInteger(i)&&i>0&&i<=tableColumns.length);
        const exprs=ids.map(i=>analysisScript(i,false,"guide-transform"));
        const engine=await startR();
        if(taskBusy||tagoPlotRunning||rev!==checkRevision){if(rev===checkRevision)checkKey="";return;}
        const value=await engine.evalR("Reduce(function(a,b) a+b, list("+exprs.join(",")+"), init=c(0,0,0))");
        let summary;
        try{summary=await value.toArray();}finally{await engine.destroy(value);}
        if(rev===checkRevision&&sig===guidedTagoSignature())checkValue={bad:summary[0],zero:summary[1],negative:summary[2]};
      }catch{ /* The regular validation explains configuration/data errors. */ }
      finally{if(rev===checkRevision){checkPending=false;schedule();}}
    },170);
  }

  function readPanel(){
    const transform=$("transform").value, sig=guidedTagoSignature();
    const rawWarning=$("analysis-warning");
    let setupMessage=rawWarning.hidden?"":rawWarning.textContent.trim();
    if(!priorTable&&currentTable&&!taskBusy){loadedUntil=Date.now()+1050;setTimeout(schedule,1100);}
    if(!taskBusy)priorTable=currentTable;
    if(setupMessage.includes("unidad experimental")&&!$("subsamples-review").hidden)
      setupMessage+=" Hay más de un registro en algunas celdas: revisá si son unidades independientes o submuestras.";
    const duplicateKnown=$("unit-preview").textContent.includes("Hay submuestras:")&&!$("unit-preview").hidden;
    const subsampleMessage=duplicateKnown?"Hay registros que comparten el mismo identificador de unidad. Confirmá cómo se asignó el tratamiento y recién entonces elegí si corresponde promediar.":"";
    const busy=taskBusy||tagoPlotRunning;
    updateDomain(sig,currentTable&&!busy&&!!transform&&!setupMessage&&!subsampleMessage&&!sheetEdits.size);
    const ctx=plotCurrentContext();
    const current=tagoPlotSignature===sig && !!ctx;
    const status=$("status").textContent.trim();
    const notes=lastOutput.split(/\r?\n/);
    const modelFailure=notes.find(line=>line.startsWith("Análisis no disponible:")||line.includes("No quedan observaciones completas."));
    let analysis="none",analysisError="";
    if(current){analysis="ok";analysisError=modelFailure||"";}
    else if(attempt===sig&&!busy&&status&&!/Sesión de R activa/.test(status)){
      analysis="error";analysisError=status.slice(0,260);
    }else if(tagoPlotSignature===sig&&attempt===sig&&!busy&&$("results-empty").hidden){
      analysis="error";analysisError=modelFailure||"No quedaron observaciones suficientes para obtener un ajuste válido.";
    }else if(tagoPlotContexts.length){analysis="stale";}
    let plot="none",plotHint="";
    if(current){
      const q=catalogChoices(ctx), plotStatus=$("plot-custom-status").textContent.trim();
      if(plotStatus.startsWith("No se actualizó el gráfico.")){plot="error";plotHint=plotStatus;}
      else if(q.missing){plot="stale";plotHint=q.missing;}
      else if(tagoPlotMade){
        try{plot=$("plot-r-code").textContent===buildCustomTagoPlot(ctx)?"ok":"stale";}catch{plot="stale";}
      }
      if(plot==="ok"&&plotStatus.includes("PNG")&&!$("plot-custom-output").querySelector('a[download$=".svg"]'))
        plotHint="El gráfico está listo en PNG. WebR no pudo producir el SVG en esta sesión.";
    }
    if(!currentTable&&!busy&&status&&!/Sesión de R activa/.test(status))analysisError=status.slice(0,240);
    const lastAnalysis=tagoTrace.steps.findLast(x=>x.kind==="Análisis guiado");
    const lastGraph=tagoTrace.steps.findLast(x=>x.kind==="Gráfico personalizado");
    return {hasTable:currentTable,loadedJustNow:Date.now()<loadedUntil,busy,plotBusy:tagoPlotRunning,activeStep,domain:checkValue,domainWaiting:checkPending,transform,setupMessage,subsampleMessage,dirtySheet:sheetEdits.size>0,analysis,analysisError,plot,plotHint,analysisVersion:lastAnalysis,graphVersion:lastGraph?.at||lastGraph?.code};
  }

  const actions={
    data:["Ir a la tabla",()=>$("sheet-apply")&&!$("sheet-apply").disabled?$("sheet-apply"):$("file")],
    setup:["Revisar el diseño",()=>{
      if(!$("response").value)return $("response");
      const method=$("method").value;
      if(["factorial","repeated","split"].includes(method)&&!$("factor").value)return $("factor");
      if(["repeated","split"].includes(method)&&!$("plot-id").value)return $("plot-id");
      if(["row","column"].includes($("unit-mode").value)&&!$("unit-column").value)return $("unit-column");
      if(!$("unit-options").hidden && !$("unit-aggregate").checked && $("unit-preview").textContent.includes("Hay submuestras:"))return $("unit-aggregate");
      return ["repeated","split"].includes(method)?$("method"):$("unit-mode");
    }],
    advanced:["Revisar transformación",()=>$("transform")],
    run:["Ir a Ejecutar en R",()=>$("run")],
    result:["Ver resultados",()=>$("results")],
    plot:["Ir al panel de gráficos",()=>$("plot-custom")]
  };
  let rendered=null;
  const sheet=$("sheet-preview");
  function showDockHint(){
    el("dock-hint").hidden=reveal||!el("mini-speech").hidden;
  }
  function placeGuide(){
    const fs=document.fullscreenElement;
    const editorMode=fs===sheet||sheet?.classList.contains("lab-sheet-expanded");
    const destination=editorMode?sheet:fs&&fs!==document.documentElement&&fs!==document.body&&
      fs instanceof HTMLElement&&!fs.matches("video,iframe,img,canvas,input")?fs:home.parentNode;
    const surface=editorMode?"sheet":"lab";
    if(box.dataset.surface!==surface){
      box.dataset.surface=surface;
      if(editorMode&&reveal)toggle(false);
    }
    if(destination&&box.parentNode!==destination){
      const focus=box.contains(document.activeElement)?document.activeElement:null;
      if(destination===home.parentNode)home.after(box);
      else destination.append(box);
      if(focus?.isConnected&&!focus.closest("[hidden]"))focus.focus({preventScroll:true});
    }
  }
  function render(){
    frame=0;
    placeGuide();
    const s=readPanel(), live=assess(s);
    if(live.label==="Listo para ejecutar"){if(!readySince)readySince=Date.now();}
    else readySince=0;
    if(!s.busy)activeStep=live.step;
    let state=live;
    if(chosen!==null&&chosen!==live.step){
      const msg=live.tone==="attention"||live.tone==="wait"?live.text:"Estás repasando este paso. Volvé al progreso para seguir tu sesión actual.";
      state=mk(chosen,"teach","Estás repasando la guía",msg,["data","setup","advanced","run","plot"][chosen-1]);
    }
    const narration=reveal?state:live;
    const newKey=JSON.stringify([narration.step,narration.tone,narration.label,narration.text]);
    if(s.analysis==="ok"&&state.step===4&&!s.analysisError&&state.tone==="success"){
      state={...state,text:readResult()||state.text};
    }
    if(newKey!==dialogueKey){
      const prior=rendered;
      dialogueKey=newKey;
      clearTimeout(autoTimer);
      if(voice?.active&&(manualSpeech||(prior&&prior.label!==state.label&&state.tone!=="wait")))cancelSpeech();
      if(prior&&!document.hidden&&!voice?.active){
        if(state.tone==="attention"&&prior.label!==state.label)audio?.play("attention");
        else if(prior.step!==state.step&&state.tone!=="success")audio?.play("pop");
      }
      if(canTalk()&&narration.tone!=="wait"&&lastSpokenKey!==newKey){
        const line=automaticLine(s,narration);
        // A completion should be heard; intermediate prompts wait instead of talking over a greeting.
        const wait=narration.tone==="success"&&narration.step>=4?620:Math.max(650,4200-(Date.now()-lastAutoAt));
        if(line)autoTimer=setTimeout(()=>{
          if(!canTalk()||dialogueKey!==newKey||lastSpokenKey===newKey)return;
          if(voice?.active&&narration.tone!=="success")return;
          lastSpokenKey=newKey;sayShort(line);
        },wait);
      }
    }
    rendered=state;box.dataset.tone=state.tone;
    sameText(el("mark"),marks[state.tone]);
    watchTable();
    react(s,state);
    el("launch").setAttribute("aria-label",(reveal?"Plegar":"Abrir")+" la guía de Tago · "+phase[state.tone]);
    sameText(el("state-label"),state.label);sameText(el("state-text"),state.text);
    sameText(el("dock-hint"),live.label);
    showDockHint();
    const lesson=steps[state.step-1];sameText(lessonTitle,state.step+". "+lesson[1]);
    sameText(el("lesson-what"),lesson[2]);sameText(el("lesson-why"),lesson[3]);sameText(el("lesson-next"),nextStep[state.step-1]);
    for(const button of box.querySelectorAll("[data-step]")){
      if(Number(button.dataset.step)===state.step)button.setAttribute("aria-current","step");
      else button.removeAttribute("aria-current");
    }
    const action=actions[state.action], target=action?.[1]();
    el("action").hidden=!target||target.hidden||(box.dataset.surface==="sheet"&&!sheet.contains(target));
    if(action)sameText(el("action"),action[0]);
    el("follow").hidden=chosen===null;
    el("focus").hidden=!lastFocus;
    sameText(el("focus-text"),lastFocus);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(render);}
  function toggle(open,focus=false){
    reveal=open;panel.hidden=!open;box.dataset.open=String(open);el("launch").setAttribute("aria-expanded",String(open));
    el("actor-aside").hidden=el("mini-speech").hidden=true;
    showDockHint();
    if(open){panel.scrollTop=0;pose("wave",1900);audio?.play("pop");}
    if(!open&&focus)el("launch").focus();
    schedule();
  }
  box.addEventListener("click",async event=>{
    const target=event.target.closest("button");
    if(!target)return;
    if(event.isTrusted)canAutoSpeak=true;
    if(target.dataset.step){chosen=Number(target.dataset.step);schedule();return;}
    const kind=target.getAttribute("data-tago-guide");
    if(kind==="speak"){clearTimeout(autoTimer);speakDialogue(rendered,true);return;}
    if(kind==="stop"){cancelSpeech();return;}
    if(kind==="voice-quick"){if(voice?.active)cancelSpeech();else speakDialogue(rendered,false);return;}
    if(kind==="launch")toggle(!reveal);
    if(kind==="close")toggle(false,true);
    if(kind==="follow"){chosen=null;schedule();}
    if((kind==="sound"||kind==="sound-quick")&&(audio?.supported||voice?.supported)){
      soundWanted=!soundWanted;
      try{localStorage.setItem(muteKey,soundWanted?"no":"si");}catch{}
      if(!soundWanted){cancelSpeech();syncSound();await audio?.setEnabled(false);}
      else{
        if(!welcomed&&canTalk()){welcomed=true;lastSpokenKey=dialogueKey;sayShort("Hola, soy Tago. Cuando quieras, seguimos.");}
        await unlockSound();
      }
      return;
    }
    if(kind==="motion"){
      paused=!paused;
      try{localStorage.setItem("tagolab-tago-motion",paused?"off":"on");}catch{}
      syncMotion();
      if(!paused)pose("wave",1700);
    }
    if(kind==="side"){
      box.dataset.side=box.dataset.side==="left"?"right":"left";
      try{localStorage.setItem("tagolab-tago-guide-side",box.dataset.side);}catch{}
    }
    if(kind==="action"){
      const dest=actions[rendered?.action]?.[1]();
      if(!dest||dest.hidden)return;
      if(dest instanceof HTMLDetailsElement)dest.open=true;
      for(let n=dest.parentElement;n;n=n.parentElement)if(n instanceof HTMLDetailsElement)n.open=true;
      toggle(false);
      dest.scrollIntoView({block:"center",behavior:"instant"});
      const focus=dest instanceof HTMLDetailsElement?dest.querySelector("summary"):dest;
      if(!focus.matches("input,select,button,a,textarea,summary,[tabindex]"))focus.setAttribute("tabindex","-1");
      focus.focus({preventScroll:true});
    }
  });
  el("auto-voice").addEventListener("change",event=>{
    autoVoice=event.target.checked;
    if(event.isTrusted)canAutoSpeak=true;
    try{localStorage.setItem(voiceKey,autoVoice?"si":"no");}catch{}
    cancelSpeech();
    if(autoVoice&&rendered)sayShort("La lectura automática está activa, incluso con la guía cerrada.");
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelSpeech();});
  window.addEventListener("pagehide",cancelSpeech);
  box.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&reveal){event.preventDefault();event.stopPropagation();toggle(false,true);}
  });
  $("form").addEventListener("submit",()=>{attempt=guidedTagoSignature();activeStep=4;schedule();},true);
  for(const id of ["load","example","backup-restore","sheet-apply"])$(id)?.addEventListener("click",()=>{activeStep=1;schedule();},true);
  document.addEventListener("focusin",event=>{
    if(box.contains(event.target))return;
    const target=event.target.closest("[id]");
    const key=target?.id?.startsWith("lab-")?target.id.slice(4):"";
    const nextFocus=focusHelp[key]||"";
    if(nextFocus&&nextFocus!==lastFocus&&voice?.active&&manualSpeech)cancelSpeech();
    lastFocus=nextFocus;
    schedule();
  });
  const monitor=document.querySelector(".lab-layout");
  for(const type of ["change","input","toggle"])monitor.addEventListener(type,schedule,true);
  monitor.addEventListener("change",event=>{
    const id=event.target.id?.replace(/^lab-/,"");
    if(!event.isTrusted||!currentTable||taskBusy||!configFields.has(id))return;
    clearTimeout(configTimer);
    configTimer=setTimeout(()=>{
      if(!taskBusy&&currentTable)addNote("Configuración del ensayo actualizada.");
    },400);
  });
  el("notebook").addEventListener("toggle",()=>{
    if(el("notebook").open)audio?.play("paper");
  });
  document.addEventListener("fullscreenchange",schedule);
  if(sheet)new MutationObserver(schedule).observe(sheet,{attributes:true,attributeFilter:["class","open"]});
  const observer=new MutationObserver(schedule);
  for(const id of ["status","engine-status","progress","data-status","analysis-warning","subsamples-review","unit-preview","results-empty","plot-custom-status","plot-custom-help","plot-r-code","plot-custom-output","plot-build"])
    if($(id))observer.observe($(id),{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","disabled"]});
  document.addEventListener("visibilitychange",syncMotion);
  reduceMotion.addEventListener("change",syncMotion);
  syncMotion();
  syncSound();
  document.addEventListener("pointerup",firstInteraction,true);
  document.addEventListener("click",firstInteraction,true);
  document.addEventListener("keydown",firstInteraction,true);
  idleLoop();
  if(bootOpen)toggle(true);
  if(bootFocused)el("launch").focus({preventScroll:true});
  render();
})();
