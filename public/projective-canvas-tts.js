(function () {
  const COLORS = [
    { name: 'Merah', hex: '#DC2626' },
    { name: 'Kuning', hex: '#EAB308' },
    { name: 'Hijau', hex: '#16A34A' },
    { name: 'Biru', hex: '#2563EB' },
    { name: 'Cokelat', hex: '#92400E' },
    { name: 'Hitam', hex: '#1E293B' },
  ];
  const SIZES = [
    { label: 'Tipis', width: 3 },
    { label: 'Sedang', width: 7 },
    { label: 'Tebal', width: 14 },
  ];

  const Tts = {
    muted: localStorage.getItem('appvkotest_tts_muted') === '1',
    supported() {
      return typeof window !== 'undefined' && 'speechSynthesis' in window;
    },
    setMuted(val) {
      this.muted = !!val;
      localStorage.setItem('appvkotest_tts_muted', this.muted ? '1' : '0');
      if (this.muted) this.stop();
    },
    _speakTimer: null,
    _cachedVoice: null,
    pickVoice() {
      if (!this.supported()) return null;
      const voices = window.speechSynthesis.getVoices() || [];
      const idVoices = voices.filter((v) => /^id[-_]?/i.test(v.lang || ''));
      if (!idVoices.length) return this._cachedVoice;

      const scoreVoice = (v) => {
        const name = (v.name || '').toLowerCase();
        let score = 0;
        // Prioritaskan suara perempuan Indonesia (Gadis, Google Bahasa Indonesia, Damayanti, female)
        if (/gadis|damayanti|female|perempuan|wanita/.test(name)) score += 100;
        if (/google bahasa indonesia/.test(name)) score += 90;
        if (/natural|neural|online/.test(name)) score += 40;
        if (/microsoft|google/.test(name)) score += 20;
        // Hindari suara laki-laki (Ardi, Andika, male)
        if (/ardi|andika|\bmale\b|pria/.test(name)) score -= 80;
        return score;
      };

      const sorted = [...idVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
      this._cachedVoice = sorted[0] || null;
      return this._cachedVoice;
    },
    speak(text, stage) {
      if (!this.supported() || this.muted || !text) return;
      this.stop();
      const cleaned = String(text)
        .replace(/\.{3}|…|·/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return;

      const isChild = String(stage || '').toUpperCase() === 'SD';
      const baseRate = isChild ? 0.94 : 0.98;
      const basePitch = isChild ? 1.08 : 1.05;
      const clauses = cleaned.split(/(?<=[.?!:;])\s+/).filter(Boolean);
      const voice = this.pickVoice();

      const speakNext = (idx) => {
        if (this.muted || idx >= clauses.length) return;
        const clause = clauses[idx];
        const u = new SpeechSynthesisUtterance(clause);
        u.lang = 'id-ID';
        if (voice) u.voice = voice;
        let pauseMs = 200;
        if (clause.endsWith('?')) {
          u.pitch = Math.min(1.2, basePitch + 0.06);
          u.rate = Math.max(0.8, baseRate * 0.95);
          pauseMs = 260;
        } else if (clause.endsWith('!')) {
          u.pitch = Math.min(1.2, basePitch + 0.04);
          u.rate = Math.min(1.15, baseRate * 1.02);
          pauseMs = 240;
        } else if (clause.endsWith(':') || clause.endsWith(';')) {
          u.pitch = basePitch;
          u.rate = Math.max(0.8, baseRate * 0.98);
          pauseMs = 180;
        } else {
          u.pitch = basePitch;
          u.rate = baseRate;
        }
        u.onend = () => {
          if (idx + 1 < clauses.length && !this.muted) {
            this._speakTimer = setTimeout(() => speakNext(idx + 1), pauseMs);
          }
        };
        window.speechSynthesis.speak(u);
      };

      speakNext(0);
    },
    stop() {
      if (this._speakTimer) {
        clearTimeout(this._speakTimer);
        this._speakTimer = null;
      }
      if (this.supported()) window.speechSynthesis.cancel();
    },
    attach(btn, getText) {
      if (!btn) return;
      if (!this.supported()) {
        btn.style.display = 'none';
        return;
      }
      btn.onclick = () => this.speak(getText());
    },
    mountMuteToggle(btn) {
      if (!btn) return;
      if (!this.supported()) {
        btn.style.display = 'none';
        return;
      }
      const sync = () => {
        btn.textContent = this.muted ? '🔇' : '🔊';
        btn.setAttribute('aria-pressed', String(this.muted));
      };
      sync();
      btn.onclick = () => {
        this.setMuted(!this.muted);
        sync();
      };
    },
  };

  if (Tts.supported() && 'onvoiceschanged' in window.speechSynthesis) {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      Tts.pickVoice();
    });
    Tts.pickVoice();
  }

  const ProjectiveCanvas = {
    mount(host, opts = {}) {
      const minStrokes = opts.minStrokes ?? 5;
      const minDurationMs = opts.minDurationMs ?? 10000;
      const onChange = opts.onChange || (() => {});

      let strokes = [];
      let history = [[]];
      let activeColor = COLORS[5].hex;
      let activeSize = SIZES[1].width;
      let drawingMs = 0;
      let pointerDownAt = null;
      let firstStrokeAt = null;
      let tickTimer = null;

      host.innerHTML = `
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
          ${COLORS.map((c, i) => `<button type="button" data-color="${c.hex}" aria-label="${c.name}" style="min-width:56px;min-height:56px;border-radius:12px;border:3px solid ${i === 5 ? 'var(--ink)' : 'var(--line)'};background:${c.hex};cursor:pointer;"></button>`).join('')}
        </div>
        <div style="display:flex; gap:6px; margin-bottom:8px;">
          ${SIZES.map((s, i) => `<button type="button" data-size="${s.width}" class="pill" style="flex:1;justify-content:center;border-width:${i === 1 ? '3px' : '1px'};">${s.label}</button>`).join('')}
        </div>
        <canvas aria-label="Area menggambar" style="width:100%;height:260px;background:var(--card, #FFFFFF);border:2px dashed var(--line, #CFE0F7);border-radius:var(--r-card, 16px);touch-action:none;display:block;margin-bottom:8px;"></canvas>
        <div style="display:flex; gap:8px; margin-bottom:8px;">
          <button type="button" data-act="undo" class="btn soft" style="margin:0;flex:1;">↩ Undo</button>
          <button type="button" data-act="clear" class="btn soft" style="margin:0;flex:1;">🗑 Ulangi</button>
        </div>
        <div data-status class="muted"></div>
      `;

      const canvas = host.querySelector('canvas');
      const statusEl = host.querySelector('[data-status]');
      const ctx = canvas.getContext('2d');

      function redraw() {
        canvas.width = canvas.offsetWidth || 400;
        canvas.height = 260;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (const st of strokes) {
          if (st.points.length < 2) continue;
          ctx.strokeStyle = st.color;
          ctx.lineWidth = st.size;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(st.points[0].x * canvas.width, st.points[0].y * canvas.height);
          for (let i = 1; i < st.points.length; i++) {
            ctx.lineTo(st.points[i].x * canvas.width, st.points[i].y * canvas.height);
          }
          ctx.stroke();
        }
      }

      function notify() {
        const dragMs = drawingMs + (pointerDownAt ? Date.now() - pointerDownAt : 0);
        const elapsedMs = firstStrokeAt ? Date.now() - firstStrokeAt : 0;
        const totalMs = Math.max(dragMs, elapsedMs);
        const valid = strokes.length >= minStrokes && totalMs >= minDurationMs;
        statusEl.textContent = `Goresan: ${strokes.length}/${minStrokes} · Waktu: ${Math.floor(totalMs / 1000)}d/${Math.floor(minDurationMs / 1000)}d`;
        onChange({ strokeCount: strokes.length, drawingMs: totalMs, valid });
        if (valid && tickTimer) {
          clearInterval(tickTimer);
          tickTimer = null;
        }
      }

      let currentStroke = null;
      const getPt = (e) => {
        const r = canvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) / (r.width || 1), y: (e.clientY - r.top) / (r.height || 1) };
      };

      canvas.onpointerdown = (e) => {
        pointerDownAt = Date.now();
        if (!firstStrokeAt) {
          firstStrokeAt = pointerDownAt;
          if (!tickTimer) {
            tickTimer = setInterval(() => {
              if (!document.body.contains(host)) {
                clearInterval(tickTimer);
                tickTimer = null;
                return;
              }
              notify();
            }, 400);
          }
        }
        currentStroke = { color: activeColor, size: activeSize, points: [getPt(e)] };
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointermove = (e) => {
        if (!currentStroke) return;
        currentStroke.points.push(getPt(e));
        redraw();
        ctx.strokeStyle = currentStroke.color;
        ctx.lineWidth = currentStroke.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(currentStroke.points[0].x * canvas.width, currentStroke.points[0].y * canvas.height);
        for (let i = 1; i < currentStroke.points.length; i++) {
          ctx.lineTo(currentStroke.points[i].x * canvas.width, currentStroke.points[i].y * canvas.height);
        }
        ctx.stroke();
        notify();
      };
      const endStroke = () => {
        if (!currentStroke) return;
        if (pointerDownAt) {
          drawingMs += Date.now() - pointerDownAt;
          pointerDownAt = null;
        }
        if (currentStroke.points.length >= 2) {
          strokes = [...strokes, currentStroke];
          history.push(strokes.map((s) => ({ ...s, points: [...s.points] })));
        }
        currentStroke = null;
        redraw();
        notify();
      };
      canvas.onpointerup = endStroke;
      canvas.onpointercancel = endStroke;

      host.querySelectorAll('[data-color]').forEach((b) => {
        b.onclick = () => {
          activeColor = b.getAttribute('data-color');
          host.querySelectorAll('[data-color]').forEach((x) => (x.style.borderColor = 'var(--line)'));
          b.style.borderColor = 'var(--ink)';
        };
      });
      host.querySelectorAll('[data-size]').forEach((b) => {
        b.onclick = () => {
          activeSize = Number(b.getAttribute('data-size'));
          host.querySelectorAll('[data-size]').forEach((x) => (x.style.borderWidth = '1px'));
          b.style.borderWidth = '3px';
        };
      });
      host.querySelector('[data-act="undo"]').onclick = () => {
        if (history.length > 1) {
          history.pop();
          strokes = history[history.length - 1].map((s) => ({ ...s, points: [...s.points] }));
          redraw();
          notify();
        }
      };
      host.querySelector('[data-act="clear"]').onclick = () => {
        strokes = [];
        history.push([]);
        redraw();
        notify();
      };

      const onResize = () => redraw();
      window.addEventListener('resize', onResize);
      redraw();
      notify();

      return {
        finish() {
          return new Promise((resolve) => {
            redraw();
            canvas.toBlob((blob) => {
              resolve({ blob, strokeCount: strokes.length, drawingMs });
            }, 'image/png');
          });
        },
        destroy() {
          window.removeEventListener('resize', onResize);
          host.innerHTML = '';
        },
      };
    },
  };

  window.Tts = Tts;
  window.ProjectiveCanvas = ProjectiveCanvas;
})();
