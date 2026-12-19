#!/usr/bin/env python3
"""Export Tago's pose clips from editable Blender actions (Blender 4.3+).
Run: blender -b -t 4 --python-exit-code 1 --python tagolab-exporta-clips.py -- official.bin .
The rig source is tagolab-tago-figura.bin emitted by the project's Blender model.
No mesh, material, notebook, writing metadata or face geometry is modified.
"""
import argparse,gzip,json,math,sys
from pathlib import Path
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

parser=argparse.ArgumentParser()
parser.add_argument("source",type=Path,help="Compressed Blender Tago rig")
parser.add_argument("out",type=Path,help="Output directory")
opts=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
opts.out.mkdir(exist_ok=True,parents=True)
rig=json.load(gzip.open(opts.source,"rt"))
fps=30
ZERO=(0.,)*6
# Time fraction, XYZ Euler radians, XYZ local offset in meters. Browser Y-up, Z toward camera.
# Pose-only deltas: cursor aiming, writing IK and speech lip-sync run independently.
def k(t,x=0,y=0,z=0,dx=0,dy=0,dz=0): return (t,x,y,z,dx,dy,dz)
choreography={
 "rest":(156,{
  "body":[k(.25,-.017,.022,-.038,-.010,.014),k(.58,.012,-.021,.036,.011,.003),k(.79,-.008,.012,.017,.007,.009)],
  "head":[k(.19,.041,-.063,.058),k(.49,-.019,.055,-.049),k(.74,.022,-.026,-.012)],
  "foreR":[k(.32,.031,.014,.071),k(.64,-.037,.03,.022)],
  "foreL":[k(.29,.052,.035,-.021),k(.66,.020,-.022,-.035)],
 }),
 "think":(118,{
  "body":[k(.18,.052,-.038,-.03,-.010,.008),k(.48,.061,-.052,-.048,-.013,.002),k(.77,.029,-.010,.015)],
  "head":[k(.26,.15,-.092,-.058),k(.54,.128,.084,.049),k(.74,.095,.051,.014)],
  "armR":[k(.26,.06,-.09,.21),k(.56,.09,-.08,.24)],
  "foreR":[k(.29,.21,-.18,.48),k(.60,.24,-.12,.53),k(.76,.13,-.065,.21)],
  "handR":[k(.32,.10,-.07,-.07),k(.56,.15,-.048,-.09)],
 }),
 "explain":(126,{
  "body":[k(.21,.012,-.057,.031,-.006,.017),k(.48,.026,.049,-.04,.008,.008),k(.72,-.018,-.019,.023)],
  "head":[k(.23,.078,.068,-.031),k(.45,-.056,-.054,.051),k(.69,.067,.008,-.037),k(.82,.025,.036,-.022)],
  "armR":[k(.20,.066,-.065,.39),k(.40,.09,.011,.55),k(.64,.015,-.034,.32),k(.82,.03,-.012,.27)],
  "foreR":[k(.27,.22,-.14,.31),k(.50,.13,-.01,.17),k(.66,.19,-.085,.36),k(.83,.12,.02,.15)],
  "handR":[k(.30,.06,.105,-.11),k(.51,.119,-.09,.13),k(.70,-.033,.11,-.06)],
 }),
 "alert":(75,{
  "body":[k(.18,-.057,.05,-.022,-.008,.023),k(.48,.025,-.021,.042,.005,.010)],
  "head":[k(.17,-.105,-.035,-.055),k(.36,.075,.05,.024),k(.58,-.005,-.03,-.04)],
  "armR":[k(.27,.07,-.04,.29),k(.53,.035,-.015,.23)],
  "foreR":[k(.26,.09,-.065,.48),k(.51,.071,-.021,.38)],
  "handR":[k(.30,.054,.045,-.10),k(.49,-.03,.04,.12),k(.65,.015,-.035,-.05)],
 }),
 "success":(96,{
  "body":[k(.16,.022,-.025,.022,-.013,-.011),k(.32,-.071,.069,.045,.008,.040),k(.60,.037,-.032,-.044,-.007,.017)],
  "head":[k(.18,.12,.038,.022),k(.36,-.105,-.045,-.041),k(.52,.091,.048,.043),k(.72,-.041,.002,-.017)],
  "armR":[k(.27,.05,-.07,.56),k(.47,.106,-.041,.44),k(.70,.027,.024,.26)],
  "foreR":[k(.32,.16,-.075,.35),k(.51,.076,-.09,.22),k(.69,.037,-.01,.20)],
  "handR":[k(.33,-.06,.061,.08),k(.53,.09,-.021,-.071),k(.71,.04,.03,.04)],
  "armL":[k(.32,.027,.041,-.11),k(.53,-.03,-.044,-.09)]
 }),
 "greeting":(122,{
  "body":[k(.24,-.039,.053,.045,-.010,.025),k(.62,.015,-.041,-.042,.009,.004)],
  "head":[k(.25,-.062,.102,-.052),k(.48,.03,.052,.055),k(.69,.072,-.051,-.017)],
  "armR":[k(.21,.31,-.07,1.33),k(.38,.27,-.069,1.45),k(.60,.32,-.10,1.36),k(.78,.24,-.05,1.10)],
  "foreR":[k(.24,.42,-.25,.39),k(.42,.37,-.21,.52),k(.61,.36,-.19,.43),k(.77,.31,-.13,.33)],
  "handR":[k(.24,.20,.11,-.28),k(.35,.14,.05,.31),k(.46,.21,.12,-.29),k(.57,.13,.04,.30),k(.68,.18,.10,-.26),k(.77,.07,.02,.19)],
 }),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=fps
scene.frame_start=0
scene.frame_end=max(frames for frames,_ in choreography.values())
# C maps Blender vectors to browser vectors. Its handedness is positive; transforms stay proper.
C=Matrix(((1,0,0),(0,0,1),(0,-1,0)))
Ci=C.transposed()
objects=[]
baseline={}
for name,parent,pivot,*_ in rig["parts"]:
    ob=bpy.data.objects.new(name,None)
    scene.collection.objects.link(ob)
    if parent>=0: ob.parent=objects[parent]
    ob.empty_display_type="PLAIN_AXES"
    ob.empty_display_size=.027
    loc=Ci@Vector(pivot)
    ob.location=loc
    ob.rotation_mode="QUATERNION"
    ob.rotation_quaternion=(1,0,0,0)
    objects.append(ob)
    baseline[name]=loc
known={ob.name:ob for ob in objects}
generated=[]
rounded=lambda x: round(float(x),5) if abs(x)>0.000005 else 0
for name,(frames,tracks) in choreography.items():
    outside=set(tracks)-known.keys()
    if outside: raise ValueError(f"Unknown rig nodes in {name}: {outside}")
    sampled={}
    for joint,authored_keys in tracks.items():
        ob=known[joint]
        ad=ob.animation_data_create()
        ac=bpy.data.actions.new(name+"__"+joint)
        ad.action=ac
        base=baseline[joint]
        for t,*values in [(0,*ZERO),*authored_keys,(1,*ZERO)]:
            frame=round(t*frames)
            xyz=Euler(values[:3],"XYZ").to_matrix()
            quat=(Ci@xyz@C).to_quaternion()
            ob.rotation_quaternion=quat
            ob.keyframe_insert(data_path="rotation_quaternion",frame=frame,group=joint)
            if any(any(row[4:7]) for row in authored_keys):
                ob.location=base+Ci@Vector(values[3:6])
                ob.keyframe_insert(data_path="location",frame=frame,group=joint)
        fc={ (curve.data_path,curve.array_index):curve for curve in ac.fcurves }
        for curve in ac.fcurves:
            for p in curve.keyframe_points:
                p.interpolation="BEZIER"
                p.handle_left_type="AUTO_CLAMPED"
                p.handle_right_type="AUTO_CLAMPED"
            curve.update()
        samples=[]
        for frame in sorted(set(range(0,frames+1,2))|{frames}):
            q=Quaternion([fc["rotation_quaternion",i].evaluate(frame) for i in range(4)]).normalized()
            angles=(C@q.to_matrix()@Ci).to_euler("XYZ")
            xyz=Vector([fc["location",i].evaluate(frame) if ("location",i) in fc else base[i] for i in range(3)])
            offset=C@(xyz-base)
            samples.extend([rounded(frame/fps),*map(rounded,angles),*map(rounded,offset)])
        sampled[joint]=samples
        ad.action=None
        track=ad.nla_tracks.new()
        track.name=name
        strip=track.strips.new(name,0,ac)
        strip.blend_type="REPLACE"
        ob.location=base
        ob.rotation_quaternion=(1,0,0,0)
    generated.append({"name":name,"duration":frames/fps,"tracks":sampled})
json_data={"version":1,"eulerOrder":"ZYX","fps":fps//2,"clips":generated}
(opts.out/"tagolab-tago-clips.json").write_text(json.dumps(json_data,separators=(",",":")),encoding="utf-8")
scene.frame_set(0)
# The shipping GLB uses Blender's glTF 2.0 exporter, not a custom animation file pretending to be glTF.
bpy.ops.export_scene.gltf(
 filepath=str(opts.out/"tagolab-tago-clips.glb"),
 export_format="GLB",export_animations=True,export_animation_mode="NLA_TRACKS",
 export_force_sampling=True,export_frame_range=False,export_optimize_animation_size=True,export_yup=True,
 export_materials="NONE",export_cameras=False,export_lights=False,export_skins=False,
)
