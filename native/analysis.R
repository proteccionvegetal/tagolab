# Native desktop engine. The data, settings, and optional user-confirmed
# R code arrive as distinct files. Guided mode never evaluates data text.
options(encoding="UTF-8", stringsAsFactors=FALSE, width=98, warn=1)
writeLines(as.character(getRversion()),"version.txt",useBytes=TRUE)
conf <- read.delim("settings.tsv",header=FALSE,quote='"',check.names=FALSE,
  col.names=c("key","value"),colClasses="character",fileEncoding="UTF-8",comment.char="")
parms <- stats::setNames(conf$value,conf$key)
pick <- function(k) {v <- as.integer(parms[[k]]); if(is.na(v)) 0L else v}
method <- parms[["method"]]
alpha <- as.numeric(parms[["alpha"]])
make_png <- function(file) {
  args <- list(filename=file,width=1320L,height=820L,res=132,bg="white")
  if (capabilities("cairo")) args$type <- "cairo"
  else if (.Platform$OS.type=="windows") args$type <- "windows"
  do.call(grDevices::png,args)
}
read_data <- function() utils::read.csv("data.csv",check.names=FALSE,colClasses="character",
     fileEncoding="UTF-8",na.strings=c("","NA","ND","N/D","s/d","N/A"),comment.char="")
asNum <- function(x) {
  x <- trimws(x)
  comma <- !is.na(x) & grepl(",",x,fixed=TRUE)
  x[comma] <- sub(",",".",gsub(".","",x[comma],fixed=TRUE),fixed=TRUE)
  v <- suppressWarnings(as.numeric(x))
  v[!is.finite(v)] <- NA_real_
  v
}

if (method=="image") {
  if (!requireNamespace("png",quietly=TRUE)) stop("Falta png en la biblioteca incluida.")
  if(!file.exists("images.csv"))stop("Adjuntá primero un PNG.")
  imagenes <- read.csv("images.csv",header=FALSE,colClasses="character",fileEncoding="UTF-8",comment.char="")[[1L]]
  pngs <- grep("[.]png$",imagenes,ignore.case=TRUE,value=TRUE)
  if(!length(pngs))stop("Adjuntá primero un PNG.")
  img <- png::readPNG(pngs[1L],native=TRUE)
  make_png("rplot-001.png")
  par(mar=c(1,1,2,1))
  plot.new();plot.window(c(0,ncol(img)),c(0,nrow(img)),asp=1)
  rasterImage(img,0,0,ncol(img),nrow(img));title("Imagen adjunta")
  dev.off()
  cat("PNG abierto y representado con R nativo.\n")
  quit(save="no",status=0L)
}
if (method=="code") {
  if (file.exists("data.csv")) {
    datos <- read_data()
    datos[] <- lapply(datos,function(x){v<-asNum(x);if(any(!is.na(x))&&all(is.na(x)|!is.na(v)))v else x})
  }
  imagenes <- if(file.exists("images.csv")) read.csv("images.csv",header=FALSE,
    colClasses="character",fileEncoding="UTF-8",comment.char="")[[1L]] else character()
  options(device=function(...) make_png("rplot-%03d.png"))
  for (expr in parse(file="manual.R",encoding="UTF-8")) {
    r <- withVisible(eval(expr,envir=.GlobalEnv))
    if(r$visible) print(r$value)
  }
  while(grDevices::dev.cur()>1L) grDevices::dev.off()
  quit(save="no",status=0L)
}

datos <- read_data()
A <- pick("treatment"); B <- pick("factor"); blk <- pick("block"); st <- pick("stratum")
unit <- pick("unit"); w <- pick("whole"); when <- pick("time")
transform <- parms[["transform"]]
responses <- as.integer(strsplit(parms[["responses"]],",",fixed=TRUE)[[1]])
collapse_rows <- identical(parms[["aggregate"]],"true")
defs <- list(sqrt=c("sqrt(x + 0.5)","raíz de x + 0,5"),log=c("log(x + 1)","ln(x + 1)"),
             asin=c("asin(sqrt(x))","arcoseno de raíz"),percent=c("asin(sqrt(x / 100))","arcoseno de raíz del porcentaje"))
