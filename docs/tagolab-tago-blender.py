"""Build Tago in Blender: blender -b -t 4 --python tagolab-tago-blender.py.
For the facial projection, save the Terapéutica Vegetal cover as portada.png:
https://lemarscience.github.io/proteccion-vegetal/imagenes/terapeutica.png
Run from a directory containing site/; the Blender scene is saved beside it."""
import bpy, math, gzip, json
from mathutils import Vector, Matrix
from math import pi
from pathlib import Path
out=Path.cwd()
# Reference: Terapéutica Vegetal cover, Protección Vegetal.
# Keep a local portada.png in the build directory to project the original skin/facial-hair colors.
refPath=out/"portada.png"
reference=None
bpy.ops.wm.read_factory_settings(use_empty=True)
if refPath.exists():
    ref=bpy.data.images.load(str(refPath))
    ref.colorspace_settings.name="sRGB"
    import array
    refPixels=array.array("f",[0])*(ref.size[0]*ref.size[1]*4)
    ref.pixels.foreach_get(refPixels)
    reference=(ref.size[0],ref.size[1],refPixels)
    ref.pack();ref.use_fake_user=True


# Anatomical pivots in Blender coordinates. Front points toward negative Y.
nodes={}
# World positions are also exported as local transforms for the browser.
def joint(name,loc,parent=None):
    n=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(n)
    n.empty_display_size=.045;n.parent=nodes.get(parent);n["world"]=list(loc)
    n.location=Vector(loc)-(Vector(n.parent["world"]) if n.parent else Vector())
    nodes[name]=n
joint("body",(0,0,1.09))
HEAD_DROP=.068
joint("head",(0,-.005,2.14-HEAD_DROP),"body")
joint("neck",(0,-.005,2.14-HEAD_DROP),"body")
joint("portrait",(0,-.005,2.14-HEAD_DROP),"head")
joint("armR",(.31,0,1.99),"body")
joint("foreR",(.49,-.045,1.64),"armR")
joint("handR",(.385,-.29,1.565),"foreR")
joint("armL",(-.31,0,1.99),"body")
joint("foreL",(-.475,-.04,1.59),"armL")
joint("handL",(-.28,-.30,1.49),"foreL")
book_pivot=Vector((-.104,-.361,1.563))
book_basis=Matrix.Rotation(-.83,3,"X")@Matrix.Rotation(-.10,3,"Y")
def paper_world(x,y,z):return book_pivot+book_basis@Vector((x,y,z))
joint("book",book_pivot,"body")
joint("page",paper_world(-.124,-.002,0),"book")
for i in range(10):joint("noteInk"+str(i),book_pivot,"book")
joint("legR",(.16,0,1.15))
joint("legL",(-.16,0,1.15))

hexes={"skin":"bf866b","cheek":"c28670","nose":"bd7a61","crease":"9e5a44","ear":"ab6b52",
"beard":"7d7468","beardL":"b2a69a","brow":"604536","hair":"776e60","white":"dbc6b4","iris":"53634a","pupil":"1f2a24","glint":"ffffff",
"lips":"9b5544","mouth":"442824","teeth":"ebe4d1","tongue":"ba695c","cap":"a08865","capBand":"b59b77","capBadge":"ae9370","leaf":"354634",
"shirt":"d4b78b","seam":"b29871","vest":"47513e","vestDark":"353d30","vestBorder":"5e6852","zip":"c6b990","dark":"3d4532","pants":"595944","pocket":"686750","boots":"68513a","sole":"352d25","lace":"998467",
"book":"5a3d2b","paper":"fff2cf","paperSide":"cdb88f","ink":"577165","pencil":"dbaa48","binding":"a48052","corrected":"7b4137","graph":"b9c3ac","cord":"8d392c"}
hexes.update({"shirt":"b6a38a","seam":"98816a","collar":"c0ab91","cuff":"a68f75",
 "vest":"394135","vestDark":"282f25","vestEdge":"66705d","vestPocket":"444c3b",
 "pants":"5a5946","pantsPocket":"62624f","pantsEdge":"73725c",
 "boots":"654e3e","sole":"3c362e","lace":"8d775e",
 "foreSkin":"bc876c","finger":"be876d","nail":"c69582","neckSkin":"bc8d76"})

mats={}
def lin(n):return n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4
for name,hex in hexes.items():
    rgb=[int(hex[i:i+2],16)/255 for i in (0,2,4)]
    m=bpy.data.materials.new(name);m.diffuse_color=(*[lin(c) for c in rgb],1)
    mats[name]=m
parts=[]
def finish(o,name,mat,node,smooth=True):
    o.name=name;o.data.materials.append(mats[mat])
    for p in o.data.polygons:p.use_smooth=smooth
    o.parent=nodes[node]
    o.location-=Vector(nodes[node]["world"])
    parts.append((o,node,mat))
    return o
def ell(name,loc,scale,mat,node,seg=12,rings=8,rot=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=rings,location=loc)
    o=bpy.context.object;o.scale=scale
    if rot:o.rotation_euler=rot
    return finish(o,name,mat,node)
