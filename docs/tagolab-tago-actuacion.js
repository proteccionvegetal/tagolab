"use strict";

// Performance layers: articulated intent, respiratory cycle and speech phrasing.
// Angles are in radians; the positions are in the model's native units.
const createTagoPerformance = (() => {
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
  const smooth=x=>{const t=clamp(x);return t*t*(3-2*t);};
  const window=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
  const modes=["rest","think","teach","alert","success","speech"];
  const neutral=()=>({mode:"rest",lift:0,chest:0,hip:0,head:[0,0,0],torso:[0,0,0],elbow:0,
    hand:0,reach:0,wrist:[.296,.57,.26],pencil:[-.66,-.45,.12],pressure:1,shadowX:0});
  return function create(){
    let selected="rest",since=0,phase=0,previousBeat="",previousSpeech=false,wordSince=0,headStress=0,handStress=0,reachEase=0;
    const weights=Object.fromEntries(modes.map(m=>[m,m==="rest"?1:0]));
    return function sample(time,dt,state){
      if(state.paused){
        phase=0;selected="rest";since=time;previousBeat="";previousSpeech=false;wordSince=time;headStress=handStress=reachEase=0;
        for(const m of modes)weights[m]=m==="rest"?1:0;
        return neutral();
      }
      const mode=state.tone==="wait"?"think":state.tone==="attention"?"alert":
        state.tone==="success"?"success":state.speaking?"speech":state.open&&state.tone==="teach"?"teach":"rest";
      if(mode!==selected){selected=mode;since=time;}
      for(const m of modes){
        const k=1-Math.exp(-(m===selected?5.6:4.5)*dt);
        weights[m]+=((m===selected?1:0)-weights[m])*k;
      }
      if(state.beat!==previousBeat || (state.speaking&&!previousSpeech))wordSince=time;
      previousBeat=state.beat;previousSpeech=state.speaking;
      const age=time-since,wordAge=time-wordSince;
      const cycle=state.speaking?wordAge<.65?wordAge:(wordAge-.65)%.62:1;
      headStress+=((state.speaking?window(cycle,0,.10,.15,.37):0)-headStress)*(1-Math.exp(-11*dt));
      handStress+=((state.speaking?window(cycle,.08,.24,.31,.56):0)-handStress)*(1-Math.exp(-9*dt));
      phase+=dt*(state.speaking?1.55:1.23);
      const inhale=.5-.5*Math.cos(phase),breathe=inhale*inhale*(3-2*inhale);
      const g=weights.think, a=weights.alert, s=weights.success, e=weights.teach;
      const announce=a*window(age,.05,.26,.53,1.18);
      const approval=s*window(age,.08,.28,.61,1.30)*(Math.sin(age*7.6)*.43+.57);
      // Small side-to-side weight shifts, never an overall jump or image zoom.
      const shift=Math.sin(time*.73)*.014;
      const gazeAware=state.cursor?0.46:1;
      const speech=state.speaking?((mode==="alert"||mode==="think") ? .65 : 1):0;
      const reach=(.63*g*window(age,.14,.48,1.72,2.66)) + .33*e*window(age,.22,.53,1.02,1.56) +
        .37*announce+.15*approval+.36*handStress*speech;
      const toward=state.side==="left"?1:-1;
      reachEase+=(clamp(reach,0,.65)-reachEase)*(1-Math.exp(-8*dt));
      const nearFace=smooth((g-.16)/.61);
      return {mode,
        lift:(breathe-.5)*.009,chest:breathe,hip:shift,
        torso:[g*.039-a*.041-s*.018+speech*headStress*.021,-shift*1.5+.045*e*toward,.018*g-.022*announce+.013*handStress],
        head:[g*.112+headStress*.043+approval*.093-.034*announce,
          gazeAware*(-g*.061+e*.063*toward+shift*3),gazeAware*(.10*g+.025*announce-.045*approval)+.018*headStress],
        elbow:handStress*speech*.095,
        hand:handStress*speech*.086,
        reach:reachEase,
        wrist:[.307+.10*handStress*toward-.114*nearFace,.57+.17*announce+.09*approval+.294*nearFace,.274+.024*e-.055*nearFace],
        pencil:[-.73+1.10*nearFace,-.32-.58*nearFace,.24-.08*nearFace],
        pressure:1+1.50*Math.abs(shift)-.045*breathe+.045*g,
        shadowX:shift*.62
      };
    };
  };
})();
if(typeof module==="object"&&module.exports)module.exports=createTagoPerformance;

