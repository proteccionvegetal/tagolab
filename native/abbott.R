# Abbott (1925), J. Econ. Entomol. 18, 265–267.
options(encoding = "UTF-8", stringsAsFactors = FALSE)
calculate <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  control <- trimws(args[[1L]])
  sep <- if (args[[2L]] == "semicolon") ";" else ","
  d <- read.table("abbott-input.csv", header = TRUE, sep = sep,
                  colClasses = "character", fileEncoding = "UTF-8-BOM",
                  comment.char = "", quote = '"', check.names = FALSE,
                  nrows = 20001L)
  names(d) <- tolower(trimws(names(d)))
  required <- c("lectura", "tratamiento", "muertos", "vivos")
  if (anyDuplicated(names(d)) || !all(required %in% names(d)))
    stop("El CSV debe incluir lectura, tratamiento, muertos y vivos.", call. = FALSE)
  if (!nrow(d) || nrow(d) > 20000L)
    stop("Ingresá entre 1 y 20.000 filas.", call. = FALSE)
  d <- d[required]
  d$lectura <- trimws(d$lectura)
  d$tratamiento <- trimws(d$tratamiento)
  for (column in c("muertos", "vivos")) {
    values <- trimws(d[[column]])
    parsed <- suppressWarnings(as.numeric(values))
    bad <- which(is.na(values) | !grepl("^[0-9]+$", values) |
                 !is.finite(parsed) | parsed > 1e9)
    if (length(bad))
      stop(sprintf("Fila de datos %d: %s debe ser un conteo entero no negativo.", bad[1], column), call. = FALSE)
    d[[column]] <- parsed
  }
  bad <- which(is.na(d$lectura) | !nzchar(d$lectura) |
               is.na(d$tratamiento) | !nzchar(d$tratamiento) |
               d$muertos + d$vivos == 0)
  if (length(bad))
    stop(sprintf("Fila de datos %d: completá la lectura y el tratamiento y verificá que haya insectos evaluados.", bad[1]), call. = FALSE)
  d$is_control <- tolower(d$tratamiento) == tolower(control)
  d$tratamiento[d$is_control] <- control
  times <- unique(d$lectura)
  treatments <- unique(d$tratamiento[!d$is_control])
  if (!length(treatments)) stop("Agregá al menos un tratamiento además del testigo.", call. = FALSE)
  tab <- aggregate(cbind(muertos, vivos) ~ lectura + tratamiento + is_control, d, sum)
  tab <- tab[order(match(tab$lectura, times), tab$is_control == FALSE,
                   match(tab$tratamiento, treatments)), ]
  tab$n_evaluados <- tab$muertos + tab$vivos
  tab$mortalidad_pct <- 100 * tab$muertos / tab$n_evaluados
  checks <- tab[tab$is_control, ]
  tab$testigo_pct <- checks$mortalidad_pct[match(tab$lectura, checks$lectura)]
  eligible <- !tab$is_control & !is.na(tab$testigo_pct) & tab$testigo_pct < 100
  tab$abbott_pct <- NA_real_
  tab$abbott_pct[eligible] <- 100 * (tab$mortalidad_pct[eligible] - tab$testigo_pct[eligible]) /
                            (100 - tab$testigo_pct[eligible])
  tab$estado <- ifelse(tab$is_control, "Testigo",
                       ifelse(is.na(tab$testigo_pct), "Sin testigo en la lectura",
                              ifelse(tab$testigo_pct == 100, "Testigo con 100% de mortalidad",
                                     ifelse(tab$abbott_pct < 0, "Mortalidad menor que en el testigo", "Calculado"))))
  cols <- c(required, "n_evaluados", "mortalidad_pct", "testigo_pct", "abbott_pct", "estado")
  write.csv(tab[cols], "abbott-output.csv", row.names = FALSE, na = "", fileEncoding = "UTF-8")
  if (!any(eligible)) return(invisible(NULL))

  pal <- hcl.colors(length(treatments), "Dark 3")
  graph <- function() {
    png("abbott.png", width = 1200, height = 780, res = 125, bg = "white")
    on.exit(dev.off())
    v <- tab$abbott_pct[eligible]
    par(mar = c(6, 4.6, 3, 1))
    plot(NA, xlim = c(.5, length(times) + .5), ylim = range(c(0, 100, v)),
         xaxt = "n", xlab = "", ylab = "Mortalidad corregida (%)",
         main = "Corrección de Abbott por lectura")
    ticks <- unique(round(seq(1, length(times), length.out = min(12L, length(times)))))
    axis(1, at = ticks, labels = times[ticks], las = 2, cex.axis = .8)
    abline(h = 0, lty = "dashed", col = "grey55")
    mtext("Lectura (orden del archivo)", side = 1, line = 5)
    for (i in seq_along(treatments)) {
      data <- tab[tab$tratamiento == treatments[[i]], ]
      values <- data$abbott_pct[match(times, data$lectura)]
      lines(seq_along(times), values, type = "b", pch = (i - 1L) %% 25L,
            lwd = 2, col = pal[[i]])
    }
    if (length(treatments) <= 12L)
      legend("topright", legend = treatments, col = pal, lty = 1,
             pch = (seq_along(treatments) - 1L) %% 25L, cex = .72, bg = "white")
  }
  graph()
}
tryCatch(calculate(), error = function(e) {
  message(conditionMessage(e))
  quit(save = "no", status = 1L)
})
