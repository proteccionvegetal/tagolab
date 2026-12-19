"use strict";

/* Tago's procedural choreography. Radians and meters in the model's local joint frame.
 * 24 independently composed gesture families × 6 timing/amplitude arrangements = 144 clips.
 * This is a motion planner only: no speaking, audio or DOM timers.
 */
const createTagoChoreography = (() => {
  const clamp = n=>Math.min(1,Math.max(0,n));
  const smooth = n=>{const x=clamp(n);return x*x*x*(x*(x*6-15)+10);};
  const neutral = Object.freeze([0,0,0,0,0,0]);
  const axes = ["head","body","armL","armR","foreL","foreR","handL","handR","book","page","legL","legR","blink"];
  const lines = (x,y,z,a=0,b=0,c=0)=>[x,y,z,a,b,c];
  const key = (time,x,y,z,a=0,b=0,c=0)=>[time,...lines(x,y,z,a,b,c)];
  // Each family has its own articulated path, rather than an identical loop with a changed name.
  const authored = [
    ["balanceo","idle",4.5,{body:[key(.26,-.02,.035,-.075,-.023,.013),key(.66,.015,-.032,.063,.019,.006)],head:[key(.33,.01,-.07,.044),key(.72,-.02,.06,-.036)],book:[key(.31,.035,.015,-.04),key(.68,.005,-.03,.035)]}],
    ["mirada-lateral","idle",3.8,{head:[key(.25,.02,-.23,-.025),key(.57,-.015,.11,.025)],body:[key(.35,0,-.063,-.033),key(.70,0,.029,.014)]}],
    ["acomoda-postura","idle",4.9,{body:[key(.22,.066,-.027,-.02,0,-.025),key(.54,-.060,.044,.043,.012,.039)],head:[key(.24,-.081,0,.059),key(.66,.057,-.08,-.044)],foreL:[key(.55,.085,.06,-.09)]}],
    ["estiramiento-suave","idle",4.4,{head:[key(.37,.12,0,.09),key(.61,.105,.02,-.093)],body:[key(.48,-.10,0,-.025,0,.043)],armR:[key(.42,.04,-.045,.28)],armL:[key(.43,-.02,.012,-.19)],foreR:[key(.55,-.13,.047,.033)]}],
    ["descansa-hombros","idle",4.6,{body:[key(.30,.08,0,-.04,-.012,-.032),key(.64,.073,.048,.025,.014,-.028)],head:[key(.40,-.135,-.035,-.11),key(.68,-.11,.048,.09)],armR:[key(.52,.025,0,-.079)],armL:[key(.55,.01,0,.068)],blink:[key(.56,0,0,0,0,-.41)]}],
    ["marca-compas","idle",3.7,{legR:[key(.25,-.07,0,-.021,0,.026),key(.45,-.045,0,-.012,0,.018),key(.65,-.063,0,-.018,0,.024)],body:[key(.29,0,0,-.042,.016,.013),key(.63,0,.04,.015,-.005,.01)],head:[key(.51,.083,-.09,.015)]}],
    ["abre-libro","idle",4.55,{book:[key(.28,.095,.017,.043,0,.032,.014),key(.65,.145,-.082,-.02,0,.025,.019)],foreL:[key(.31,.069,.08,-.032),key(.66,.108,.015,-.035)],head:[key(.42,-.194,0,-.012),key(.71,-.223,-.065,-.04)]}],
    ["cambia-peso","idle",4.75,{legL:[key(.35,.022,.035,.035,-.009,.006)],body:[key(.29,0,.08,.085,.017,.014),key(.62,.009,-.068,-.041,-.017,.004)],head:[key(.19,.042,-.075,-.05),key(.63,-.03,.11,.025)]}],
    ["cuaderno-relee","notes",3.69,{head:[key(.19,-.22,-.06,-.025),key(.47,-.26,.08,.022),key(.72,-.14,-.025,-.018)],book:[key(.30,-.065,-.07,.03),key(.65,-.075,.05,-.018)],handR:[key(.41,.09,.03,-.05)]}],
    ["lapiz-contorno","notes",3.5,{head:[key(.35,-.16,-.05,.08),key(.71,-.085,.025,-.04)],handR:[key(.24,-.10,.03,.07),key(.38,.11,-.06,-.05),key(.56,-.13,.06,.11),key(.73,.04,-.025,-.04)],foreR:[key(.28,.035,0,-.07),key(.66,.075,.025,.035)]}],
    ["vuelta-pagina","notes",4.3,{head:[key(.32,-.225,.075,.045),key(.68,-.19,-.085,-.029)],book:[key(.23,.12,.035,.022,0,.018,.009),key(.69,.09,-.042,-.022,0,.021,.013)],page:[key(.31,0,.23,0),key(.53,0,1.24,0),key(.64,0,.93,0),key(.82,0,.28,0)],handR:[key(.36,.04,.045,-.10),key(.61,-.035,-.029,.10)],foreL:[key(.48,.10,.025,-.12)]}],
    ["compara-lineas","notes",3.7,{head:[key(.19,-.15,-.10,.06),key(.42,-.20,.09,.025),key(.69,-.13,-.08,-.035)],book:[key(.37,.067,.11,.046),key(.65,.051,-.062,-.045)],handR:[key(.27,-.09,-.025,.13),key(.64,.05,.04,-.12)]}],
    ["toca-pagina","notes",3.8,{head:[key(.31,-.15,.06,.045),key(.62,-.13,-.045,.021)],handR:[key(.24,.16,.03,.10),key(.39,-.095,-.04,-.08),key(.52,.13,.02,.074),key(.68,-.09,-.04,-.063)],book:[key(.40,-.045,0,.031),key(.70,-.023,.04,-.035)]}],
    ["busca-pista","wait",4.65,{head:[key(.22,.105,.15,.055),key(.47,-.025,-.20,-.09),key(.72,.025,.08,.01)],body:[key(.28,0,.075,.02),key(.66,-.021,-.08,-.02)],foreR:[key(.46,.085,-.048,.095)]}],
    ["inclina-oreja","wait",4.3,{head:[key(.25,.06,.070,.105),key(.61,.03,-.11,-.105)],body:[key(.34,.035,0,-.04,.01,.01),key(.63,-.02,.035,.021,-.01,.02)],book:[key(.43,-.086,.02,.018)]}],
    ["observa-entorno","wait",4.94,{head:[key(.22,.11,-.24,.022),key(.49,.15,.086,.014),key(.74,.032,.20,-.041)],body:[key(.27,.02,-.068,-.031),key(.68,0,.091,.022)],armR:[key(.60,.055,-.043,.035)]}],
    ["anticipa","wait",4.0,{body:[key(.16,.045,-.055,.035,.014,-.002),key(.41,-.037,.083,.019,-.009,.028),key(.68,.014,.028,-.011,0,.01)],head:[key(.29,.069,.14,-.025),key(.62,-.088,-.046,.08)],foreL:[key(.44,.12,.04,-.09)]}],
    ["acerca-mirada","focus",3.6,{body:[key(.33,.078,.04,-.021,0,.01,.038),key(.61,.047,-.033,.039,0,.022,.021)],head:[key(.24,-.091,.089,-.09),key(.62,-.053,-.103,.10)],handR:[key(.47,-.095,.095,.074)]}],
    ["pregunta-sin-voz","focus",3.9,{head:[key(.25,.049,-.10,-.13),key(.55,.055,.030,-.10),key(.73,-.062,.01,.055)],foreR:[key(.44,.13,-.05,.13)],handR:[key(.49,.07,.06,-.14)],body:[key(.37,0,.057,.067,-.011,.021)]}],
    ["mano-al-margen","focus",3.72,{foreR:[key(.21,.12,-.19,.17),key(.63,.021,-.13,.13)],handR:[key(.29,.14,.12,-.085),key(.67,.07,-.09,.09)],head:[key(.33,-.081,-.15,-.08),key(.64,.03,-.059,.04)],book:[key(.38,.035,.043,.025)]}],
    ["frase-pausada","talk",3.75,{head:[key(.20,.077,-.065,.049),key(.43,-.089,.068,-.045),key(.70,.064,-.013,.06)],body:[key(.25,-.021,.12,.047),key(.64,.018,-.08,-.011)],foreR:[key(.48,.11,-.079,.13)]}],
    ["explica-lateral","talk",4.55,{body:[key(.29,.024,-.12,-.049),key(.66,.038,.09,.056)],head:[key(.31,-.04,.155,.034),key(.65,.067,-.14,-.02)],foreR:[key(.35,.17,-.067,.20),key(.61,.07,.047,.048)],handR:[key(.64,.12,-.069,.134)]}],
    ["aprueba-con-calma","positive",3.2,{head:[key(.18,-.112,-.024,.02),key(.34,.086,.023,-.027),key(.51,-.095,.02,.031),key(.73,.076,.05,-.015)],body:[key(.25,-.033,.03,.054,0,.029)]}],
    ["celebra-con-cuaderno","positive",3.8,{head:[key(.31,.09,-.054,.08),key(.55,-.077,.058,-.054)],body:[key(.26,-.043,.05,.047,0,.06),key(.47,.046,-.031,-.061,0,.021)],book:[key(.33,.105,-.035,-.07,0,.041,.012),key(.67,-.053,.046,.042,0,.02,.016)],foreR:[key(.30,.108,-.104,.13)],foreL:[key(.36,.098,.043,-.12)]}]
  ];
  const arrangements = [
    [.88,.96,.00,.17], [1.04,1.00,.12,-.06], [1.20,.83,-.10,.16],
    [.95,1.09,.15,-.13], [1.10,.91,-.15,-.16], [1.27,1.05,.07,.14]
  ];
  const clips = Object.freeze(authored.flatMap(([family,group,seconds,channels],familyIndex)=>arrangements.map(([tempo,strength,lean,twist],v)=>{
    const duration = seconds*tempo;
    const sign = familyIndex%2===0?1:-1;
    const wave = Object.fromEntries(Object.entries(channels).map(([joint,frames])=>[joint,[
      [0,...neutral], ...frames.map(([t,...values],i)=>{
        const pivot=clamp(t+lean*Math.sin(t*Math.PI*2)*.44);
        const shaped=values.map((n,channel)=>{
          const skew=channel===0?1+twist:channel===1?1-twist*.65:channel===2?1+twist*sign*.68:1;
          return n*strength*skew;
        });
        // Echo a little wrist/shoulder weight in different parts of the phrase.
        if(joint==="head"&&i===0)shaped[2]+=sign*lean*.072;
        return [pivot,...shaped];
      }), [1,...neutral]
    ]]));
    return Object.freeze({id:family+"-"+(v+1),family,group,duration,wave});
  })));
  const pool=Object.fromEntries(["idle","notes","wait","focus","talk","positive"].map(group=>[group,clips.filter(c=>c.group===group)]));
  function evaluate(clip,fraction){
    const p=clamp(fraction), out={};
    for(const [joint,keys] of Object.entries(clip.wave)){
      const i=keys.findIndex(frame=>frame[0]>=p);
      const a=keys[Math.max(0,i-1)],b=keys[Math.max(0,i)];
      const f=a===b?0:smooth((p-a[0])/(b[0]-a[0]));
      out[joint]=a.slice(1).map((n,j)=>n+(b[j+1]-n)*f);
    }
    return out;
  }
  function make(seed=0x7461676f){
    let rng=(seed>>>0)||1, active=null, started=0, prior=0, lastFamily="", context="", pauseSince=null, cycles=0;
    const deck={};
    const eased=Object.fromEntries(axes.map(j=>[j,[...neutral]]));
    const roll=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return (rng>>>0)/4294967296;};
    const mode=s=>s.gesture?"manual":s.writing?"notes":s.speaking?"talk":
      s.tone==="wait"?"wait":s.tone==="attention"||s.hover?"focus":s.tone==="success"?"positive":"idle";
    function next(group){
      const p=pool[group];
      if(!deck[group]?.length){
        deck[group]=p.slice();
        for(let i=p.length-1;i>0;i--){
          const j=Math.floor(roll()*(i+1));
          [deck[group][i],deck[group][j]]=[deck[group][j],deck[group][i]];
        }
      }
      const d=deck[group];
      const choice=d.findIndex(c=>c.family!==lastFamily);
      const clip=d.splice(Math.max(0,choice),1)[0];
      lastFamily=clip.family;
      return clip;
    }
    function sample(time,state={}){
      const dt=Math.max(0,Math.min(.16,time-prior));prior=time;
      const group=mode(state);
      if(state.paused){
        pauseSince ??= time;active=null;started=time;context="";
        for(const j of axes)eased[j].fill(0);
        return {id:"quieto",family:"quieto",joints:eased};
      }
      if(pauseSince!==null){prior=time;pauseSince=null;}
      // Explicit gestures belong to the current app's rig, not to the automatic scheduler.
      if(group!==context){active=group==="manual"?null:next(group);started=time;context=group;cycles=0;}
      if(active&&time-started>=active.duration){
        cycles++;
        const queued=(group==="idle"||group==="focus"||group==="wait")&&cycles%3===2?"notes":group;
        active=next(queued);
        started=time;
      }
      let target={};
      if(active)target=evaluate(active,(time-started)/active.duration);
      const proximity=state.speaking?.62:state.writing?.78:1;
      const f=1-Math.exp(-16*dt);
      for(const j of axes){
        const pose=eased[j], dest=target[j]||neutral;
        for(let i=0;i<6;i++){
          const delta=(dest[i]*proximity-pose[i])*f;
          const max=(i<3?(j==="page"?3.8:4.6):.46)*dt;
          pose[i]+=Math.max(-max,Math.min(max,delta));
        }
      }
      return {id:active?.id||"gesto-directo",family:active?.family||"gesto-directo",joints:eased};
    }
    return {sample};
  }
  return Object.assign(make,{clips,evaluate});
})();
if(typeof module==="object"&&module.exports)module.exports=createTagoChoreography;