apply_trans <- function(x){
  if (transform=="none") return(x)
  fuera <- switch(transform,sqrt=x < -.5,log=x<= -1,asin=x<0|x>1,percent=x<0|x>100,
   log10=x<=0,asinh=!is.finite(x),inverse=x==0,log1p=x<= -1,square=!is.finite(x),rank=!is.finite(x),stop("Transformación no válida."))
  if (any(fuera)) stop("Hay valores fuera del dominio de la transformación elegida; no se eliminaron automáticamente.")
  switch(transform,sqrt=sqrt(x+.5),log=log1p(x),asin=asin(sqrt(x)),percent=asin(sqrt(x/100)),
   log10=log10(x),asinh=asinh(x),inverse=1/x,log1p=log1p(x),square=x^2,rank=rank(x))
}
emit <- function(type, ...) {
  fields <- vapply(list(...),function(x) utils::URLencode(enc2utf8(as.character(x)),
    reserved=TRUE,repeated=TRUE),"")
  cat(paste(c("@@lemarlab",type,fields),collapse="|"),"\n",sep="")
}
note <- function(level,text){emit("aviso",level,text);cat("Aviso:",text,"\n")}
plot_num <- 0L
vector_num <- 0L
plot_one <- function(fn, level){
  if(plot_num>=40L) return(invisible(FALSE))
  plot_num <<- plot_num+1L
  file <- sprintf("rplot-%03d.png",plot_num)
  tryCatch({
    make_png(file)
    tryCatch({graphics::par(las=1,mar=c(6,5,4,2)+.1,col.axis="#465f6b",fg="#223d49");fn()},
             finally=grDevices::dev.off())
    invisible(TRUE)
  },error=function(e){unlink(file);note(level,paste("Gráfico omitido:",conditionMessage(e)));invisible(FALSE)})
}
svg_one <- function(fn, label, level) {
  if (vector_num>=16L || !capabilities("cairo")) return(invisible(FALSE))
  vector_num <<- vector_num+1L
  file <- sprintf("public-%03d.svg",vector_num)
  tryCatch({
    grDevices::svg(file,width=9,height=5,bg="white")
    tryCatch({graphics::par(las=1,mar=c(6,5,4,2)+.1,col.axis="#465f6b",fg="#223d49");fn()},
             finally=grDevices::dev.off())
    emit("grafico",level,label,file)
  },error=function(e){unlink(file);note(level,paste("Gráfico SVG omitido:",conditionMessage(e)))})
}
fac <- function(i, name="Todos los registros"){
  if (i>0L) factor(trimws(datos[[i]]),exclude=c("",NA)) else factor(rep(name,nrow(datos)))
}
sum_stats <- function(x) c(n=length(x),media=mean(x),DE=sd(x),EE=sd(x)/sqrt(length(x)),
                          mediana=median(x),min=min(x),max=max(x),RIC=IQR(x))
