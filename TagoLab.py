from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import base64, csv, io, json, os, subprocess, tempfile, uuid
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
RHOME = ROOT / "R"
PORT = 18465
def run_r(script, folder, *args):
    return subprocess.run([str(RHOME/"bin/x64/Rscript.exe"), "--vanilla", str(ROOT/"native"/script), *args], cwd=folder, capture_output=True, timeout=120, env={**os.environ,"R_HOME":str(RHOME),"LC_ALL":"English_United States.utf8"}, creationflags=subprocess.CREATE_NO_WINDOW)
def read_csv(path):
    with path.open(encoding="utf-8-sig",newline="") as f: return list(csv.reader(f))
def image_url(path, mime):
    return "data:"+mime+";base64,"+base64.b64encode(path.read_bytes()).decode()
uploads = tempfile.TemporaryDirectory(prefix="TagoLab-imagenes-")
class Preview(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw): super().__init__(*args,directory=str(ROOT/"static"),**kw)
    def do_POST(self):
        origin=f"http://127.0.0.1:{self.server.server_port}"
        if self.headers.get("Origin")!=origin or self.headers.get("Host")!=urlsplit(origin).netloc: return self.send_error(403)
        try:
            size=int(self.headers.get("Content-Length",0))
            if not 0<size<=32*1024**2: raise ValueError("El archivo supera el tamaño permitido.")
            raw=self.rfile.read(size)
            with tempfile.TemporaryDirectory() as tmp:
                d=Path(tmp)
                if self.path == "/api/abbott":
                    q = json.loads(raw)
                    data, control, separator = q["Csv"], q["Control"], q["Separator"]
                    if not isinstance(data, str) or not data.strip() or len(data.encode("utf-8")) > 4 * 1024**2:
                        raise ValueError("Cargá una tabla CSV de hasta 4 MiB.")
                    if not isinstance(control, str) or not control.strip() or len(control) > 120:
                        raise ValueError("Escribí el nombre del testigo.")
                    if separator not in ("semicolon", "comma"):
                        raise ValueError("Elegí el separador del CSV.")
                    (d / "abbott-input.csv").write_bytes(data.encode("utf-8"))
                    result = run_r("abbott.R", d, control.strip(), separator)
                    if result.returncode:
                        raise ValueError(result.stderr.decode("utf-8", "replace").strip()[-1200:]
                                         or "R no pudo completar el cálculo de Abbott.")
                    chart = d / "abbott.png"
                    out = {"Rows": read_csv(d / "abbott-output.csv")[1:],
                           "Plot": image_url(chart, "image/png") if chart.is_file() else None}
                elif self.path in ("/api/workbook","/api/read-sheet"):
                    ext=self.headers.get("X-LEMAR-Excel")
                    if ext not in ("xls","xlsx"): raise ValueError("Formato de Excel incorrecto.")
                    file=d/("libro."+ext); file.write_bytes(raw)
                    listing=self.path.endswith("/workbook")
                    idx=int(self.headers.get("X-Hoja","1"))
                    result=run_r("import.R",d,str(file),"list" if listing else "read",str(idx))
                    if result.returncode: raise ValueError("Revisá que el libro abra en Excel y que la hoja tenga encabezados.")
                    data=read_csv(d/("sheets.csv" if listing else "data.csv"))
                    out={"Sheets":[r[0] for r in data],"Id":"local"} if listing else {"Headers":data[0],"Rows":data[1:]}
                elif self.path=="/api/image":
                    formats = {"image/png":".png", "image/jpeg":".jpg", "image/webp":".webp"}
                    ext = formats.get(self.headers.get_content_type())
                    if not ext or size > 10*1024**2:
                        raise ValueError("Elegí una imagen PNG, JPEG o WebP de hasta 10 MiB.")
                    name = uuid.uuid4().hex + ext
                    (Path(uploads.name)/name).write_bytes(raw)
                    out = {"Id":name}
                elif self.path in ("/api/run","/api/script"):
                    q=json.loads(raw)
                    method = q["Method"]
                    guided = method in ("descriptive","anova","factorial","tukey","duncan","lsd","kruskal","split","repeated")
                    if not guided and method not in ("image","code"):
                        raise ValueError("Método desconocido.")
                    if method == "code":
                        if q.get("ConfirmCode") is not True or self.path != "/api/run":
                            raise ValueError("Confirmá que revisaste el código R antes de ejecutarlo.")
                        (d/"manual.R").write_text(q["Code"],encoding="utf-8")
                    if q.get("Headers"):
                        with (d/"data.csv").open("w",encoding="utf-8",newline="") as f:
                            w=csv.writer(f); w.writerow(q["Headers"]); w.writerows(q["Rows"])
                    paths=[]
                    for name in q.get("Images",[])[:100]:
                        path=Path(uploads.name)/name
                        if path.name == name and path.parent == Path(uploads.name) and path.is_file():
                            paths.append([path.as_posix()])
                    if paths:
                        with (d/"images.csv").open("w",encoding="utf-8",newline="") as f:
                            csv.writer(f).writerows(paths)
                    conf={"method":method}
                    if guided:
                        conf.update({k.lower():str(int(q[k])+1) for k in ("Treatment","Block","Stratum","Unit","Whole","Time","Factor")})
                        conf.update(responses=",".join(str(int(i)+1) for i in q["Responses"]),alpha=str(float(q["Alpha"])),aggregate=str(q["Aggregate"]).lower(),transform=q["Transform"])
                    with (d/"settings.tsv").open("w",encoding="utf-8",newline="") as f:
                        csv.writer(f,delimiter="\t").writerows(conf.items())
                    if self.path == "/api/script":
                        script = ["local({", "old <- getwd()", "on.exit(setwd(old))", 'dir <- tempfile("TagoLab-"); dir.create(dir); setwd(dir)']
                        for name in ("data.csv","settings.tsv"):
                            data=(d/name).read_bytes()
                            script.append('writeBin(as.raw(c('+','.join(str(b) for b in data)+')), "'+name+'")')
                        script.append((ROOT/"native"/"analysis.R").read_text(encoding="utf-8"))
                        out={"Script":"\n".join(script+["})"])}
                    else:
                        result=run_r("analysis.R",d)
                        out={"Text":result.stdout.decode("utf-8","replace"),"Version":(d/"version.txt").read_text().strip(),"Fail":bool(result.returncode),"Error":result.stderr.decode("utf-8","replace")[-1600:],"Plots":[image_url(p,"image/png") for p in sorted(d.glob("rplot-*.png"))],"Vectors":{p.name:image_url(p,"image/svg+xml") for p in d.glob("*.svg")}}
                else: raise ValueError("Función disponible en la aplicación de escritorio.")
            code=200
        except Exception as e: out={"Error":str(e)}; code=400
        body=json.dumps(out).encode(); self.send_response(code); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
if __name__ == "__main__":
    import webbrowser
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Preview)
    except OSError as error:
        if getattr(error, "winerror", None) != 10048:
            raise
        from urllib.request import urlopen
        with urlopen(f"http://127.0.0.1:{PORT}/",timeout=3) as home:
            if b'<title>TagoLab' not in home.read():
                raise RuntimeError("El puerto de TagoLab está ocupado por otro programa.")
        webbrowser.open(f"http://127.0.0.1:{PORT}/")
    else:
        webbrowser.open(f"http://127.0.0.1:{PORT}/")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