def box(name,loc,sizes,mat,node,bevel=.015,rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.dimensions=sizes
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if rot:o.rotation_euler=rot
    if bevel:
        mod=o.modifiers.new("Cantos redondeados","BEVEL");mod.width=bevel;mod.segments=2
        mod=o.modifiers.new("Normales de superficie","WEIGHTED_NORMAL")
    return finish(o,name,mat,node,False)
def capsule(name,a,b,r,mat,node,depth=1):
    a,b=Vector(a),Vector(b);axis=b-a
    q=Vector((0,0,1)).rotation_difference(axis.normalized())
    return ell(name,(a+b)/2,(r,r*depth,axis.length/2+r*.66),mat,node,12,8,q.to_euler())
def lathe(name,rings,mat,node,segments=20):
    v=[];faces=[]
    for z,w,d,y in rings:
        for i in range(segments):
            a=2*pi*i/segments;v.append((w*math.cos(a),y+d*math.sin(a),z))
    faces.append(tuple(reversed(range(segments))))
    for j in range(len(rings)-1):
        for i in range(segments):
            k=j*segments+i;l=j*segments+(i+1)%segments
            faces.append((k,l,l+segments,k+segments))
    faces.append(tuple((len(rings)-1)*segments+i for i in range(segments)))
    me=bpy.data.meshes.new(name);me.from_pydata(v,[],faces);me.update()
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o)
    return finish(o,name,mat,node)
def seam(name,a,b,r,mat,node):return capsule(name,a,b,r,mat,node,1)

# Tailored garment surfaces, with varying cross-sections instead of stretched primitives.
def surface(name,v,faces,mat,node,smooth=True):
    me=bpy.data.meshes.new(name);me.from_pydata(v,[],faces);me.update()
    ob=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(ob)
    return finish(ob,name,mat,node,smooth)

