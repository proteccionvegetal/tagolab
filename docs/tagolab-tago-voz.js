"use strict";

const TAGO_RECORDED = new Map([
  ["Hola, soy Tago. Para empezar, cargá una tabla o probá con los datos de ejemplo.", "bienvenida"],
  ["Hola, soy Tago. Seguimos con el ensayo cuando quieras.", "retomar"],
  ["Para empezar, cargá un archivo o probá con los datos de ejemplo.", "cargar"],
  ["Bien, la tabla ya está cargada. Ahora elegí qué mediste y cuál fue la unidad del ensayo.", "tabla"],
  ["Está todo listo. Dale, ejecutá el análisis y después miramos los resultados.", "ejecutar"],
  ["Buen trabajo. Revisá el resumen y los gráficos de residuos.", "analisis"],
  ["Buen gráfico. Seguí así. Revisá qué representan las barras de error antes de descargarlo.", "grafico"],
]);


function createTagoVoice(onState,onBeat=()=>{}) {
  const engine = window.speechSynthesis;
  const Utterance = window.SpeechSynthesisUtterance;
  const supported = !!engine && typeof Utterance === "function";
  const canPlayClips = typeof window.Audio === "function";
  let active = null, clip = null, watchdog = 0, beatTimer = 0;

  function stop() {
    clearTimeout(watchdog);
    clearInterval(beatTimer);
    if (clip) {
      const old=clip;
      clip=null;
      old.pause();
      old.removeAttribute("src");
      old.load();
    }
    if (active) {
      active = null;
      engine.cancel();
    }
    onBeat("");
    onState("idle");
  }

  function clean(text) {
    return text.replace(/Kruskal[–-]Wallis/g, "Kruskal Wallis")
      .replace(/\bx\s*\+\s*0[,.]5\b/gi, "equis más cero coma cinco")
      .replace(/\bx\s*\+\s*1\b/gi, "equis más uno")
      .replace(/\bx\s*≥\s*[−-]0[,.]5/gi, "equis mayor o igual a menos cero coma cinco")
      .replace(/\bx\s*>\s*[−-]1\b/gi, "equis mayor que menos uno")
      .replace(/\b(\d+)\s*[–−]\s*(\d+)\b/g, "$1 a $2")
      .replace(/%/g, " por ciento").replace(/α/g, "alfa")
      .replace(/\bNA\b/g, "dato faltante").replace(/\bCLD\b/g, "letras de agrupamiento")
      .replace(/\bEE\b/g, "error estándar").replace(/\bDE\b/g, "desvío estándar")
      .replace(/\bWebR\b/g, "R en el navegador").replace(/\.R\b/g, "script de erre")
      .replace(/\bCSV\b/g, "ce ese ve").replace(/\bSVG\b/g, "ese ve ge").replace(/\bTXT\b/g, "texto")
      .replace(/\*\*?|[…]/g, " ").replace(/\s+/g, " ").trim();
  }
  function play(words) {
    stop();
    if (!words.trim()) return;
    const name = TAGO_RECORDED.get(words.trim());
    if (canPlayClips && name) {
      let sound;
      try {
        sound = new window.Audio(new URL("tago-voz/"+name+".mp3?v=1", document.baseURI).href);
      } catch {
        return speak(words);
      }
      clip=sound;
      sound.volume=0.87;
      function end(fallback) {
        if (clip!==sound) return;
        stop();
        if (fallback) speak(words);
      }
      sound.onplaying=()=>{
        if(clip!==sound)return;
        clearTimeout(watchdog);
        clearInterval(beatTimer);
        onState("speaking");
        // Match movement to playback; these are timing cues, not phoneme analysis.
        const density=words.trim().split(/\s+/).length;
        let prior=-1;
        beatTimer=setInterval(()=>{
          if(clip!==sound||sound.paused||!Number.isFinite(sound.duration))return;
          const beat=Math.floor(sound.currentTime / sound.duration * density);
          if(beat!==prior){prior=beat;onBeat(beat+":"+["a","i","o"][beat%3]);}
        },70);
      };
      sound.onended=()=>end(false);
      sound.onerror=()=>end(true);
      onState("pending");
      watchdog=setTimeout(()=>end(true),4500);
      try { Promise.resolve(sound.play()).catch(()=>end(true)); } catch { end(true); }
      return;
    }
    speak(words);
  }

  function speak(words) {
    if (!supported) return onState("error");
    const speech = new Utterance(clean(words));
    const spanish = engine.getVoices().filter(v => /^es(?:[-_]|$)/i.test(v.lang));
    const order = ["es-ar", "es-419", "es-es"];
    const rank = v => { const i=order.indexOf(v.lang.toLowerCase().replace(/_/g, "-")); return i<0 ? order.length : i; };
    spanish.sort((a,b)=>rank(a)-rank(b) || Number(b.localService)-Number(a.localService));
    if(spanish.length) speech.voice=spanish[0];
    speech.lang = speech.voice?.lang || "es-AR";
    speech.rate = 0.96;
    speech.pitch = 1;
    speech.volume = 0.87;
    function end(state) {
      if(active!==speech)return;
      clearTimeout(watchdog);
      active=null;
      onBeat("");
      onState(state);
    }
    speech.onstart = ()=>{
      if(active!==speech)return;
      clearTimeout(watchdog);
      onState("speaking");
    };
    speech.onboundary = e=>{
      if(active!==speech||e.name==="sentence")return;
      const word=speech.text.slice(e.charIndex).match(/^[^\p{L}]*([\p{L}]+)/u)?.[1]||"";
      const vowel=word.toLowerCase().match(/[aeiouáéíóú]/)?.[0]||"a";
      const shape=/[ouóú]/.test(vowel)?"o":/[ieíé]/.test(vowel)?"i":"a";
      onBeat(e.charIndex+":"+shape);
    };
    speech.onend = ()=>end("idle");
    speech.onerror = ()=>end("error");
    active=speech;
    onState("pending");
    watchdog=setTimeout(()=>{
      if(active!==speech)return;
      end("error");
      engine.cancel();
    },5000);
    try { engine.speak(speech); } catch { end("error"); }
  }

  if(supported) engine.getVoices(); // Prime async voice discovery; each read uses the latest list.
  return {supported:supported||canPlayClips,play,stop,get active(){return !!(active||clip);}};
}

