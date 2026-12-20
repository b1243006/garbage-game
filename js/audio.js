// 聲音全部用 Web Audio 現場合成，不放任何音檔。
// 垃圾車音樂是貝多芬〈給愛麗絲〉的開頭（公有領域），用像音樂盒的音色加上左手的分解和弦。

// 一輪 48 個十六分音符：[開始, 音名, 長度, 聲部]，m = 旋律、l = 左手
const SCORE = (() => {
  const ev = [];
  const run = (t0) => ["E5", "D#5", "E5", "B4", "D5", "C5"].forEach((n, i) => ev.push([t0 + i, n, 1, "m"]));
  const bar = (t0, melody, lh, rh) => {
    ev.push([t0, melody, 2, "m"]);
    lh.forEach((n, i) => ev.push([t0 + i, n, 3, "l"]));
    rh.forEach((n, i) => ev.push([t0 + 3 + i, n, 1, "m"]));
  };
  run(0);
  bar(6, "A4", ["A2", "E3", "A3"], ["C4", "E4", "A4"]);
  bar(12, "B4", ["E2", "E3", "G#3"], ["E4", "G#4", "B4"]);
  bar(18, "C5", ["A2", "E3", "A3"], ["E4", "E5", "D#5"]);
  run(24);
  bar(30, "A4", ["A2", "E3", "A3"], ["C4", "E4", "A4"]);
  bar(36, "B4", ["E2", "E3", "G#3"], ["E4", "C5", "B4"]);
  ev.push([42, "A4", 4, "m"]);
  ["A2", "E3", "A3"].forEach((n, i) => ev.push([42 + i, n, 3, "l"]));
  ev.push([46, "E5", 1, "m"], [47, "D#5", 1, "m"]);
  return ev;
})();
const LOOP_UNITS = 48;

function freq(note) {
  const m = note.match(/([A-G])(#?)(\d)/);
  const semi = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] ? 1 : 0);
  return 440 * 2 ** ((semi + (Number(m[3]) - 4) * 12) / 12);
}

export class Audio {
  constructor(muted = false, vol = {}) {
    this.muted = muted;
    this.vol = { music: vol.music ?? 1, sfx: vol.sfx ?? 1 };     // 設定畫面的兩條音量（0～1）
    this.ctx = null;
    this.musicTimer = null;
    this.musicOn = false;
    this.tempo = 1;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 4;
      this.master = ctx.createGain(); this.master.gain.value = 0.9;
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.55 * this.vol.music;
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.vol.sfx;
      this.musicBus.connect(this.master); this.sfxBus.connect(this.master);
      this.master.connect(comp).connect(ctx.destination);
      const len = ctx.sampleRate * 0.6, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      this.ctx = ctx;
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  ready() {
    if (this.muted || !this.ensure()) return false;
    if (this.ctx.state !== "running" && this.ctx.state !== "closed") this.ctx.resume().catch(() => {});     // iPhone 切出去再回來會變成 interrupted
    return true;
  }
  // 從別的 App 切回來：把聲音叫醒
  wake() { if (this.ctx && this.ctx.state !== "running" && this.ctx.state !== "closed") this.ctx.resume().catch(() => {}); }
  setVolume(kind, v) {
    this.vol[kind] = Math.max(0, Math.min(1, v));
    if (!this.ctx) return;
    const bus = kind === "music" ? this.musicBus : this.sfxBus;
    bus.gain.setTargetAtTime(kind === "music" ? 0.55 * this.vol.music : this.vol.sfx, this.ctx.currentTime, 0.03);
  }

  setMuted(m) {
    this.muted = m;
    if (m) this.stopMusic();
  }
  setTempo(k) { this.tempo = k; }

  tone(f, start, dur, { type = "triangle", vol = 0.12, bus = this.sfxBus, slide = 0, attack = 0.012 } = {}) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, start);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(bus);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  // 音樂盒的一個音：基音加一點高八度，很快地衰減
  bell(f, start, dur, vol, bus) {
    this.tone(f, start, dur, { type: "triangle", vol, bus, attack: 0.006 });
    this.tone(f * 2, start, dur * 0.5, { type: "sine", vol: vol * 0.35, bus, attack: 0.004 });
  }