def rings_to_mesh(name,rings,mat,node,smooth=True):
    n=len(rings[0]);v=[tuple(p) for r in rings for p in r];faces=[tuple(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple((len(rings)-1)*n+i for i in range(n)))
    return surface(name,v,faces,mat,node,smooth)

def profile(name,rows,mat,node,folds=0,sides=22):
    # rows: height, lateral radius, depth radius, center x, center y.
    rs=[]
    for x,y in zip(rows,rows[1:]):
        for j in range(2):
            t=j/2
            rs.append(tuple(a+(b-a)*t for a,b in zip(x,y)))
    rs.append(rows[-1])
    rings=[]
    for z,rx,ry,cx,cy in rs:
        ring=[]
        for i in range(sides):
            a=2*pi*i/sides
            fold=folds*(.52*math.sin(4*a+13*z)+.31*math.sin(7*a-19*z)+.17*math.sin(2*a+35*z))
            d=1+fold
            ring.append((cx+rx*math.cos(a)*d,cy+ry*math.sin(a)*d,z))
        rings.append(ring)
    return rings_to_mesh(name,rings,mat,node)

def cloth_tube(name,a,b,shape,mat,node,sides=18,folds=.05,flat=1):
    a,b=Vector(a),Vector(b)
    axis=(b-a).normalized()
    u=axis.cross(Vector((0,-1,0))).normalized()
    v=axis.cross(u).normalized()
    rings=[]
    for t,radius in shape:
        center=a.lerp(b,t);ring=[]
        for i in range(sides):
            theta=2*pi*i/sides
            f=1+folds*(.65*math.sin(4*theta+9*t)+.35*math.cos(7*theta-14*t))
            ring.append(center+f*radius*(u*math.cos(theta)+v*math.sin(theta)*flat))
        rings.append(ring)
    return rings_to_mesh(name,rings,mat,node)

def curve_mesh(name,points,r,mat,node,sides=7):
    points=list(map(Vector,points));rings=[]
    for i,p in enumerate(points):
        axis=(points[min(len(points)-1,i+1)]-points[max(0,i-1)]).normalized()
        ref=Vector((0,0,1)) if abs(axis.z)<.88 else Vector((1,0,0))
        u=axis.cross(ref).normalized();v=axis.cross(u).normalized()
        rings.append([p+r*(u*math.cos(2*pi*j/sides)+v*math.sin(2*pi*j/sides)) for j in range(sides)])
    return rings_to_mesh(name,rings,mat,node)

def tailored_panel(name,points,depth,mat,node,rounding=.009):
    # Closed polygon in the front plane with real edge bevels.
    ring1=[tuple(p) for p in points]
    area=sum(a[0]*b[2]-b[0]*a[2] for a,b in zip(ring1,ring1[1:]+ring1[:1]))
    if area<0:ring1.reverse()
    ring2=[(x,y+depth,z) for x,y,z in ring1]
    n=len(ring1);faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    for i in range(n):
        j=(i+1)%n;faces.append((i,i+n,j+n,j))
    o=surface(name,ring1+ring2,faces,mat,node,False)
    if rounding:
        m=o.modifiers.new("Cantos de costura","BEVEL");m.width=rounding;m.segments=2
        m=o.modifiers.new("Normales del panel","WEIGHTED_NORMAL")
    return o

def shoulder_yoke(q):
    # A continuous tailored shoulder cap under the sleeve rather than two disconnected deltoid humps.
    # Geometry is tied to the torso; the sleeve still pivots at the unchanged glenohumeral joint.
    shapes=[
      (.078,.006,2.041,.105,.080),(.123,.007,2.031,.110,.082),
      (.168,.010,2.015,.122,.083),(.209,.012,2.000,.128,.083),
      (.252,.013,1.981,.121,.080),(.286,.013,1.969,.109,.077),
      (.313,.010,1.955,.100,.075),(.337,.008,1.939,.086,.073),
      (.353,.006,1.918,.068,.055),(.360,.005,1.901,.048,.043)
    ]
    rings=[]
    for i,(x,y,z,ry,rz) in enumerate(shapes):
        ring=[]
        for k in range(24):
            t=2*pi*k/24
            fold=1+.023*math.sin(3*t+i*.41)
            side=math.cos(t);height=math.sin(t)*q
            ring.append((x*q,y+ry*side*fold,z+rz*height*fold))
        rings.append(ring)
    return rings_to_mesh("Canesú: caída desde clavícula a sisa",rings,"vest","body")

# Chest narrows into the waist. A separate shirt placket sits in the vest opening.
profile("Camisa entallada",[
 (1.13,.220,.137,0,.015),(1.23,.235,.149,0,.008),(1.38,.246,.158,0,.003),
 (1.53,.248,.153,0,.004),(1.73,.265,.155,0,.009),(1.91,.304,.147,0,.012),
 (1.997,.292,.129,0,.011),(2.045,.242,.122,0,.007),(2.088,.153,.106,0,.002),(2.127,.110,.091,0,0),(2.144,.090,.078,0,.003)
],"shirt","body",.033)
profile("Chaleco de lona",[
 (1.155,.225,.151,0,.008),(1.199,.238,.160,0,.006),(1.32,.247,.164,0,.004),
 (1.47,.250,.164,0,.003),(1.66,.258,.164,0,.004),(1.81,.283,.168,0,.008),
 (1.93,.310,.163,0,.011),(2.012,.294,.137,0,.011),(2.057,.212,.121,0,.013)
],"vest","body",.030)
# Panel represents the shirt triangle, with narrow stitched vest edges on both sides.
tailored_panel("Abertura de camisa",[
 (-.131,-.117,2.068),(-.076,-.147,1.980),(-.033,-.172,1.896),(0,-.176,1.864),
 (.040,-.171,1.904),(.081,-.150,1.987),(.128,-.119,2.068),
 (.064,-.108,2.132),(-.061,-.108,2.132)],.021,"shirt","body",.005)
for q in (-1,1):
    shoulder_yoke(q)
    # Low-relief stitched rim along the front of the armhole. Upper seam follows the yoke, lower fades into the vest.
    curve_mesh("Pespunte de sisa",[(.260*q,-.046,2.051),(.287*q,-.069,2.028),
      (.298*q,-.085,2.003),(.299*q,-.096,1.970),(.290*q,-.105,1.932),
      (.277*q,-.111,1.887)],.0028,"vestEdge","body")
    tailored_panel("Punta de cuello",[
 (.015*q,-.148,2.041),(.079*q,-.114,2.145),(.137*q,-.112,2.097),(.095*q,-.159,1.989),(.043*q,-.173,2.011)
 ],.014,"collar","body",.007)
    curve_mesh("Vivo recortado del chaleco",[(.136*q,-.123,2.068),(.104*q,-.149,2.014),(.066*q,-.166,1.956),(.025*q,-.177,1.899)],.010,"vestDark","body")
    curve_mesh("Costura longitudinal",[(.213*q,-.074,1.218),(.227*q,-.071,1.415),(.245*q,-.093,1.653),(.263*q,-.098,1.827),(.268*q,-.100,1.949)],.004,"vestEdge","body")
    curve_mesh("Dobladillo curvo",[(.022*q,-.157,1.179),(.103*q,-.153,1.166),(.182*q,-.12,1.171),(.221*q,-.074,1.201)],.006,"vestDark","body")
    # Functional pockets: fabric shapes with topstitched borders, not inflated boxes.
    coords=[(.070*q,-.151,1.823),(.208*q,-.102,1.842),(.221*q,-.110,1.698),(.160*q,-.142,1.675),(.074*q,-.157,1.692)]
    tailored_panel("Bolsillo de pecho",[(x,y-.012,z) for x,y,z in coords],.027,"vestPocket","body",.009)
    tailored_panel("Solapa curva de pecho",[
      (.068*q,-.175,1.856),(.208*q,-.126,1.873),(.214*q,-.132,1.814),
      (.142*q,-.160,1.798),(.069*q,-.174,1.811)],.019,"vest","body",.010)
    curve_mesh("Pespunte de solapa",[(.072*q,-.176,1.812),(.143*q,-.163,1.802),(.207*q,-.135,1.815)],.003,"vestEdge","body")
    ell("Remache patinado",(.142*q,-.173,1.824),(.011,.008,.010),"zip","body",10,6)
    coords2=[(.093*q,-.146,1.370),(.217*q,-.107,1.391),(.215*q,-.111,1.261),(.156*q,-.137,1.240),(.094*q,-.153,1.268)]
    tailored_panel("Bolsillo de cintura",[(x,y-.012,z) for x,y,z in coords2],.023,"vestPocket","body",.010)
    curve_mesh("Boca de bolsillo",[(.098*q,-.161,1.373),(.155*q,-.154,1.381),(.210*q,-.124,1.388)],.006,"vestDark","body")
curve_mesh("Cierre con cinta",[(0,-.163,1.192),(0,-.170,1.45),(0,-.169,1.72),(0,-.176,1.894)],.011,"dark","body")
curve_mesh("Dientes del cierre",[(0,-.175,1.218),(0,-.181,1.48),(0,-.179,1.72),(0,-.185,1.87)],.0027,"vestEdge","body")
box("Tirador pequeño",(0,-.193,1.79),(.018,.010,.041),"zip","body",.005)
for z,y in [(2.018,-.167),(1.956,-.176)]:
    ell("Botón de camisa",(0,y,z),(.009,.006,.009),"seam","body",9,6)
ell("Parche hoja discreto",(-.185,-.129,1.935),(.050,.009,.024),"capBadge","body",16,8,rot=(0,.19,-.30))
ell("Hoja bordada",(-.185,-.141,1.935),(.026,.004,.010),"leaf","body",12,6,rot=(0,.51,-.30))

profile("Cadera y asiento del pantalón",[
 (1.025,.157,.107,0,.013),(1.07,.232,.139,0,.017),(1.15,.243,.153,0,.012),
 (1.235,.239,.149,0,.010),(1.263,.223,.139,0,.006)
],"pants","body",.025)
curve_mesh("Bragueta cosida",[(.010,-.117,1.069),(.018,-.149,1.138),(.018,-.142,1.219)],.0036,"pantsEdge","body")
for q,side,upper,elbow,wrist in [
    (1,"R",(.31,0,1.99),(.49,-.045,1.64),(.385,-.29,1.565)),
    (-1,"L",(-.31,0,1.99),(-.475,-.04,1.59),(-.28,-.30,1.49))]:
    arm,fore,hand,leg=["arm"+side,"fore"+side,"hand"+side,"leg"+side]
    cloth_tube("Manga con caída natural",upper,elbow,[(-.21,.032),(-.15,.049),(-.075,.063),(0,.072),(.09,.082),(.19,.094),(.29,.103),(.43,.100),(.57,.096),(.73,.087),(.88,.091),(1.04,.079),(1.18,.062)],"shirt",arm,20,.061,.93)
    a,b=Vector(elbow),Vector(wrist)
    cloth_tube("Manga doblada",elbow,wrist,[(-.13,.066),(-.07,.084),(.06,.089),(.21,.085),(.35,.083),(.49,.076),(.58,.071)],"shirt",fore,20,.071,.93)
    cloth_tube("Puño enrollado y pespunte",elbow,wrist,[(.43,.071),(.475,.080),(.53,.082),(.58,.079),(.625,.072)],"cuff",fore,20,.044,.95)
    cloth_tube("Antebrazo",elbow,wrist,[(.50,.056),(.57,.063),(.67,.061),(.77,.056),(.89,.048),(.98,.039),(1.07,.041)],"foreSkin",fore,20,.012,.98)
    seam("Costura de manga",Vector(upper)+Vector((.060*q,-.073,-.057)),Vector(elbow)+Vector((.047*q,-.060,.054)),.0035,"seam",arm)
    # The left fingers hook around the book; the right index and thumb pinch the pencil.
    w=Vector(wrist)
    ell("Palma y nudillos",w+Vector((-.051*q,-.017,-.011)),(.072,.047,.038),"foreSkin",hand,18,10,rot=(0,q*.21,-q*.06))
    for i in range(4):
        d=i-1.4;tipx= -.111-q*.006 if q>0 else .112-.003*i
        a1=w+Vector((-.055*q,-.033+d*.015,-.004-i*.007))
        a2=w+Vector((tipx,-.038+d*.015,-.003-i*.009))
        a3=a2+Vector((-.010*q,-.014 if q>0 else -.025,-.006))
        curve_mesh("Dedo curvado", [a1,a2,a3],.016-i*.0015,"foreSkin",hand,9)
    a1=w+Vector((-.024*q,-.043,.009));a2=w+Vector((-.065*q,-.060,.020));a3=w+Vector((-.089*q,-.074,.012))
    curve_mesh("Pulgar en oposición",[a1,a2,a3],.020,"finger",hand,10)
    ell("Uña discreta",a3+Vector((0,-.003,.007)),(.015,.008,.006),"nail",hand,9,6)
    # The cuff, calf, knee, thigh and seat have their own tailoring volumes.
    profile("Pierna de pantalón de trabajo",[
      (.180,.086,.083,.147*q,-.016),(.215,.097,.092,.151*q,-.014),(.291,.100,.095,.154*q,-.008),
      (.380,.096,.095,.154*q,-.001),(.470,.095,.098,.152*q,.001),(.563,.103,.102,.154*q,.004),
      (.667,.102,.108,.154*q,-.004),(.739,.107,.118,.154*q,-.012),(.821,.116,.118,.155*q,-.005),
      (.933,.126,.125,.153*q,.008),(1.047,.134,.133,.142*q,.009),(1.151,.118,.123,.139*q,.015),
      (1.202,.093,.096,.138*q,.015)
    ],"pants",leg,.057,24)
    curve_mesh("Costura exterior del pantalón",[(.233*q,-.021,.242),(.248*q,-.015,.44),(.255*q,-.014,.616),(.261*q,-.036,.781),(.271*q,-.024,.979)],.003,"pantsEdge",leg)
    pocket=[(.193*q,-.115,.931),(.264*q,-.074,.944),(.275*q,-.078,.81),(.237*q,-.100,.788),(.194*q,-.125,.813)]
    tailored_panel("Bolsillo cargo de perfil",pocket,.021,"pantsPocket",leg,.007)
    curve_mesh("Costura de bolsillo cargo",[(.194*q,-.118,.931),(.23*q,-.104,.935),(.266*q,-.077,.940)],.0049,"pantsEdge",leg)
    # Work boot: shaped instep, toe box, rubber welt and a tapered ankle.
    cx=.151*q
    profile("Suela y taco",[(.023,.082,.153,cx,-.082),(.040,.105,.175,cx,-.084),(.071,.106,.177,cx,-.083),(.088,.103,.174,cx,-.080)],"sole",leg,.019,22)
    profile("Borcego de cuero",[
      (.085,.099,.170,cx,-.078),(.110,.102,.170,cx,-.078),(.142,.097,.145,cx,-.064),
      (.171,.090,.114,cx,-.044),(.198,.081,.098,cx,-.020),(.221,.077,.083,cx,-.009),(.251,.070,.071,cx,-.006)
    ],"boots",leg,.029,22)
    curve_mesh("Virón alrededor de la puntera",[(cx-.083,-.158,.093),(cx-.063,-.222,.097),(cx,-.245,.098),(cx+.062,-.224,.097),(cx+.081,-.165,.094)],.0053,"lace",leg)
    for i in range(3):
        z=.159+.020*i;y=-.181+.018*i
        curve_mesh("Cordones cruzados",[(cx-.038,y,z),(cx-.013,y-.006,z+.006),(cx+.025,y-.011,z+.011)],.0039,"lace",leg)

# One compact field pad, with stepped page edges, realistic side rings and pencil marks.
def padpiece(name,xyz,size,mat,pivot="book",bevel=.006):
    return box(name,paper_world(*xyz),size,mat,pivot,bevel,book_basis.to_euler())
padpiece("Tapa posterior de lona",(-.002,.018,-.003),(.299,.025,.267),"book",bevel=.012)
padpiece("Costilla de la cubierta",(-.128,.009,0),(.027,.030,.261),"binding",bevel=.005)
padpiece("Cantos de papel marfil",(.009,.004,0),(.263,.023,.239),"paperSide",bevel=.007)
for i in range(3):
    y=.002+i*.004
    padpiece("Capas del papel",(.010,y,-.120),(.246,.0024,.004),"paper",bevel=.001)
padpiece("Hoja activa",(.009,-.010,0),(.252,.0045,.233),"paper","page",.003)
padpiece("Renglón de fecha",(.001,-.013,.083),(.162,.0015,.003),"corrected","page",.0004)
padpiece("Margen rojo",(-.069,-.013,-.007),(.0018,.0013,.179),"corrected","page",.0002)
for k in range(6):
    z=.060-.024*k
    padpiece("Hoja rayada",(.013,-.013,z),(.216,.0017,.002),"graph","page",.0003)
for k in range(3):
    z=.063-k*.023
    padpiece("Nota previa",(.003+(k%2)*.014,-.015,z),(.091+(k%2)*.019,.0028,.0033),"ink","page",.0008)
for k in range(5):
    z=.086-k*.043
    points=[paper_world(-.119+.013*math.cos(t*pi/9),.002+.015*math.sin(t*pi/9),z) for t in range(18)]
    curve_mesh("Espiral del cuaderno",points+points[:1],.0026,"zip","book",7)
curve_mesh("Marcador angosto",[paper_world(.089,.017,-.111),paper_world(.092,.021,-.136),paper_world(.086,.016,-.153)],.004,"cord","book",8)
ink_points=[(-.052,-.035),(-.043,-.027),(-.035,-.037),(-.026,-.027),(-.020,-.037),
            (-.010,-.028),(-.003,-.038),(.006,-.029),(.015,-.038),(.027,-.028),(.035,-.036)]
def atpaper(x,z,y=-.016):return paper_world(x,y,z)
for i,(a,b) in enumerate(zip(ink_points,ink_points[1:])):
    seam("Trazo de lápiz",atpaper(*a),atpaper(*b),.0019,"ink","noteInk"+str(i))
def browser(v):return [v.x,v.z,-v.y]
ink_track=[browser(atpaper(*xy)-book_pivot) for xy in ink_points]
left_grip=browser(paper_world(-.105,.029,-.096)-book_pivot)
tip=Vector((.134,-.407,1.604));tail=Vector((.356,-.347,1.540))
shaft=(tail-tip).normalized()
capsule("Cuerpo del lápiz corto",tip+shaft*.036,tail-shaft*.018,.009,"pencil","handR")
capsule("Madera del lápiz",tip+shaft*.009,tip+shaft*.041,.0055,"binding","handR")
capsule("Mina visible",tip-shaft*.002,tip+shaft*.017,.0025,"dark","handR")
capsule("Férula",tail-shaft*.036,tail-shaft*.013,.010,"zip","handR")
ell("Goma de borrar",tail-shaft*.008,(.011,.009,.010),"corrected","handR",10,6)
pen_tip=browser(tip-Vector(nodes["handR"]["world"]))
pen_dir=browser(-shaft)

# Overlap extends behind the cheeks, so the photographed jaw sits in front of the throat
# rather than ending against a narrow peg. Collar hides the bottom of the profile.
neck_profile=[
 (2.041,.118,.090,0,.010),(2.091,.107,.091,0,.008),(2.135,.092,.090,.002,.002),
 (2.173,.085,.093,.003,-.008),(2.205,.087,.098,.004,-.021),
 (2.234,.092,.105,.005,-.033),(2.260,.088,.105,.007,-.038),
 (2.288,.074,.082,.005,-.041)
]
profile("Cuello corto bajo la mandíbula",[(z-HEAD_DROP*max(0,min(1,(z-2.092)/.184)),rx,ry,cx,cy) for z,rx,ry,cx,cy in neck_profile],"neckSkin","neck",.008,26)
# Frontal UV island: the scanlines follow the real outline (hat, ears, cheeks, chin).
# The original photo is loaded into Blender and sewn to a curved surface, rather than
# projecting colors onto unrelated prefab eyes/nose geometry.
contour=[
 (76,346,387),(82,313,420),(96,274,454),(114,234,483),(137,208,510),
 (159,197,527),(180,182,539),(199,167,548),(218,146,552),(235,128,554),
 (253,117,554),(272,111,552),(286,113,551),(301,126,556),(316,126,566),
 (333,126,571),(351,128,570),(374,132,563),(397,136,555),(422,142,550),
 (444,150,535),(462,157,517),(478,165,511),(497,168,508),(523,173,507),
 (549,184,499),(574,200,487),(594,217,470),(612,234,454),(634,250,432),
 (651,264,413),(665,284,391),(678,308,373),(686,326,352)]
pxstep=.000970
def warp(ux,uy):
    theta=math.radians(9);dx,dy=ux-328,uy-394
    return (1500+(275+math.cos(theta)*dx+math.sin(theta)*dy)*.5,
      5+(355-math.sin(theta)*dx+math.cos(theta)*dy)*.5)
def fetchpixel(x,y):
    if not reference:return (.74,.57,.42)
    w,h,a=reference
    x=max(0,min(w-2,x));y=max(0,min(h-2,y))
    ix,iy=int(x),int(y);fx=x-ix;fy=y-iy
    i=((h-1-iy)*w+ix)*4
    return tuple((a[i+k]*(1-fx)+a[i+4+k]*fx)*(1-fy)+(a[i-w*4+k]*(1-fx)+a[i-w*4+4+k]*fx)*fy for k in range(3))
def cross_section(v):
    a,b=next(((a,b) for a,b in zip(contour,contour[1:]) if a[0]<=v<=b[0]),(contour[-2],contour[-1]))
    k=(v-a[0])/(b[0]-a[0]);return tuple(x+(y-x)*k for x,y in zip(a[1:],b[1:]))
def gauss(x,y,cx,cy,rx,ry):return math.exp(-((x-cx)/rx)**2-((y-cy)/ry)**2)
front_rows=67;along=44;tail=18;cols=along+tail
verts=[];faces=[];uvs=[];portrait_colors=[]
for j in range(front_rows):
    v=76+(686-76)*j/(front_rows-1)
    left,right=cross_section(v)
    # A 1.8px inset keeps the scanline mesh inside the photographic edge as it rotates.
    left+=1.8;right-=1.8
    for i in range(cols):
        front=i<=along
        th=-pi/2+pi*i/along if front else pi/2+pi*(i-along)/tail
        u=math.sin(th)
        ux=left+(u+1)*(right-left)*.5
        px,py=warp(ux,v)
        x=(ux-335)*pxstep
        z=2.817-(v-76)*.000946-HEAD_DROP
        arc=math.cos(th)
        # Cheeks, bridge, nose tip and visor give the photograph genuine depth and parallax.
        if front:
            base=.138+(.022 if v<325 else 0)
            y=-.016-base*arc
            y-=.049*gauss(ux,v,309,449,48,49)+.028*gauss(ux,v,310,405,33,69)
            y-=.023*gauss(ux,v,215,419,57,41)+.019*gauss(ux,v,396,421,54,46)
            y-=.045*gauss(ux,v,329,247,185,34)
            y-=.017*gauss(ux,v,314,552,69,48)
            c=fetchpixel(px,py)
        else:
            # Side/back stays three-dimensional, with hair/canvas color matching the rim.
            y=-.016-(.141 if v<549 else .093)*arc
            sidepx,sidepy=warp((right-9 if u>0 else left+9),v)
            side=fetchpixel(sidepx,sidepy)
            neutral=(.56,.46,.32) if v<299 else (.43,.35,.28) if v<550 else (.53,.43,.37)
            k=min(.61,abs(arc)*.64)
            c=tuple(a*(1-k)+b*k for a,b in zip(side,neutral))
        verts.append((x,y,z));uvs.append((px/reference[0],1-py/reference[1]) if reference else (0,0))
        portrait_colors.append(c)

for r in range(front_rows-1):
    for k in range(cols):
        z=r*cols;k2=(k+1)%cols
        faces.append((z+k,z+cols+k,z+cols+k2,z+k2))
faces.extend([tuple(reversed(range(cols))),tuple((front_rows-1)*cols+i for i in range(cols))])
mesh=bpy.data.meshes.new("Malla fotográfica 3D");mesh.from_pydata(verts,[],faces);mesh.update()
o=bpy.data.objects.new("Cara alineada a la portada",mesh);bpy.context.collection.objects.link(o)
face=finish(o,"Cara alineada a la portada","skin","portrait")
uv=mesh.uv_layers.new(name="Portada · UV calibrada")
for loop in mesh.loops:uv.data[loop.index].uv=uvs[loop.vertex_index]
color=mesh.color_attributes.new(name="Pigmento horneado de la portada",type="FLOAT_COLOR",domain="POINT")
for v,c in zip(color.data,portrait_colors):v.color=(*map(lin,c),1)
mesh.color_attributes.active_color=color
texMat=bpy.data.materials.new("Portada original · textura de la cara");texMat.use_nodes=True
backMat=bpy.data.materials.new("Pigmento · nuca y laterales");backMat.use_nodes=True
nodes_m=texMat.node_tree
if reference:
    image=nodes_m.nodes.new("ShaderNodeTexImage");image.image=ref;image.interpolation="Linear"
    u=nodes_m.nodes.new("ShaderNodeUVMap");u.uv_map=uv.name
    nodes_m.links.new(u.outputs["UV"],image.inputs["Vector"])
    nodes_m.links.new(image.outputs["Color"],nodes_m.nodes.get("Principled BSDF").inputs["Base Color"])
attr=backMat.node_tree.nodes.new("ShaderNodeVertexColor");attr.layer_name=color.name
backMat.node_tree.links.new(attr.outputs["Color"],backMat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
for m in (texMat,backMat):m.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value=.78
mesh.materials.clear();mesh.materials.append(texMat if reference else backMat);mesh.materials.append(backMat)
for p in mesh.polygons:
    p.material_index=0 if p.index<(front_rows-1)*cols and p.index%cols<along else 1
# Visemes on the real scan; the browser drives the same soft area at runtime.
face.shape_key_add(name="Reposo")
for name, opening, width in [("Habla abierta",.030,1.0),("Vocal redonda",.020,.79),("Vocal extendida",.018,1.12)]:
    key=face.shape_key_add(name=name)
    for i,v in enumerate(mesh.vertices):
        ux=(v.co.x/pxstep)+335;vy=76+(2.817-HEAD_DROP-v.co.z)/.000946
        if i%cols>along:continue
        w=gauss(ux,vy,313,552,90,47)
        key.data[i].co.z-=opening*w
        key.data[i].co.x+=(v.co.x+.021)*(width-1)*w

palette=list(hexes.values());color_lookup={h:i for i,h in enumerate(palette)}
def thread_tone(mat,point):
    h=hexes[mat];base=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    x,y,z=point
    if mat=="neckSkin":
        t=max(0,min(1,(z-2.108)/.115))
        photo=fetchpixel(*warp(397+x*393,732-t*43))
        amount=min(.42,max(0,(-y+.06)/.18)*.39)
        shade=1-.095*math.exp(-((z-2.180)/.027)**2)
        return tuple((a*(1-amount)+b*amount)*shade for a,b in zip(base,photo))
    if mat not in {"shirt","cuff","collar","vest","vestDark","vestPocket","pants","pantsPocket","boots","foreSkin","finger"}:return tuple(base)
    strength=.058 if mat in {"foreSkin","finger"} else .117 if mat=="boots" else .091
    tones=(.57*math.sin(x*17+z*23+y*7)+.26*math.cos(y*40-z*38)+.17*math.sin(z*79+x*43))
    # No broad color banding: only local mottling plus subtle cloth wear at the knees.
    worn=.018*math.exp(-((z-.66)/.24)**2)*max(0,-y/.15) if mat in {"pants","pantsPocket"} else 0
    return tuple(max(0,min(1,c*(1+strength*tones)+worn)) for c in base)

def sample_index(mat,face_id=None,point=None):
    if face_id is None and point is None:return color_lookup[hexes[mat]]
    c=portrait_colors[face_id] if face_id is not None else thread_tone(mat,point)
    h="".join(f"{min(255,round(k*85)*3):02x}" for k in c)
    if h not in color_lookup:
        color_lookup[h]=len(palette);palette.append(h)
    return color_lookup[h]

# Keep the editable Blender materials consistent with vertex tint used in the live render.
bpy.context.view_layer.update()
for obj,node,mat in parts:
    if node in {"head","portrait","book","page"} or mat not in {"shirt","cuff","collar","vest","vestDark","vestPocket","pants","pantsPocket","boots","foreSkin","finger","neckSkin"}:continue
    attr=obj.data.color_attributes.new(name="Tela y cuero · color de superficie",type="FLOAT_COLOR",domain="POINT")
    obj.data.color_attributes.active_color=attr
    for vertex,col in zip(obj.data.vertices,attr.data):
        col.color=(*map(lin,thread_tone(mat,obj.matrix_world@vertex.co)),1)
    m=mats[mat].copy();m.use_nodes=True
    tree=m.node_tree;vertex=tree.nodes.new("ShaderNodeVertexColor");vertex.layer_name=attr.name
    shader=tree.nodes.get("Principled BSDF")
    tree.links.new(vertex.outputs["Color"],shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value=.85 if mat!="boots" else .66
    obj.data.materials[0]=m

bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
out_parts={}
for o,node,mat in parts:
    # Evaluate Blender's bevels and orientation. Coordinates remain local to each joint.
    obj=o.evaluated_get(dg);mesh=obj.to_mesh();mesh.calc_loop_triangles()
    world=obj.matrix_world
    normalmat=world.to_3x3().inverted().transposed()
    center=Vector(nodes[node]["world"])
    data=out_parts.setdefault(node,[[],[]]); verts,faces=data
    lookup={}
    for tri in mesh.loop_triangles:
        ids=[]
        for loop in tri.loops:
            absolute=world@mesh.vertices[mesh.loops[loop].vertex_index].co
            pos=absolute-center
            try:n=(normalmat@mesh.corner_normals[loop].vector).normalized()
            except AttributeError:n=(normalmat@(mesh.vertices[mesh.loops[loop].vertex_index].normal if mesh.polygons[tri.polygon_index].use_smooth else tri.normal)).normalized()
            key=(*[round(float(k)*4096) for k in (pos.x,pos.z,-pos.y)],*[round(float(k)*127) for k in (n.x,n.z,-n.y)],sample_index(mat,mesh.loops[loop].vertex_index if node=="portrait" else None,absolute if node not in {"head","portrait","book","page"} else None))
            if key not in lookup:
                lookup[key]=len(verts)//7;verts.extend(key)
            ids.append(lookup[key])
        faces.extend(ids)
    obj.to_mesh_clear()
data={"palette":palette,"parts":[],"writing":{"track":ink_track,"tip":pen_tip,"direction":pen_dir,"grip":left_grip}}
order=list(nodes)
for name,pivot in nodes.items():
    v=pivot.location
    data["parts"].append([name,order.index(pivot.parent.name) if pivot.parent else -1,[v.x,v.z,-v.y],*out_parts.get(name,[[],[]])])
(out/"site/tagolab-tago-figura.bin").write_bytes(gzip.compress(json.dumps(data,separators=(",",":")).encode(),compresslevel=9,mtime=0))

# A reusable Blender scene: the same articulation remains editable, with sample welcome keyframes.
def point(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat("-Z","Y").to_euler()
def area(n,power,loc,color,size):
    d=bpy.data.lights.new(n,"AREA");d.energy=power;d.color=color;d.shape="DISK";d.size=size
    o=bpy.data.objects.new(n,d);bpy.context.collection.objects.link(o);o.location=loc;point(o,(0,0,1.5))
area("Luz principal",260,(-3,-4,5),(1,.86,.70),3)
area("Relleno",120,(3,-3,3),(.73,.85,1),3)
area("Contraluz",240,(.5,2,4),(1,.9,.73),2)
d=bpy.data.cameras.new("Cámara Tago");cam=bpy.data.objects.new("Cámara Tago",d);bpy.context.collection.objects.link(cam)
cam.location=(.67,-8,1.81);point(cam,(0,0,1.43));d.type="ORTHO";d.ortho_scale=3.12
sc_world=bpy.data.worlds.new("Luz de ambiente");sc_world.use_nodes=True;sc_world.node_tree.nodes["Background"].inputs[0].default_value=(.77,.85,1,1);sc_world.node_tree.nodes["Background"].inputs[1].default_value=.34
sc=bpy.context.scene;sc.world=sc_world;sc.camera=cam;sc.render.engine="CYCLES";sc.cycles.samples=44;sc.cycles.use_denoising=False
sc.display.shading.light="STUDIO";sc.display.shading.studiolight_rotate_z=.16;sc.display.shading.color_type="MATERIAL"
sc.display.shading.show_shadows=True;sc.display.shading.show_cavity=True;sc.display.shading.cavity_type="BOTH"
sc.render.film_transparent=True;sc.render.resolution_x=315;sc.render.resolution_y=560;sc.render.resolution_percentage=100
sc.render.image_settings.file_format="PNG";sc.render.image_settings.color_mode="RGBA";sc.render.filepath=str(out/"tago-blender.png")
sc.render.fps=30;sc.frame_end=120
for frame,k in [(1,0),(30,1),(40,.8),(48,1),(60,0),(120,0)]:
    for name,rot in {"head":(0,-.08*k,.11*k),"armR":(-.70*k,-1.13*k,0),"foreR":(0,-.52*k,0),"handR":(0,(.3 if frame==40 else -.2)*k,0)}.items():
        ob=nodes[name];ob.rotation_euler=rot;ob.keyframe_insert(data_path="rotation_euler",frame=frame)
for frame,angle in [(1,0),(74,0),(89,-1.12),(104,-2.67),(119,0)]:
    nodes["page"].rotation_euler.z=angle
    nodes["page"].keyframe_insert(data_path="rotation_euler",frame=frame)
sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(out/"TagoLab-Tago.blend"),compress=True)
try:bpy.ops.render.render(write_still=True)
except RuntimeError as e:print("Preview unavailable:",e)
