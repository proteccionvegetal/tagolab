"use strict";

// Effects are synthesized locally and start once browser audio is permitted by a user gesture.
const tagoAudio = (() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const intervals = { write: 250, paper: 400, success: 850, pop: 600, attention: 1450 };
  let ctx, master, noise, active = false, request = 0;
  const running = new Set();
  const last = new Map();

  function finish(source, nodes) {
    running.delete(source);
    for (const node of [source, ...nodes]) {
      try { node.disconnect(); } catch { /* already detached */ }
    }
  }

  function sourceGroup(source, nodes, at, duration) {
    running.add(source);
    source.onended = () => finish(source, nodes);
    try {
      source.start(at);
      source.stop(at + duration + 0.015);
    } catch {
      finish(source, nodes);
    }
  }

  function gainShape(time, duration, level, attack) {
    const node = ctx.createGain();
    node.gain.setValueAtTime(0.0001, time);
    node.gain.exponentialRampToValueAtTime(level, time + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    node.connect(master);
    return node;
  }

  function scratch(at, duration, freq, level, q) {
    if (!noise) {
      const length = Math.ceil(ctx.sampleRate * 0.42);
      noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < length; i++) {
        previous = previous * 0.32 + (Math.random() * 2 - 1) * 0.68;
        data[i] = previous;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, at);
    filter.frequency.linearRampToValueAtTime(freq * 0.68, at + duration);
    filter.Q.value = q;
    const envelope = gainShape(at, duration, level, 0.012);
    source.connect(filter);
    filter.connect(envelope);
    sourceGroup(source, [filter, envelope], at, duration);
  }

  function tone(at, duration, freq, level) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, at);
    const envelope = gainShape(at, duration, level, 0.025);
    osc.connect(envelope);
    sourceGroup(osc, [envelope], at, duration);
  }

  function mute() {
    if (master && ctx) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime);
    }
    for (const source of running) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    last.clear();
  }

  return Object.freeze({
    get supported() { return typeof Audio === "function"; },
    get enabled() { return active; },
    async setEnabled(enabled) {
      const token = ++request;
      active = false;
      if (!enabled || !this.supported) {
        mute();
        return false;
      }
      try {
        if (!ctx || ctx.state === "closed") {
          ctx = new Audio();
          noise = undefined;
          master = ctx.createGain();
          master.gain.value = 0;
          master.connect(ctx.destination);
        }
        if (ctx.state !== "running") await ctx.resume();
        if (token !== request) return active;
        if (ctx.state !== "running") return false;
        master.gain.setValueAtTime(0.38, ctx.currentTime);
        active = true;
        return true;
      } catch {
        if (token === request) mute();
        return false;
      }
    },
    play(kind) {
      const interval = intervals[kind];
      if (!active || !ctx || ctx.state !== "running" || document.hidden ||
          !Object.hasOwn(intervals, kind)) return false;
      const now = performance.now();
      if (now - (last.get(kind) ?? -Infinity) < interval) return false;
      last.set(kind, now);
      const at = ctx.currentTime + 0.014;
      try {
        if (kind === "write") {
          scratch(at, 0.054, 2100, 0.115, 0.9);
          scratch(at + 0.066, 0.079, 1780, 0.125, 1.05);
          scratch(at + 0.151, 0.062, 2350, 0.09, 0.9);
        } else if (kind === "paper") {
          scratch(at, 0.18, 1120, 0.17, 0.72);
          scratch(at + 0.11, 0.155, 720, 0.09, 0.78);
        } else if (kind === "pop") {
          tone(at, 0.14, 523.25, 0.12);
          tone(at + 0.044, 0.15, 783.99, 0.075);
        } else if (kind === "attention") {
          tone(at, 0.18, 440, 0.12);
          tone(at + 0.115, 0.18, 392, 0.078);
        } else {
          tone(at, 0.19, 392, 0.17);
          tone(at + 0.087, 0.22, 493.88, 0.14);
          tone(at + 0.171, 0.27, 587.33, 0.11);
        }
        return true;
      } catch {
        return false;
      }
    }
  });
})();