  hiss(start, dur, { vol = 0.08, from = 2400, to = 600, q = 0.8 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(from, start);
    f.frequency.exponentialRampToValueAtTime(to, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  // 垃圾車音樂：一直重複，直到 stopMusic()。每次開始都用一個新的音量節點，
  // 停的時候把那個節點淡掉，已經排進去的音就不會跟下一次的音樂疊在一起。
  // style："truck" 是遊戲裡垃圾車的音樂；"title" 是首頁用的，同一首曲子放慢、放輕，底下墊一層長音
  startMusic(style = "truck") {
    if (!this.ready()) return;
    if (this.musicOn && this.musicStyle === style) return;
    this.stopMusic();
    this.musicOn = true;
    this.musicStyle = style;
    const title = style === "title";
    const bus = this.ctx.createGain();
    bus.connect(this.musicBus);
    this.loopBus = bus;
    let round = 0;
    const loop = () => {
      if (!this.musicOn || this.muted || this.loopBus !== bus) return;
      const unit = (title ? 0.225 : 0.17) / (title ? 1 : this.tempo);
      const t0 = this.ctx.currentTime + 0.06;
      const high = round % 4 === 2;              // 每四輪有一輪高八度、輕一點
      const k = title ? 0.5 : 1;
      for (const [t, n, len, voice] of SCORE) {
        if (voice === "m") this.bell(freq(n) * (high ? 2 : 1), t0 + t * unit, Math.max(0.32, len * unit * 1.6), (high ? 0.085 : 0.12) * k, bus);
        else this.tone(freq(n), t0 + t * unit, len * unit * 1.5, { type: "sine", vol: 0.075 * k, bus });
      }
      if (title) {   // 墊在下面的長音：A 小調和 E 大調輪流
        const PAD = [[6, ["A2", "E3", "C4"]], [12, ["E2", "B2", "G#3"]], [18, ["A2", "E3", "C4"]], [30, ["A2", "E3", "C4"]], [36, ["E2", "B2", "G#3"]], [42, ["A2", "E3", "A3"]]];
        for (const [t, notes] of PAD) for (const n of notes) this.tone(freq(n), t0 + t * unit, unit * 6.4, { type: "sine", vol: 0.022, bus, attack: 0.5 });
      }
      round += 1;
      this.musicTimer = setTimeout(loop, LOOP_UNITS * unit * 1000 - 40);
    };
    loop();
  }

  stopMusic() {
    this.musicOn = false;
    this.musicStyle = null;
    clearTimeout(this.musicTimer);
    const bus = this.loopBus;
    this.loopBus = null;
    if (bus && this.ctx) {
      const t = this.ctx.currentTime;
      bus.gain.setValueAtTime(1, t);
      bus.gain.linearRampToValueAtTime(0.0001, t + 0.25);
      setTimeout(() => { try { bus.disconnect(); } catch { /* 已經斷開 */ } }, 600);
    }
  }

  sfx(kind, n = 1) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + 0.01;
    if (kind === "ok") {
      const up = 2 ** (Math.min(n - 1, 7) / 12);  // 連擊越多，音越高
      this.tone(784 * up, t, 0.14, { type: "triangle", vol: 0.16 });
      this.tone(1175 * up, t + 0.08, 0.22, { type: "triangle", vol: 0.16 });
      this.tone(2350 * up, t + 0.08, 0.3, { type: "sine", vol: 0.05 });
    } else if (kind === "bad") {
      this.tone(220, t, 0.22, { type: "sawtooth", vol: 0.09, slide: 0.6 });
      this.tone(160, t + 0.14, 0.3, { type: "sawtooth", vol: 0.09, slide: 0.6 });
    } else if (kind === "throw") {
      this.hiss(t, 0.26, { vol: 0.09, from: 900, to: 3200 });
    } else if (kind === "star") {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.09, 0.3, { type: "triangle", vol: 0.14 }));
    } else if (kind === "starpop") {
      this.tone(880 * 2 ** ((n - 1) * 4 / 12), t, 0.28, { type: "triangle", vol: 0.16 });
      this.tone(1760 * 2 ** ((n - 1) * 4 / 12), t, 0.4, { type: "sine", vol: 0.06 });
    } else if (kind === "tick") {
      this.tone(1300, t, 0.05, { type: "square", vol: 0.035 });
    } else if (kind === "horn") {
      this.tone(311, t, 0.5, { type: "sawtooth", vol: 0.07 });
      this.tone(392, t, 0.5, { type: "sawtooth", vol: 0.06 });
      this.tone(311, t + 0.62, 0.3, { type: "sawtooth", vol: 0.07 });
      this.tone(392, t + 0.62, 0.3, { type: "sawtooth", vol: 0.06 });
    } else if (kind === "click") {
      this.tone(660, t, 0.07, { type: "triangle", vol: 0.1 });
    } else if (kind === "pop") {
      this.tone(520, t, 0.1, { type: "sine", vol: 0.1, slide: 1.8 });
    } else if (kind === "whoosh") {
      this.hiss(t, 0.42, { vol: 0.07, from: 400, to: 2600, q: 0.5 });
    } else if (kind === "brake") {
      this.hiss(t, 0.5, { vol: 0.06, from: 5200, to: 2400, q: 1.4 });
    } else if (kind === "combo") {
      [0, 4, 7].forEach((s, i) => this.tone(880 * 2 ** (s / 12), t + i * 0.05, 0.16, { type: "square", vol: 0.05 }));
    } else if (kind === "hover") {            // 滑鼠滑過按鈕：很輕的一聲
      this.tone(1180, t, 0.045, { type: "sine", vol: 0.028 });
    } else if (kind === "blip") {             // 對話一個字一個字出來的聲音
      this.tone(300 + Math.random() * 50, t, 0.05, { type: "triangle", vol: 0.03 });
    } else if (kind === "open") {
      this.tone(520, t, 0.09, { type: "triangle", vol: 0.07 });
      this.tone(780, t + 0.06, 0.14, { type: "triangle", vol: 0.07 });
    } else if (kind === "back") {
      this.tone(620, t, 0.08, { type: "triangle", vol: 0.06 });
      this.tone(440, t + 0.06, 0.12, { type: "triangle", vol: 0.06 });
    } else if (kind === "levelup") {          // 升級：往上爬的六個音，最後一個拉長
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, t + i * 0.085, i === 5 ? 0.7 : 0.22, { type: "triangle", vol: 0.15 }));
      [1047, 1568, 2093].forEach((f) => this.tone(f, t + 0.52, 0.8, { type: "sine", vol: 0.05 }));
    } else if (kind === "xp") {
      this.tone(1320, t, 0.06, { type: "sine", vol: 0.05 });
      this.tone(1760, t + 0.05, 0.1, { type: "sine", vol: 0.05 });
    } else if (kind === "hi") {               // 大哥打招呼
      this.tone(392, t, 0.12, { type: "triangle", vol: 0.1 });
      this.tone(523, t + 0.1, 0.2, { type: "triangle", vol: 0.1 });
    } else if (kind === "step") {             // 腳步聲：很短、很悶的一下
      this.hiss(t, 0.06, { vol: 0.03, from: 520 + Math.random() * 160, to: 240, q: 1.2 });
    } else if (kind === "jump") {
      this.tone(330, t, 0.16, { type: "sine", vol: 0.07, slide: 1.9 });
    } else if (kind === "doorbell") {         // 進店的門鈴：叮咚
      this.bell(1319, t, 0.5, 0.12, this.sfxBus);
      this.bell(1047, t + 0.26, 0.7, 0.12, this.sfxBus);
    } else if (kind === "meow") {
      this.tone(620, t, 0.14, { type: "triangle", vol: 0.09, slide: 1.5 });
      this.tone(930, t + 0.13, 0.3, { type: "triangle", vol: 0.09, slide: 0.62 });
    } else if (kind === "clunk") {            // 販賣機掉飲料
      this.tone(140, t, 0.12, { type: "square", vol: 0.07, slide: 0.6 });
      this.tone(95, t + 0.14, 0.16, { type: "square", vol: 0.08, slide: 0.7 });
      this.hiss(t + 0.14, 0.12, { vol: 0.05, from: 1800, to: 500 });
    } else if (kind === "sticker") {
      [659, 880, 1319].forEach((f, i) => this.tone(f, t + i * 0.07, 0.25, { type: "triangle", vol: 0.13 }));
    }
  }
}
