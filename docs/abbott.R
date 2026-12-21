# Abbott (1925), doi:10.1093/jee/18.2.265a.
abbott_pct <- function(tratado, testigo) {
  stopifnot(is.numeric(tratado), is.numeric(testigo), length(tratado) == length(testigo))
  resultado <- rep(NA_real_, length(tratado))
  valido <- is.finite(tratado) & is.finite(testigo) & tratado >= 0 & tratado <= 100 & testigo >= 0 & testigo < 100
  resultado[valido] <- 100 * (tratado[valido] - testigo[valido]) / (100 - testigo[valido])
  resultado
}

tagolab_abbott <- function(datos, tratamiento, momento, vivos, muertos, etiqueta, detalle=0L, serie=0L, ausentes=0L) {
  claves <- c(tratamiento, momento, vivos, muertos, detalle, serie, ausentes)
  claves <- claves[claves != 0L]
  stopifnot(length(claves) >= 4L, all(claves %in% seq_len(ncol(datos))), !anyDuplicated(claves))
  etiqueta <- tolower(trimws(etiqueta))
  if (length(etiqueta) != 1L || is.na(etiqueta) || !nzchar(etiqueta)) stop("Indicá el nombre del testigo.")
  texto <- function(i) trimws(as.character(datos[[i]]))
  opcional <- function(i) if (i) texto(i) else rep("", nrow(datos))
  conteo <- function(i) {
    x <- rep(0, nrow(datos))
    if (i) {
      z <- texto(i)
      x <- suppressWarnings(as.numeric(z))
      if (any(!is.finite(x) | x < 0 | x != trunc(x))) {
        stop(paste("La columna", names(datos)[i], "debe tener conteos enteros completos y no negativos."))
      }
    }
    x
  }
  nom <- texto(tratamiento)
  m <- texto(momento)
  d <- opcional(detalle)
  s <- opcional(serie)
  if (anyNA(c(nom,m,d,s)) || any(!nzchar(nom) | !nzchar(m)) ||
      (detalle && any(!nzchar(d))) || (serie && any(!nzchar(s)))) stop("Completá los nombres, la lectura y la serie seleccionada en todas las filas.")
  gr <- tolower(nom)
  ids <- function(x) match(x, unique(x))
  tramo <- paste(ids(s), ids(m), ids(d), sep=":")
  clave <- paste(tramo, ids(gr), sep=":")
  grupos <- split(seq_len(nrow(datos)), factor(clave, levels=unique(clave)))
  a <- conteo(vivos); b <- conteo(muertos); c <- conteo(ausentes)
  primero <- vapply(grupos, function(i) i[1L], 1L)
  suma <- function(x) vapply(grupos, function(i) sum(x[i]), 0)
  nv <- suma(a); nm <- suma(b); na <- suma(c)
  obs <- ifelse(nv+nm>0, 100*nm/(nv+nm), NA_real_)
  esTestigo <- gr[primero] == etiqueta
  tramos <- tramo[primero]
  indice <- match(tramos, tramos[esTestigo])
  mt <- obs[esTestigo][indice]
  corregida <- abbott_pct(obs,mt)
  corregida[esTestigo] <- NA_real_
  estado <- ifelse(esTestigo,"Testigo (referencia)",
    ifelse(is.na(obs),"No calculable: sin vivos ni muertos confirmados",
      ifelse(is.na(indice),"No calculable: falta testigo en la misma lectura",
        ifelse(is.na(mt),"No calculable: testigo sin vivos ni muertos confirmados",
          ifelse(mt==100,"No calculable: testigo con 100 % de mortalidad","Calculada")))))
  if (!ausentes) na[] <- NA_real_
  data.frame(serie=s[primero], lectura=m[primero], detalle=d[primero], tratamiento=nom[primero],
    vivos=nv, muertos=nm, no_encontrados=na, observada=obs, testigo=mt, abbott=corregida, estado=estado, row.names=NULL)
}

tagolab_emitir_abbott <- function(tabla) {
  for (i in seq_len(nrow(tabla))) {
    valores <- vapply(tabla[i,,drop=FALSE], function(x) {
      texto <- if (is.na(x)) "" else if(is.numeric(x)) format(x,digits=15L,scientific=FALSE,trim=TRUE,decimal.mark=".") else x
      utils::URLencode(texto,reserved=TRUE,repeated=TRUE)
    }, "")
    cat(paste(c("@@tagolab","abbott",valores),collapse="|"), "\n",sep="")
  }
  cat("Abbott (1925). Mortalidad observada = muertos / (vivos + muertos) x 100.\n")
  cat("Los no encontrados quedan separados. Testigo de la misma serie y lectura.\n")
}

# Las lecturas sin corrección conservan su lugar como NA; no se trazan como ceros.
tagolab_graficar_abbott <- function(tabla) {
  filas <- tabla$estado!="Testigo (referencia)"
  t <- tabla[filas,,drop=FALSE]
  if (!nrow(t)) return(invisible(NULL))
  for (serie in unique(t$serie)) {
    s <- t[t$serie==serie,,drop=FALSE]
    if (!any(is.finite(s$abbott))) next
    momentos <- unique(tabla[tabla$serie==serie,c("lectura","detalle"),drop=FALSE])
    mostrar <- function(x) ifelse(nzchar(x$detalle),paste(x$lectura,x$detalle,sep=" · "),x$lectura)
    todos <- seq_len(nrow(momentos))
    tratamiento <- tolower(s$tratamiento)
    nombres <- s$tratamiento[match(unique(tratamiento),tratamiento)]
    claves <- unique(tratamiento)
    etiquetas <- mostrar(momentos)
    col <- grDevices::hcl.colors(length(claves),"Dark 3")
    lim <- range(c(0,s$abbott),na.rm=TRUE)
    if (diff(lim)==0) lim <- c(-1,1)
    old <- graphics::par(mar=c(7,4.6,4,1.5))
    graphics::plot(todos,rep(0,length(todos)),type="n",ylim=lim,xaxt="n",
      xlab="",ylab="Mortalidad corregida (%)",
      main=if(nzchar(serie)) paste("Abbott ·",serie) else "Mortalidad corregida (Abbott)")
    graf <- unique(round(seq.int(1L,length(todos),length.out=min(length(todos),12L))))
    graphics::axis(1,at=graf,labels=etiquetas[graf],las=2,cex.axis=.75)
    graphics::mtext("Lectura",side=1,line=5.7)
    graphics::abline(h=0,col="gray65",lty=2)
    # Empareja lectura y detalle sin unirlos en una clave ambigua.
    ref <- paste(match(momentos$lectura,unique(momentos$lectura)),match(momentos$detalle,unique(momentos$detalle)),sep=":")
    actual <- paste(match(s$lectura,unique(momentos$lectura)),match(s$detalle,unique(momentos$detalle)),sep=":")
    for (i in seq_along(claves)) {
      k <- tratamiento==claves[i]
      y <- rep(NA_real_,length(todos))
      y[match(actual[k],ref)] <- s$abbott[k]
      graphics::lines(todos,y,type="b",lwd=2,pch=16,col=col[i])
    }
    graphics::legend("topright",legend=nombres,col=col,lwd=2,pch=16,cex=.75,bg="white")
    graphics::par(old)
  }
  invisible(NULL)
}
