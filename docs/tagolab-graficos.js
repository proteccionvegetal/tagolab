"use strict";
const TAGO_PLOT_RENDERER = "tagolab_grafico <- function(grupo,tiene_factor,tipo,tipo_error,mostrar_datos,mostrar_letras,paleta,estilo_limpio,titulo,eje_x,eje_y,letras=character(),centro_est=\"mean\",leyenda=\"auto\",escala_texto=1) {\n  stopifnot(tipo %in% c(\"bars\",\"box\",\"points\",\"interaction\",\"dot\",\"violin\"), tipo_error %in% c(\"se\",\"sd\",\"none\",\"ci95\"), centro_est %in% c(\"mean\",\"median\"))\n  a <- grupo$tratamiento\n  b <- if (tiene_factor) grupo$factorB else rep(\"\",nrow(grupo))\n  ok <- is.finite(grupo$y) & !is.na(a) & !is.na(b)\n  if(!any(ok)) stop(\"No hay observaciones válidas para graficar.\")\n  a <- if(is.factor(a)) droplevels(a[ok]) else factor(a[ok])\n  b <- if(is.factor(b)) droplevels(b[ok]) else factor(b[ok])\n  y <- grupo$y[ok]\n  nax <- nlevels(a); nbx <- nlevels(b)\n  g <- expand.grid(ia=seq_len(nax),ib=seq_len(nbx))\n  g$tratamiento <- levels(a)[g$ia]; g$factorB <- levels(b)[g$ib]\n  idx <- (as.integer(b)-1L)*nax + as.integer(a)\n  vals <- split(y,factor(idx,levels=seq_len(nrow(g))),drop=FALSE)\n  g$n <- lengths(vals); g$media <- vapply(vals,function(v) if(length(v)) mean(v) else NA_real_,numeric(1)); g$de <- vapply(vals,sd,numeric(1))\n  mediana <- centro_est==\"median\"\n  incompatible <- mediana && tipo_error %in% c(\"se\",\"sd\")\n  if(incompatible) tipo_error <- \"none\"\n  g$centro <- if(mediana) vapply(vals,function(v) if(length(v)) median(v) else NA_real_,numeric(1)) else g$media\n  sem <- g$de/sqrt(pmax(g$n,1L))\n  g$error <- switch(tipo_error,se=sem,sd=g$de,ci95=rep(NA_real_,nrow(g)),none=rep(NA_real_,nrow(g)))\n  g$inf <- g$centro-g$error; g$sup <- g$centro+g$error\n  if(tipo_error==\"ci95\" && !mediana) {\n    aptos <- which(g$n>=2L)\n    margen <- qt(.975,g$n[aptos]-1L)*sem[aptos]\n    g$inf[aptos] <- g$centro[aptos]-margen; g$sup[aptos] <- g$centro[aptos]+margen\n  }\n  if(tipo_error==\"ci95\" && mediana) for(i in which(g$n>0L)) {\n    n <- g$n[i]; k <- seq_len(floor(n/2))\n    k <- k[2*pbinom(k-1L,n,.5)<=.05]\n    if(length(k)) {\n      k <- max(k); orden <- sort(vals[[i]])\n      g$inf[i] <- orden[k]; g$sup[i] <- orden[n-k+1L]\n    }\n  }\n  claves <- if(tiene_factor) paste(g$tratamiento,g$factorB,sep=\" × \") else g$tratamiento\n  g$cld <- if(isTRUE(mostrar_letras) && !mediana && length(letras) && !is.null(names(letras))) as.character(letras[claves]) else rep(\"\",nrow(g))\n  g$cld[is.na(g$cld) | g$cld==\"—\" | duplicated(claves) | duplicated(claves,fromLast=TRUE)] <- \"\"\n  nota_interaccion <- \"\"\n  if(tipo==\"interaction\" && !tiene_factor) { tipo <- \"points\"; nota_interaccion <- \"Sin factor B: se muestran puntos por tratamiento.\" }\n  colors <- switch(paleta,classic=grDevices::hcl.colors(nax,\"Dark 3\"),viridis=grDevices::hcl.colors(nax,\"Viridis\"),soft=grDevices::hcl.colors(nax,\"Pastel 1\"),gray=grDevices::gray.colors(nax,start=.3,end=.7),grDevices::hcl.colors(nax,\"Dark 3\"))\n  g$x <- if(tiene_factor) g$ib + (g$ia-(nax+1)/2)*(.76/nax) else g$ia\n  ancho <- if(tiene_factor) .64/nax else .62\n  centro <- if(tiene_factor) seq_len(nbx) else seq_len(nax)\n  etiquetas <- if(tiene_factor) levels(b) else levels(a)\n  dibujar_datos <- mostrar_datos || tipo==\"dot\"\n  incluye_datos <- dibujar_datos || tipo %in% c(\"box\",\"violin\")\n  rango <- range(c(g$centro,g$inf,g$sup,if(incluye_datos) y,if(tipo==\"bars\") 0),finite=TRUE)\n  amplitud <- diff(rango); if(!is.finite(amplitud) || amplitud<=0) amplitud <- max(.1,abs(rango[1])*.12)\n  alto <- rango + c(-.065,if(tiene_factor) .30 else .15)*amplitud\n  nrot <- length(etiquetas)>5L || max(nchar(etiquetas))>16L\n  p <- par(cex=escala_texto,mar=c(if(nrot) 8 else 6,4.6,4.4,1.2),mgp=c(2.6,.7,0),\n    bty=if(estilo_limpio) \"l\" else \"o\",bg=if(estilo_limpio) \"#ffffff\" else \"#f4f8fb\",family=\"sans\")\n  on.exit(par(p),add=TRUE)\n  plot(NA,type=\"n\",xlim=c(.45,max(centro)+.55),ylim=alto,xaxt=\"n\",xlab=\"\",ylab=eje_y,main=titulo)\n  if(estilo_limpio) abline(h=axTicks(2),col=\"#e7edf1\",lty=1,lwd=.85)\n  axis(1,at=centro,labels=etiquetas,las=if(nrot) 2 else 1,cex.axis=if(nrot) .72 else .88)\n  if(nzchar(eje_x)) mtext(eje_x,side=1,line=if(nrot) 5.1 else 2.5)\n  color_borde <- \"#183c50\"\n  if(tipo==\"interaction\") {\n    for(j in seq_len(nax)) {\n      ii <- which(g$ia==j)\n      lines(g$x[ii],g$centro[ii],col=colors[j],lty=1L+(j-1L)%%5L,lwd=1.7)\n    }\n  }\n  for(i in which(g$n>0L)) {\n    x <- g$x[i]; v <- vals[[i]]; m <- g$centro[i]; li <- g$inf[i]; ls <- g$sup[i]; hay_barra <- is.finite(li) && is.finite(ls); tono <- colors[g$ia[i]]\n    if(tipo==\"bars\") rect(x-ancho/2,min(0,m),x+ancho/2,max(0,m),col=tono,border=color_borde,lwd=.65)\n    if(tipo==\"box\") boxplot(list(v),add=TRUE,at=x,boxwex=ancho,axes=FALSE,outline=!mostrar_datos,col=tono,border=color_borde,range=1.5)\n    if(tipo==\"violin\" && length(v)>=3L && length(unique(v))>=2L) {\n      dens <- stats::density(v,from=min(v),to=max(v),n=128L)\n      escala <- max(dens$y)\n      if(is.finite(escala) && escala>0) {\n        w <- ancho*.48*dens$y/escala\n        polygon(c(x-w,rev(x+w)),c(dens$x,rev(dens$x)),col=grDevices::adjustcolor(tono,.45),border=color_borde,lwd=.85)\n      }\n    }\n    if(dibujar_datos || (tipo==\"violin\" && (length(v)<3L || length(unique(v))<2L))) {\n      d <- if(length(v)>1L) (((seq_along(v)*.618033988749895)%%1) - .5)*ancho*.78 else 0\n      points(x+d,v,pch=16,cex=.62,col=grDevices::adjustcolor(color_borde,.55))\n    }\n    if(hay_barra && li<ls) {\n      segments(x,li,x,ls,col=color_borde,lwd=1.12)\n      segments(x-ancho*.20,c(li,ls),x+ancho*.20,c(li,ls),col=color_borde,lwd=1.12)\n    }\n    if(tipo %in% c(\"points\",\"interaction\",\"violin\") || (tipo==\"box\" && hay_barra))\n      points(x,m,pch=if(tipo==\"box\") 23L else 21L+(g$ia[i]-1L)%%5L,bg=tono,col=color_borde,cex=.96)\n    if(nzchar(g$cld[i])) {\n      techo <- max(c(m,if(tipo==\"bars\") 0,if(hay_barra) ls,if(incluye_datos) v),na.rm=TRUE)\n      text(x,techo+.021*amplitud,g$cld[i],pos=3,cex=.82)\n    }\n  }\n  if(tiene_factor) {\n    filas <- max(1L,min(4L,ceiling(sqrt(nax)))); nc <- ceiling(nax/filas)\n    if(leyenda!=\"none\" && nax>1L) legend(if(leyenda==\"auto\") \"top\" else leyenda,legend=levels(a),ncol=nc,pch=21L+(seq_len(nax)-1L)%%5L,pt.bg=colors,\n      lty=if(tipo==\"interaction\") 1L+(seq_len(nax)-1L)%%5L else 0L,col=color_borde,cex=if(nax>8L) .68 else .80,bty=\"n\")\n  }\n  error_leyenda <- switch(tipo_error,se=\"Barras: ± EE muestral.\",sd=\"Barras: ± DE muestral.\",\n    ci95=if(mediana) \"IC ≥95% de mediana (binomial).\" else \"IC 95% de media (t de Student; marginal).\",none=\"Sin barras de error.\")\n  if(tipo_error!=\"none\" && any(g$n>0L & !is.finite(g$inf))) error_leyenda <- paste(error_leyenda,\"Sin IC o barra si n no alcanza.\")\n  nombre_centro <- if(mediana) \"Mediana\" else \"Media\"\n  if(tipo==\"box\" && tipo_error!=\"none\") error_leyenda <- paste(error_leyenda,\"Rombo:\",tolower(nombre_centro),\"· línea: mediana.\")\n  if(tipo==\"violin\") error_leyenda <- paste(error_leyenda,paste0(nombre_centro,\": marcador grande.\"))\n  mtext(error_leyenda,side=3,line=.32,cex=.72)\n  if(incompatible) nota_interaccion <- trimws(paste(nota_interaccion,\"Para la mediana, elegí IC o sin error.\"))\n  if(mostrar_letras && !any(nzchar(g$cld))) nota_interaccion <- trimws(paste(nota_interaccion,if(mediana) \"Las letras comparan medias, no medianas.\" else \"No hay letras post hoc para este gráfico.\"))\n  if(nzchar(nota_interaccion)) mtext(nota_interaccion,side=1,line=if(nrot) 6.2 else 3.5,cex=.68)\n  invisible(g)\n}\n";
let tagoPlotContexts=[], tagoPlotSequence=0, tagoPlotTimer, tagoPlotRunning=false, tagoPlotQueued=false, tagoPlotMade=false, tagoPlotSignature="", tagoPlotChoiceRevision=0, tagoPlotOutputRevision=-1;
const plotHelpText="El gráfico usa los datos preparados del análisis seleccionado. Las letras solo se toman de ese post hoc.";
const customPlotInputIds=["scope","type","error","individual","letters","palette","title","x","y","clean","svg","axisx","axisy","group","fit","measure","center","legend","order","text-scale"];
const catalogXY=new Set(["xy","xyline","paired"]);
const catalogCircular=new Set(["pie","donut"]);
const catalogComposition=new Set(["grouped","stacked","stacked100","pie","donut"]);
const catalogFits=new Set(["xy","xyline"]);
const catalogMeasures=new Set(["grouped","stacked","pie","donut"]);
const catalogTypes=["bars","box","points","interaction","dot","violin",...catalogXY,...catalogComposition];
const pf = name => get("plot-"+name);
function plotCurrentContext() {
  return tagoPlotContexts.find(context=>context.id===pf("scope").value);
}
function reasonTagoPlotBlocked() {
  if (sheetEdits.size) return "Hay cambios sin aplicar. Aplicá o descartá los cambios de la tabla.";
  if (tagoPlotSignature!==guidedTagoSignature()) return "Cambió la tabla o la configuración. Volvé a ejecutar el análisis para actualizar el gráfico.";
  return "";
}
function cancelTagoPlotTimer() {
  clearTimeout(tagoPlotTimer);
  tagoPlotQueued=false;
}
function invalidateTagoPlot() {
  ++tagoPlotSequence;
  cancelTagoPlotTimer();
  tagoPlotMade=false;
  tagoPlotContexts=[];
  pf("custom-output").replaceChildren();
  pf("custom-status").textContent="";
  pf("r-code").textContent="Generá un gráfico para ver su código R.";
  pf("custom").hidden=true;
}
function acceptTagoPlotResults(records, signature) {
  tagoPlotSignature=signature;
  const contextRecords=records.filter(row=>row[0]==="contexto");
  const medias=records.filter(row=>row[0]==="media");
  cancelTagoPlotTimer();
  ++tagoPlotSequence;
  tagoPlotMade=false;
  pf("custom-output").replaceChildren();
  tagoPlotContexts=contextRecords.map(([,level,id,twoway,trt,second,response,n,averaged,method])=>{
    const factor=twoway==="TRUE", prefix=level+" · B = ", letters=new Map(), collisions=new Set();
    for(const [,scope,name,,letter] of medias){
      if(!letter||["—","NA"].includes(letter))continue;
      if(factor ? !scope.startsWith(prefix) : scope!==level)continue;
      const key=factor?name+" × "+scope.slice(prefix.length):name;
      if(letters.has(key))collisions.add(key);
      letters.set(key,letter);
    }
    for(const key of collisions)letters.delete(key);
    return {id,level,factor,trt,second,response,n,method,paired:["repeated","split"].includes(method),averaged:averaged==="TRUE",letters,columns:tableColumns.map((name,i)=>({name,i:i+1,numeric:!!tableNumeric[i]}))};
  });
  pf("scope").replaceChildren(...tagoPlotContexts.map(c=>new Option(c.level,c.id)));
  pf("custom").hidden=!tagoPlotContexts.length;
  setCatalogAxisOptions();
  updateTagoPlotContext();
  pf("r-code").textContent="Generá un gráfico para ver su código R.";
}
function setCatalogAxisOptions() {
  const ctx=plotCurrentContext(); if(!ctx)return;
  for(const [id,first,filter] of [
    ["axisx",ctx.factor?"Segundo factor / momento del análisis":"Sin segunda variable",()=>true],
    ["axisy","Respuesta en la escala analizada",c=>c.numeric],
    ["group","Tratamiento del análisis",()=>true]
  ]) {
    const select=pf(id), old=select.value;
    const opts=[new Option(first,"0"),...(id==="group"?[new Option("Sin agrupar","-1")]:[]),
      ...ctx.columns.filter(filter).map(c=>new Option(c.name,String(c.i)))];
    select.replaceChildren(...opts);
    select.value=opts.some(o=>o.value===old)?old:"0";
  }
}
function catalogChoices(ctx) {
  const type=pf("type").value, xy=catalogXY.has(type), comp=catalogComposition.has(type), circular=catalogCircular.has(type);
  const i=id=>Number(pf(id).value)||0;
  const cx=(!circular&&(xy||comp||type==="interaction"))?i("axisx"):0, cy=comp?0:i("axisy"), cg=i("group");
  const legend=comp||cg>=0&&(xy||!!ctx?.factor||type==="interaction");
  const customX=ctx?.columns.find(c=>c.i===cx), categoricalX=type==="xyline"&&(!customX||!customX.numeric);
  const order=comp||!xy&&(cg>=0||!!ctx?.factor||!!cx)||xy&&(cg>=0||categoricalX);
  const summary=!comp&&!xy&&type!=="dot", fit=catalogFits.has(type), measure=catalogMeasures.has(type);
  const cld=!!ctx?.letters.size && summary && !cx && !cy && !cg && pf("center").value==="mean";
  const missing=xy && !cx && !ctx?.factor ? "Elegí una columna para el eje X." :
    type==="interaction"&&!cx&&!ctx?.factor ? "Elegí una columna para el segundo factor del gráfico." :
    type==="paired"&&!ctx?.paired ? "Este gráfico requiere medidas repetidas o parcelas divididas, con un identificador de unidad." : "";
  return {type,xy,comp,circular,cx,cy,cg,summary,fit,measure,cld,legend,order,missing};
}
function syncTagoPlotControls() {
  const ctx=plotCurrentContext(), busy=taskBusy||tagoPlotRunning, q=catalogChoices(ctx);
  const blocked=ctx ? reasonTagoPlotBlocked() : "";
  pf("build").disabled=busy||!ctx||!!q.missing||!!blocked;
  const previousFigure=tagoPlotMade&&(tagoPlotOutputRevision!==tagoPlotChoiceRevision||!!q.missing);
  pf("custom-output").hidden=!!blocked||previousFigure;
  pf("custom-output").inert=!!blocked||previousFigure;
  pf("provenance").textContent=blocked;
  pf("type").querySelector('option[value="paired"]').disabled=!ctx?.paired;
  const contextual=(id,on)=>{
    pf(id).disabled=taskBusy||!on;
    pf(id+"-field").classList.toggle("lab-plot-inactive",!on);
  };
  contextual("error",q.summary);
  contextual("center",q.summary);
  contextual("fit",q.fit);
  contextual("measure",q.measure);
  contextual("letters",q.cld);
  contextual("legend",q.legend);
  contextual("order",q.order);
  pf("axisx-field").hidden=q.circular||!(q.xy||q.comp||q.type==="interaction");
  pf("axisy-field").hidden=q.comp;
  pf("individual-field").hidden=q.comp||q.type==="dot";
  pf("x").closest("label").hidden=pf("y").closest("label").hidden=q.circular;
  const median=pf("center").value==="median";
  for(const option of pf("error").options) option.disabled=median&&["se","sd"].includes(option.value);
  if(median&&["se","sd"].includes(pf("error").value))pf("error").value="ci95";
}
function updateTagoPlotContext() {
  const ctx=plotCurrentContext();
  if(!ctx){syncTagoPlotControls();return;}
  if(pf("type").value==="paired"&&!ctx.paired)pf("type").value="points";
  const q=catalogChoices(ctx), column=i=>ctx.columns.find(c=>c.i===i)?.name;
  pf("title").placeholder=ctx.response;
  pf("x").placeholder=column(q.cx)||(q.xy||q.type==="interaction"||q.comp ? ctx.second||"Grupo" : column(q.cg)||ctx.trt);
  pf("y").placeholder=q.comp?"Cantidad o porcentaje":column(q.cy)||ctx.response;
  const notes=[];
  if(q.missing)notes.push(q.missing);
  const n=new Intl.NumberFormat("es-AR").format(Number(ctx.n));
  notes.push(n+(ctx.averaged?" observaciones después de promediar submuestras.":" observaciones en el análisis."));
  if(q.cy)notes.push("La otra variable Y se muestra en su escala original, con las mismas unidades preparadas.");
  if(!q.xy&&!q.comp)notes.push(q.cld?"Letras disponibles del post hoc del análisis.":"No se muestran letras si cambiás la respuesta, la agrupación o el centro a mediana, o si no hay post hoc.");
  if(!q.summary)notes.push("Este tipo no usa centro, barras de error ni letras post hoc.");
  if(!q.fit)notes.push("La tendencia solo está disponible en Dispersión XY y XY con línea.");
  if(!q.measure)notes.push(q.type==="stacked100"?"La escala es siempre porcentaje.":"Conteo o porcentaje solo aplica a gráficos de composición.");
  if(q.type==="paired")notes.push("Solo se unen mediciones de la misma unidad. Se respeta el orden del calendario.");
  if(!q.legend)notes.push("Este gráfico no necesita leyenda.");
  if(!q.order)notes.push("Las escalas numéricas y temporales mantienen su orden.");
  pf("custom-help").textContent=notes.join(" ");
  syncTagoPlotControls();
}
function buildCustomTagoPlot(ctx) {
  const allowed=(id,items,fallback)=>items.includes(pf(id).value)?pf(id).value:fallback;
  const s = value=>JSON.stringify(String(value));
  const b = value=>value?"TRUE":"FALSE";
  const txt=(id,fallback)=>s(pf(id).value.trim().slice(0,140)||fallback);
  const type=allowed("type",catalogTypes,"bars"), q=catalogChoices(ctx);
  const name=i=>ctx.columns.find(c=>c.i===i)?.name;
  const useFactor=ctx.factor||type==="interaction";
  const corr=name(q.cx)||((q.xy||q.comp||type==="interaction")?ctx.second||"Grupo":name(q.cg)||(ctx.factor?ctx.trt+" × "+ctx.second:ctx.trt));
  const response=name(q.cy)||ctx.response;
  const yDefault=q.comp?(type==="stacked100"||pf("measure").value==="percent"?"Porcentaje (%)":"Cantidad de observaciones"):response;
  const center=q.summary?allowed("center",["mean","median"],"mean"):"mean";
  const keys=[...ctx.letters.keys()], vals=[...ctx.letters.values()];
  const dict=keys.length?"setNames(c("+vals.map(s).join(",")+"),c("+keys.map(s).join(",")+"))":"character()";
  const id=Number(ctx.id);
  if(!Number.isSafeInteger(id)||id<1)throw new Error("Esta salida no tiene datos disponibles.");
  return [
    "local({",
    "# Gráfico personalizado. Se usan los datos preparados y la escala del análisis.",
    "  if (!exists('.tagolab_contextos',inherits=TRUE)) stop('Ejecutá primero el análisis guiado.')",
    "  grupo <- .tagolab_contextos[["+id+"]] ",
    "  tiene_factor <- "+b(ctx.factor),
    "  fue_pareada <- "+b(ctx.paired),
    "  tipo <- "+s(type),
    "  tipo_error <- "+s(q.summary?allowed("error",["se","sd","ci95","none"],"se"):"none"),
    "  centro_est <- "+s(center),
    "  ajuste <- "+s(q.fit?allowed("fit",["none","linear","smooth"],"none"):"none"),
    "  medida <- "+s(type==="stacked100"?"percent":q.measure?allowed("measure",["count","percent"],"count"):"count"),
    "  mostrar_datos <- "+b(!q.comp&&pf("individual").checked),
    "  mostrar_letras <- "+b(pf("letters").checked&&q.cld),
    "  paleta <- "+s(allowed("palette",["classic","viridis","soft","gray"],"classic")),
    "  estilo_limpio <- "+b(pf("clean").checked),
    "  leyenda <- "+s(q.legend?allowed("legend",["auto","topright","topleft","bottomright","bottomleft","none"],"auto"):"none"),
    "  orden_categorias <- "+s(q.order?allowed("order",["analysis","appearance","alphabetical"],"analysis"):"analysis"),
    "  escala_texto <- "+allowed("text-scale",["0.85","1","1.15","1.3"],"1"),
    "  titulo <- "+txt("title",q.comp?"Composición · "+(name(q.cg)||ctx.trt):response),
    "  eje_x <- "+txt("x",corr),
    "  eje_y <- "+txt("y",yDefault),
    "  letras <- "+dict,
    "  solicita_svg <- "+b(pf("svg").checked),
    TAGO_PLOT_RENDERER,
    TAGOLAB_CATALOGO_R,
    "  preparado <- tagolab_preparar_grafico(grupo,.tagolab_fuente_graficos,tipo,"+q.cx+"L,"+q.cy+"L,"+q.cg+"L,tiene_factor,fue_pareada)",
    "  grupo <- tagolab_aplicar_orden(preparado$datos,orden_categorias,tipo,conservar_momento="+b(ctx.method==="repeated"&&!q.cx)+"); tiene_factor <- preparado$factor",
    "  dibujar <- function() {",
    "    if(tipo %in% c('xy','xyline','paired')) {",
    "      p <- switch(paleta,classic='Dark 3',viridis='Viridis',soft='Pastel 1',gray=grDevices::gray.colors(nlevels(factor(grupo$tratamiento)),start=.25,end=.72))",
    "      notas <- tagolab_xy(grupo,tipo,ajuste,p,estilo_limpio,titulo,eje_x,eje_y,mostrar_datos,leyenda,escala_texto,orden_categorias)",
    "      if(length(notas)) cat(paste(notas,collapse=' '),'\\n')",
    "    } else if(tipo %in% c('grouped','stacked','stacked100','pie','donut')) tagolab_composicion(grupo,tipo,medida,paleta,estilo_limpio,titulo,eje_x,eje_y,leyenda,escala_texto,orden_categorias)",
    "    else tagolab_grafico(grupo,tiene_factor,tipo,tipo_error,mostrar_datos,mostrar_letras,paleta,estilo_limpio,titulo,eje_x,eje_y,letras,centro_est,leyenda,escala_texto)",
    "    invisible(NULL)",
    "  }",
    "  dibujar()",
    "  if (solicita_svg) {",
    "    escritorio <- exists('.tagolab_repro_dir',inherits=TRUE)",
    "    destino_grafico <- if (escritorio) tempfile(pattern='personalizado-',tmpdir=.tagolab_repro_dir,fileext='.svg') else tempfile(fileext='.svg')",
    "    tryCatch({",
    "      if (isTRUE(tryCatch(requireNamespace('svglite',quietly=TRUE),error=function(e) FALSE))) svglite::svglite(destino_grafico,width=8,height=5.5,bg='white')",
    "      else if (isTRUE(capabilities('cairo'))) grDevices::svg(destino_grafico,width=8,height=5.5,bg='white')",
    "      else stop('no hay dispositivo SVG disponible (svglite o Cairo)')",
    "      tryCatch(dibujar(),finally=invisible(grDevices::dev.off()))",
    "      if(!file.exists(destino_grafico) || !isTRUE(file.info(destino_grafico)$size>0)) stop('el dispositivo no completó el archivo')",
    "      if(escritorio) cat('SVG: ',destino_grafico,'\\n',sep='')",
    "      else cat('@@tagoplot|',utils::URLencode(destino_grafico,reserved=TRUE),'\\n',sep='')",
    "    },error=function(e){unlink(destino_grafico); cat('SVG no disponible: ',conditionMessage(e),'. Se conserva el gráfico base','\\n',sep='')})",
    "  }",
    "})"
  ].join("\n");
}
function scheduleTagoPlotPreview() {
  clearTimeout(tagoPlotTimer);
  ++tagoPlotChoiceRevision;
  updateTagoPlotContext();
  const ctx=plotCurrentContext();
  if(!ctx)return;
  if(tagoPlotMade)pf("custom-status").textContent="Hay cambios en el gráfico. La descarga vuelve cuando termine de actualizarse; el .R conserva lo ya ejecutado.";
  if(reasonTagoPlotBlocked())return;
  if(tagoPlotRunning){tagoPlotQueued=true;return;}
  if(!tagoPlotMade)return;
  tagoPlotTimer=setTimeout(()=>void drawTagoPlotNow(),300);
}
function plotDownload(figure,bytes,svg,caption) {
  const img=new Image();
  img.alt=caption;
  img.src=bytes;
  figure.append(img);
  const foot=document.createElement("figcaption");
  const png=document.createElement("a");
  png.href=bytes;png.download="TagoLab-grafico-personalizado.png";png.textContent="Descargar PNG";
  foot.append(png);
  if(svg) {
    const link=document.createElement("a");
    link.href=svg;link.download="TagoLab-grafico-personalizado.svg";link.textContent="Descargar SVG";
    foot.append(link);
  }
  figure.append(foot);
}
async function drawTagoPlotNow() {
  const ctx=plotCurrentContext();
  if(!ctx||taskBusy||catalogChoices(ctx).missing||reasonTagoPlotBlocked())return;
  if(tagoPlotRunning){tagoPlotQueued=true;return;}
  const seq=tagoPlotSequence, rev=tagoPlotChoiceRevision;
  const current=()=>seq===tagoPlotSequence&&rev===tagoPlotChoiceRevision&&!reasonTagoPlotBlocked();
  tagoPlotRunning=true;
  syncTagoPlotControls();
  pf("custom-status").textContent="Actualizando el gráfico en R…";
  let engine,shelter,svg;
  try {
    const code=buildCustomTagoPlot(ctx);
    engine=await startR();
    shelter=await new engine.Shelter();
    const captured=await shelter.captureR(code,{withAutoprint:true,captureGraphics:true});
    const bitmaps=captured.images||[];
    try {
      const lines=captured.output.map(item=>typeof item.data==="string"?item.data:"").filter(Boolean).join("\n").split(/\r?\n/);
      const messages=lines.filter(line=>line.trim()&&!line.startsWith("@@tagoplot|"));
      const paths=lines.filter(line=>line.startsWith("@@tagoplot|")).map(line=>decodeURIComponent(line.slice("@@tagoplot|".length)));
      for(const path of paths) {
        try {
          const text=new TextDecoder().decode(await engine.FS.readFile(path));
          if(new DOMParser().parseFromString(text,"image/svg+xml").documentElement?.localName!=="svg")throw Error("SVG incompleto");
          svg="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(text);
        } catch(err) { messages.push("No se pudo abrir el SVG. El PNG sigue disponible."); }
        finally { try {await engine.FS.unlink(path);} catch{} }
      }
      if(!current())return;
      if(!bitmaps.length)throw new Error(messages.join(" ")||"R no devolvió un gráfico para esta combinación.");
      if(pf("svg").checked&&!svg&&!messages.some(line=>line.includes("PNG")))messages.push("Se conserva la descarga en PNG.");
      const canvas=document.createElement("canvas");
      canvas.width=bitmaps[0].width;canvas.height=bitmaps[0].height;
      canvas.getContext("2d").drawImage(bitmaps[0],0,0);
      const figure=document.createElement("figure");
      plotDownload(figure,canvas.toDataURL("image/png"),svg,pf("title").value||ctx.response);
      pf("custom-output").replaceChildren(figure);
      const last=tagoTrace.steps.at(-1);
      if(last?.kind==="Gráfico personalizado") Object.assign(last,{code,at:new Date().toISOString()});
      else traceTago("Gráfico personalizado",code);
      tagoPlotMade=true;tagoPlotOutputRevision=rev;
      pf("r-code").textContent=code;
      pf("custom-status").textContent=(messages.length?messages.join(" ")+" ":"") + plotHelpText;
    } finally { for(const img of bitmaps) img.close(); }
  } catch(err) {
    if(current())pf("custom-status").textContent="No se actualizó el gráfico. "+err.message+(tagoPlotMade?" El código y el .R conservan el último gráfico válido; no se ofrece su descarga para estos ajustes.":"");
  } finally {
    try {if(shelter)await shelter.purge();} finally {
      tagoPlotRunning=false;
      syncTagoPlotControls();
      if(tagoPlotQueued&&!taskBusy){tagoPlotQueued=false;clearTimeout(tagoPlotTimer);tagoPlotTimer=setTimeout(()=>void drawTagoPlotNow(),0);}
    }
  }
}
pf("build").onclick=()=>{clearTimeout(tagoPlotTimer);void drawTagoPlotNow();};
for(const id of customPlotInputIds)pf(id).addEventListener(["title","x","y"].includes(id)?"input":"change",()=>{if(id==="scope")setCatalogAxisOptions();scheduleTagoPlotPreview();});


