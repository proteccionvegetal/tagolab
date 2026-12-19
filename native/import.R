options(encoding="UTF-8",warn=1)
x <- commandArgs(trailingOnly=TRUE)
if(length(x)!=3L)stop("Configuración de importación no válida.")
if(!requireNamespace("readxl",quietly=TRUE))stop("No se encontró readxl dentro de la biblioteca R incluida.")
if(x[2L]=="list"){
  tabs <- readxl::excel_sheets(x[1L])
  write.table(data.frame(tabs), "sheets.csv",row.names=FALSE,col.names=FALSE,
    quote=TRUE,sep=",",fileEncoding="UTF-8",qmethod="double")
}else{
  tab <- suppressWarnings(readxl::read_excel(x[1L],sheet=as.integer(x[3L]),col_types="text",
    n_max=20001L,trim_ws=TRUE,na=c(""),.name_repair="minimal"))
  if(nrow(tab)>20000L || ncol(tab)>128L)stop("Límite: 20.000 filas y 128 columnas.")
  if(nrow(tab)<1L || ncol(tab)<2L)stop("La hoja debe contener encabezados y datos.")
  write.table(tab,"data.csv",row.names=FALSE,col.names=TRUE,quote=TRUE,
    sep=",",na="",fileEncoding="UTF-8",qmethod="double")
}