model_rows <- function(a, level, labels, layer=""){
  for(i in seq_len(nrow(a))){
    eff <- trimws(rownames(a)[i])
    if(eff %in% names(labels)) eff <- labels[[eff]]
    if(nzchar(layer)) eff <- paste(layer,"·",eff)
    val <- function(name)if(name %in% names(a)) a[i,name] else NA_real_
    emit("anova",level,eff,val("Sum Sq"),val("Df"),val("Mean Sq"),val("F value"),val("Pr(>F)"),alpha)
  }
}
do_group <- function(g,level,variable,gLabel,fLabel){
  g <- droplevels(g)
  if (!nrow(g)) stop("No quedan observaciones completas.")
  cat("Filas completas antes de cualquier agrupamiento:",nrow(g),"\n")
  grouping <- NULL
  partitioned <- method=="split"
  repeated <- method=="repeated"
  if (partitioned) {
    # Parcela principal es un identificador, no un efecto fijo.
    g$unidad <- interaction(g$bloque,g$whole,drop=TRUE)
    groups <- unique(g[c("unidad","tratamiento")])
    if(anyDuplicated(groups$unidad))stop("Una parcela principal aparece asignada a más de un tratamiento A.")
    grouping <- interaction(g$unidad,g$factorB,drop=TRUE)
  } else if (unit>0L){
    g$unidad <- interaction(g$bloque,g$unit,drop=TRUE)
    if(repeated) {
      groups <- unique(g[c("unidad","tratamiento")])
      if(anyDuplicated(groups$unidad))stop("Cada sujeto debe conservar el mismo tratamiento en todos sus momentos.")
      grouping <- interaction(g$unidad,g$factorB,drop=TRUE)
    } else {
      groups <- unique(g[c("unidad","tratamiento","factorB")])
      if(anyDuplicated(groups$unidad))stop("La unidad seleccionada aparece en más de una combinación de factores. Revisá el identificador o el diseño.")
      grouping <- g$unidad
    }
  }
  if(!is.null(grouping)){
    cells <- split(seq_len(nrow(g)),grouping)
    duplication <- any(lengths(cells)>1L)
    if(duplication && !collapse_rows) stop("Hay más de una fila por unidad experimental (o unidad × tiempo/subparcela). Verificá el diseño o elegí promediar submuestras de forma explícita.")
    if(duplication){
      idx <- vapply(cells,function(ix) ix[1],integer(1L))
      y <- vapply(cells,function(ix) mean(g$y[ix]),numeric(1L))
      g <- droplevels(g[idx,,drop=FALSE]);g$y <- y;g$row <- NA_integer_
      note(level,paste("Se usó la media de submuestras como observación por unidad.",length(cells),"unidades/celdas; se transformó después de promediar."))
    } else if(!repeated&&!partitioned)
      note(level,paste(nrow(g),"unidades experimentales identificadas en este estrato."))
  }
  g$y <- apply_trans(g$y)
  if(any(!is.finite(g$y)))stop("La transformación produjo valores no finitos.")
  byB <- B>0L || repeated
  ntr <- nlevels(g$tratamiento)
  if(method!="descriptive" && ntr<2L)stop("Se requieren al menos dos tratamientos.")
  if(byB && (nlevels(g$factorB)<2L || any(table(g$tratamiento,g$factorB)==0)))stop("Se requieren al menos dos niveles y todas las combinaciones A × B.")
  labels <- c(tratamiento=gLabel,factorB=fLabel,bloque=if(blk>0L)names(datos)[blk] else "Bloque",
               "tratamiento:factorB"=paste(gLabel,"×",fLabel),Residuals="Residuos")
  agr <- if(byB) interaction(g$tratamiento,g$factorB,sep=" × ",drop=TRUE) else g$tratamiento
  xs <- split(g$y,agr)
  stats <- t(vapply(xs,sum_stats,numeric(8)))
  print(round(stats,3))
  for(j in seq_len(nrow(stats)))emit("descriptivo",level,rownames(stats)[j],stats[j,"n"],stats[j,"media"],stats[j,"DE"])
  hues <- grDevices::hcl.colors(length(xs),"Dark 3")
  title <- function(s)paste(s,"·",level)
  boxcall <- function(){boxplot(xs,las=2,main=title("Distribución por grupo"),ylab=variable,col="#c7e1ed")
    stripchart(xs,vertical=TRUE,method="jitter",add=TRUE,pch=16,col="#195572",cex=.55)}
  svg_one(boxcall,"Diagrama de caja con observaciones",level)
  plot_one(boxcall,level)
  if(length(responses)==1L && !partitioned && !repeated){
    plot_one(function(){hist(g$y,main=title("Histograma"),xlab=variable,col="#a3cce0")},level)
    plot_one(function(){plot(range(g$y),c(0,1),type="n",main=title("Distribución acumulada"),xlab=variable,ylab="Proporción acumulada")
      for(j in seq_along(xs))lines(ecdf(xs[[j]]),col=hues[j],lwd=2,do.points=FALSE)
      legend("bottomright",legend=names(xs),col=hues,lty=1,cex=.65)},level)
    if(any(is.finite(stats[,"DE"]))) plot_one(function(){dotchart(stats[,"DE"],labels=rownames(stats),main=title("Desvío estándar"),xlab="DE",pch=16,color="#19557a")},level)
    plot_one(function(){barplot(lengths(xs),col=hues,las=2,ylab="Observaciones válidas",main=title("Tamaño de muestra"))},level)
    plot_one(function(){probs <- seq(0,1,length.out=21); q <- vapply(xs,quantile,numeric(21L),probs=probs,names=FALSE)
      matplot(probs,q,type="l",lty=1,col=hues,xlab="Probabilidad",ylab=variable,main=title("Cuantiles por tratamiento"))
      legend("topleft",names(xs),lty=1,col=hues,cex=.67)},level)
    apt <- which(vapply(xs,function(x)length(unique(x))>1L,logical(1)))
    if(length(apt)){
      ds <- lapply(xs[apt],density)
      plot_one(function(){plot(range(unlist(lapply(ds,"[[","x"))),c(0,max(unlist(lapply(ds,"[[","y")))),type="n",main=title("Densidades"),xlab=variable,ylab="Densidad estimada")
        for(j in seq_along(ds)) lines(ds[[j]],col=hues[apt[j]],lwd=2)
        legend("topright",names(ds),col=hues[apt],lty=1,cex=.67)},level)
      plot_one(function(){plot(seq_along(xs),stats[,"media"],type="n",axes=FALSE,xlim=c(.5,length(xs)+.5),ylim=range(g$y),
        xlab="Tratamiento",ylab=variable,main=title("Violines y medianas"))
        axis(1,at=seq_along(xs),labels=names(xs),las=2);axis(2);box()
        for(k in seq_along(ds)){j<-apt[k];d<-ds[[k]];ix<-d$x>=min(xs[[j]]) & d$x<=max(xs[[j]]);w0<-.35*d$y[ix]/max(d$y)
          polygon(c(j-w0,rev(j+w0)),c(d$x[ix],rev(d$x[ix])),col=hues[j],border=NA)}
        points(seq_along(xs),stats[,"mediana"],pch=18)},level)
    }
    if(blk>0L)plot_one(function(){interaction.plot(g$bloque,g$tratamiento,g$y,type="b",col=hues,xlab="Bloque",
      ylab=variable,trace.label="Tratamiento",main=title("Perfil por bloque"))},level)
    if(all(!is.na(g$row))){
      extras <- setdiff(seq_along(datos),c(responses,A,B,blk,st,unit,w,when))
      for(j in head(extras,4L)){v <- asNum(datos[[j]][g$row]); ok <- is.finite(v);if(length(unique(v[ok]))<2L) next
        plot_one(function(){plot(v[ok],g$y[ok],col=hues[as.integer(agr[ok])],pch=16,main=title("Dispersión"),xlab=names(datos)[j],ylab=variable)
          legend("topright",names(xs),pch=16,col=hues,cex=.67)},level)}
    }
  }
  if(method=="descriptive")return(invisible(TRUE))
  if(method=="kruskal"){
    if(length(unique(g$y))<2L)stop("Kruskal–Wallis necesita variación en la respuesta.")
    k <- stats::kruskal.test(y~tratamiento,data=g);print(k)
    emit("prueba",level,"Kruskal–Wallis",k$parameter,k$statistic,k$p.value,alpha)
    return(invisible(TRUE))
  }
  if(blk>0L&&nlevels(g$bloque)<2L)stop("El modelo requiere al menos dos bloques.")
  fixed <- if(blk>0L) "bloque + " else ""
  if(repeated){
    if(!requireNamespace("nlme",quietly=TRUE))stop("Falta nlme en la biblioteca de R incluida.")
    if(any(table(g$unidad,g$factorB)>1L))stop("Se necesita una observación por sujeto y momento.")
    subjects <- unique(g[c("unidad","tratamiento")])
    if(any(table(subjects$tratamiento)<2L)||!any(table(g$unidad)>1L))stop("Se requieren al menos dos sujetos por tratamiento y medidas repetidas.")
    if(any(table(g$unidad,g$factorB)==0L))note(level,"Hay sujetos con momentos faltantes; el modelo mixto usa las observaciones disponibles.")
    contrasts(g$tratamiento) <- contr.sum(nlevels(g$tratamiento));contrasts(g$factorB) <- contr.sum(nlevels(g$factorB))
    fit <- nlme::lme(as.formula(paste0("y ~ ",fixed,"tratamiento*factorB")),random=~1|unidad,data=g,method="REML",na.action=na.fail)
    t <- anova(fit,type="marginal");print(t);print(nlme::VarCorr(fit))
    for(eff in setdiff(rownames(t),"(Intercept)"))emit("mixto",level,
      if(eff %in% names(labels)) labels[eff] else eff,t[eff,"numDF"],t[eff,"denDF"],t[eff,"F-value"],t[eff,"p-value"],alpha)
    note(level,"Modelo marginal REML con intercepto aleatorio por sujeto y varianza residual constante.")
    res <- residuals(fit,type="normalized")
    plot_one(function(){plot(fitted(fit),res,main=title("Residuos normalizados"),xlab="Ajustados",ylab="Residuos");abline(h=0,lty=2)},level)
    plot_one(function(){qqnorm(res,main=title("Q–Q"));if(sd(res)>0)qqline(res)},level)
    return(invisible(TRUE))
  }
  if(partitioned){
    if(any(table(g$unidad,g$factorB)!=1L))stop("Cada parcela principal debe contener exactamente una observación válida por nivel de B (tras promediar submuestras si se eligió).")
    uu <- unique(g[c("unidad","bloque","tratamiento")])
    rp <- table(uu$bloque,uu$tratamiento)
    if(any(rp==0)||length(unique(as.vector(rp)))!=1L)stop("El ANOVA de parcelas divididas requiere parcelas principales balanceadas por bloque y A.")
    if(nrow(uu)<=ntr+nlevels(g$bloque)-1L)stop("No hay grados de libertad de parcela principal.")
    fit <- aov(as.formula(paste0("y ~ ",fixed,"tratamiento*factorB + Error(unidad)")),data=g)
    t <- summary(fit);print(t)
    for(j in seq_along(t)){
      layer <- if(grepl("unidad",names(t)[j],fixed=TRUE)) "Parcela principal" else "Subparcela"
      model_rows(t[[j]][[1]],level,labels,layer)
    }
    note(level,"Diseño balanceado: el factor A usa el error de parcela principal; B y A×B, el de subparcela.")
    return(invisible(TRUE))
  }
  fit <- aov(as.formula(paste0("y ~ ",fixed,"tratamiento",if(byB) "*factorB" else "")),data=g)
  if(df.residual(fit)<1L||anyNA(coef(fit)))stop("El diseño no permite estimar todos los efectos y el error residual.")
  t <- anova(fit);print(t);model_rows(t,level,labels)
  counts <- if(byB)table(g$bloque,g$tratamiento,g$factorB) else table(g$bloque,g$tratamiento)
  balanced <- length(unique(as.vector(counts)))==1L
  if(!balanced)note(level,"Diseño desbalanceado: sumas de cuadrados secuenciales (tipo I); el orden de los términos importa.")
  resid <- residuals(fit)
  if(length(resid)>=3L&&length(resid)<=5000L&&sd(resid)>0){
    shp <- shapiro.test(resid);emit("supuesto",level,"Shapiro–Wilk de residuos","",shp$statistic,shp$p.value,alpha);print(shp)
  } else note(level,"Shapiro–Wilk requiere 3 a 5000 residuos con variación.")
  lev0 <- if(blk>0L)resid else g$y
  lev <- anova(lm(abs(lev0-ave(lev0,agr,FUN=median))~agr))
  if(all(lengths(xs)>=2L)&&is.finite(lev["agr","Pr(>F)"])){
    emit("supuesto",level,"Levene centrado en mediana","",lev["agr","F value"],lev["agr","Pr(>F)"],alpha)
    if(blk>0L)note(level,"Levene sobre residuos ajustados por bloque: orientativo.")
  }else note(level,"Levene no estimable con estos datos.")
  h <- stats[,"media"];sem <- stats[,"EE"]
  meanChart <- function(letters=NULL){v<-ifelse(is.finite(sem),sem,0);lim<-range(c(0,h-v,h+v));pad<-max(diff(lim)*.13,.001);
    x <- barplot(h,col="#24688a",names.arg=names(xs),las=2,ylim=lim+c(-pad,pad),ylab=variable,main=title("Medias ± error estándar"))
    ok <- which(v>0);if(length(ok))arrows(x[ok],h[ok]-v[ok],x[ok],h[ok]+v[ok],angle=90,code=3,length=.04)
    if(!is.null(letters))text(x,h+v,letters,pos=3,font=2)}
  comp <- c(duncan="Duncan",tukey="Tukey",lsd="LSD de Fisher")
  letters <- NULL
  if(method %in% names(comp)){
    if(!requireNamespace("agricolae",quietly=TRUE))stop("Falta agricolae en el motor R incluido.")
    pt <- t["tratamiento","Pr(>F)"]
    if(!is.finite(pt)||deviance(fit)<=0)note(level,"La comparación necesita error residual positivo.")
    else if(blk>0L&&!balanced)note(level,"La comparación de medias por bloques requiere balance; se muestra el ANOVA.")
    else if(method=="lsd"&&pt>=alpha)note(level,"LSD protegido: ANOVA de tratamiento no significativo; no se ejecutó.")
    else{
      fun <- switch(method,duncan=agricolae::duncan.test,tukey=agricolae::HSD.test,lsd=agricolae::LSD.test)
      z <- fun(fit,"tratamiento",alpha=alpha,group=TRUE)$groups
      if(!is.null(z)){print(z);letters <- as.character(z[names(xs),"groups"])
        for(j in seq_along(xs))emit("media",level,names(xs)[j],h[j],letters[j],variable,comp[[method]],alpha,stats[j,"DE"])}
    }
  }
  if(method=="factorial"){
    p <- t["tratamiento:factorB","Pr(>F)"]
    if(is.finite(p)&&p<alpha){
      if(!balanced||deviance(fit)<=0)note(level,"Interacción significativa: el desglose con Tukey pide balance y error residual positivo.")
      else if(requireNamespace("agricolae",quietly=TRUE)){
        ms <- deviance(fit)/df.residual(fit)
        for(b in levels(g$factorB)){
          g1<-droplevels(g[g$factorB==b,]);z<-agricolae::HSD.test(g1$y,g1$tratamiento,df.residual(fit),ms,alpha=alpha,group=TRUE)$groups
          if(is.null(z))next
          dest<-paste(level,"· B =",b)
          note(dest,"Tukey de A dentro de B, con el error residual del modelo completo; familias separadas por B.")
          d<-tapply(g1$y,g1$tratamiento,sd)
          for(j in seq_len(nrow(z)))emit("media",dest,rownames(z)[j],z[j,1],z$groups[j],variable,"Tukey",alpha,d[rownames(z)[j]])
        }
      } else note(level,"Interacción significativa: no se pudo cargar agricolae para el desglose.")
    }
  }
  plot_one(function(){meanChart(letters)},level)
  svg_one(function(){meanChart(letters)},"Medias ± EE y letras",level)
  plot_one(function(){plot(fitted(fit),resid,main=title("Residuos"),xlab="Ajustados",ylab="Residuos",pch=16);abline(h=0,lty=2)},level)
  plot_one(function(){qqnorm(resid,main=title("Q–Q normal"));if(sd(resid)>0)qqline(resid)},level)
  if(length(responses)==1L){
    plot_one(function(){plot(fitted(fit),g$y,main=title("Observado y ajustado"),xlab="Ajustados",ylab=variable,pch=16);abline(0,1,lty=2)},level)
    plot_one(function(){hist(resid,main=title("Distribución de residuos"),xlab="Residuo",col="#9bc6de")},level)
    plot_one(function(){boxplot(resid~agr,main=title("Residuos por grupo"),xlab="Grupo",ylab="Residuo",col=hues,las=2);abline(h=0,lty=2)},level)
    ck <- cooks.distance(fit);ok<-is.finite(ck)
    if(any(ok))plot_one(function(){plot(which(ok),ck[ok],type="h",main=title("Influencia"),xlab="Observación en el ajuste",ylab="Distancia de Cook")},level)
  }
  invisible(TRUE)
}
cat("TagoLab™ · R",as.character(getRversion()),"·",method,"· α =",alpha,"\n")
count <- 0L
for(response in responses) {
  variable <- names(datos)[response]
  if(transform!="none")variable<-paste(variable,"·",if(transform %in% names(defs)) defs[[transform]][2] else transform)
  y <- asNum(datos[[response]])
  bcol <- if(method=="repeated") when else B
  d <- data.frame(y=y,tratamiento=fac(A),bloque=fac(blk,"Sin bloque"),factorB=fac(bcol,"Sin segundo factor"),
    cond=fac(st),unit=fac(unit,"Sin unidad"),whole=fac(w,"Sin parcela"),row=seq_along(y))
  keep <- complete.cases(d) & is.finite(d$y)
  if(any(!keep))cat("Filas excluidas por faltante/no numérico en",variable,":",sum(!keep),"\n")
  d<-droplevels(d[keep,,drop=FALSE])
  if(!nrow(d)){note(variable,"No quedan observaciones completas y numéricas.");next}
  if(nlevels(d$cond)>16L){note(variable,"Se permiten hasta 16 estratos por variable.");next}
  for(s in levels(d$cond)){
    lev<-paste(variable,"·",s)
    cat("\n",lev,"\n",sep="")
    tryCatch({
      do_group(d[d$cond==s,,drop=FALSE],lev,variable,names(datos)[A],if(bcol>0L)names(datos)[bcol] else "Factor B")
      count <- count+1L
    },error=function(e)note(lev,paste("No se completó el análisis:",conditionMessage(e))))
  }
}
if(plot_num>=40L||vector_num>=16L)note("Límites de gráficos","Se alcanzó el máximo por ejecución. Para exportar los restantes, ejecutá menos variables o condiciones juntas.")
if(count==0L)quit(save="no",status=2L)
