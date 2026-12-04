/* إنجليزي يومي — daily English practice with pronunciation check */
(function () {
  "use strict";

  var STORE_KEY = "engdaily.v1";
  var state = loadState();

  function loadState() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (s && s.startDate) return s;
    } catch (e) {}
    var today = dateKey(new Date());
    var s = { startDate: today, best: {}, practiced: {}, days: {} };
    saveState(s);
    return s;
  }
  function saveState(s) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(s || state)); } catch (e) {}
  }
  function dateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function daysBetween(a, b) {
    var da = new Date(a + "T00:00:00"), db = new Date(b + "T00:00:00");
    return Math.round((db - da) / 86400000);
  }

  var DAYS = window.ENGLISH_DAYS || [];
  var totalDays = DAYS.length;
  var todayIndex = Math.min(daysBetween(state.startDate, dateKey(new Date())), totalDays - 1);
  if (todayIndex < 0) todayIndex = 0;
  var viewDay = todayIndex;

  var cardsEl = document.getElementById("cards");
  var tpl = document.getElementById("card-tpl");
  var toastEl = document.getElementById("toast");
  var toastTimer = null;

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 2600);
  }

  /* ---------- TTS ---------- */
  var voices = [];
  function refreshVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
  if (window.speechSynthesis) {
    refreshVoices();
    speechSynthesis.onvoiceschanged = refreshVoices;
  }
  function speak(text, rate) {
    if (!window.speechSynthesis) { toast("المتصفح ما يدعم الصوت"); return; }
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = rate || 0.92;
    var v = null;
    for (var i = 0; i < voices.length; i++) {
      if (voices[i].lang && voices[i].lang.replace("_", "-").indexOf("en-US") === 0) { v = voices[i]; break; }
    }
    if (!v) for (var j = 0; j < voices.length; j++) {
      if (voices[j].lang && voices[j].lang.indexOf("en") === 0) { v = voices[j]; break; }
    }
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  /* ---------- Speech recognition ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var activeRec = null;

  function normalizeWords(s) {
    return s.toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9'\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .filter(Boolean)
      .map(function (w) { return w.replace(/^'+|'+$/g, ""); });
  }

  /* Align target words to heard words; return per-target-word ok flags + score */
  function scoreSentence(target, heard) {
    var t = normalizeWords(target);
    var h = normalizeWords(heard);
    var flags = new Array(t.length).fill(false);
    var used = new Array(h.length).fill(false);
    /* greedy in-order matching with small lookahead window */
    var start = 0;
    for (var i = 0; i < t.length; i++) {
      var found = -1;
      for (var j = start; j < Math.min(h.length, start + 6); j++) {
        if (!used[j] && (h[j] === t[i] || closeEnough(h[j], t[i]))) { found = j; break; }
      }
      if (found >= 0) { flags[i] = true; used[found] = true; start = found + 1; }
    }
    var ok = flags.filter(Boolean).length;
    return { flags: flags, words: t, pct: t.length ? Math.round((ok / t.length) * 100) : 0 };
  }
  function closeEnough(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 2) return false;
    /* tiny edit distance for homophone-ish recognition slips */
    var d = editDist(a, b);
    return d <= (Math.max(a.length, b.length) >= 6 ? 2 : 1);
  }
  function editDist(a, b) {
    var m = a.length, n = b.length, prev = [], cur = [];
    for (var j = 0; j <= n; j++) prev[j] = j;
    for (var i = 1; i <= m; i++) {
      cur[0] = i;
      for (var j2 = 1; j2 <= n; j2++) {
        cur[j2] = Math.min(prev[j2] + 1, cur[j2 - 1] + 1, prev[j2 - 1] + (a[i - 1] === b[j2 - 1] ? 0 : 1));
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[n];
  }

  /* ---------- Rendering ---------- */
  function render() {
    cardsEl.innerHTML = "";
    var dayData = DAYS[viewDay];
    document.getElementById("empty-state").hidden = !!dayData;
    document.getElementById("day-label").textContent = dayData
      ? "اليوم " + (viewDay + 1) + " — " + dayData.title
      : "اليوم " + (viewDay + 1);
    document.getElementById("prev-day").disabled = viewDay <= 0;
    document.getElementById("next-day").disabled = viewDay >= totalDays - 1;

    /* day unlock notice: future days beyond today are viewable but marked */
    if (!dayData) { updateBars(); return; }

    dayData.sentences.forEach(function (s, idx) {
      var node = tpl.content.cloneNode(true);
      var card = node.querySelector(".card");
      card.querySelector(".num").textContent = idx + 1;
      card.querySelector(".en").textContent = s.en;
      card.querySelector(".ar").textContent = s.ar;

      var key = viewDay + ":" + idx;
      var best = state.best[key];
      var badge = card.querySelector(".best-badge");
      if (best != null) {
        badge.hidden = false;
        badge.textContent = best >= 85 ? "⭐ " + best + "%" : "أفضل نتيجة: " + best + "%";
      }

      card.querySelector(".listen").addEventListener("click", function () { speak(s.en, 0.92); });
      card.querySelector(".listen-slow").addEventListener("click", function () { speak(s.en, 0.55); });
      var micBtn = card.querySelector(".mic");
      micBtn.addEventListener("click", function () { practice(card, micBtn, s, key); });
      card.querySelector(".retry").addEventListener("click", function () { practice(card, micBtn, s, key); });

      cardsEl.appendChild(node);
    });
    updateBars();
    window.scrollTo(0, 0);
  }

  function updateBars() {
    var dayData = DAYS[viewDay];
    var done = 0;
    if (dayData) {
      dayData.sentences.forEach(function (s, idx) {
        if ((state.best[viewDay + ":" + idx] || 0) >= 60) done++;
      });
    }
    var total = dayData ? dayData.sentences.length : 10;
    document.getElementById("done-num").textContent = done;
    document.getElementById("day-progress-fill").style.width = total ? (done / total) * 100 + "%" : "0%";

    /* streak: consecutive days (from start) with >= 1 practiced sentence */
    var streak = 0;
    var d = new Date();
    for (var k = 0; k < 400; k++) {
      var key = dateKey(d);
      if (state.days[key]) { streak++; d.setDate(d.getDate() - 1); }
      else if (k === 0) { d.setDate(d.getDate() - 1); } /* today not yet: don't break */
      else break;
    }
    document.getElementById("streak-num").textContent = streak;

    /* totals */
    var practicedKeys = Object.keys(state.practiced);
    document.getElementById("total-practiced").textContent = practicedKeys.length;
    var sum = 0, cnt = 0;
    Object.keys(state.best).forEach(function (k) { sum += state.best[k]; cnt++; });
    document.getElementById("avg-score").textContent = cnt ? Math.round(sum / cnt) + "%" : "—";
  }

  /* ---------- Practice flow ---------- */
  function practice(card, micBtn, sentence, key) {
    if (!SR) {
      toast("التعرف على الصوت غير مدعوم في هذا المتصفح. على آيفون: استخدم سفاري بنظام iOS 17 أو أحدث.", 4200);
      return;
    }
    if (activeRec) { try { activeRec.stop(); } catch (e) {} return; }

    var rec = new SR();
    activeRec = rec;
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.continuous = false;

    var hint = card.querySelector(".recording-hint");
    var result = card.querySelector(".result");
    result.hidden = true;
    hint.hidden = false;
    micBtn.classList.add("recording");
    micBtn.textContent = "⏹️ إيقاف";

    var finished = false;
    function cleanup() {
      activeRec = null;
      hint.hidden = true;
      micBtn.classList.remove("recording");
      micBtn.textContent = "🎤 جرّب نطقك";
    }
    function finish(heardText) {
      if (finished) return;
      finished = true;
      cleanup();
      if (!heardText) { toast("ما سمعت شي واضح، حاول مرة أخرى"); return; }
      var sc = scoreSentence(sentence.en, heardText);

      /* persist */
      state.practiced[key] = true;
      state.days[dateKey(new Date())] = true;
      if (state.best[key] == null || sc.pct > state.best[key]) state.best[key] = sc.pct;
      saveState();

      /* render result */
      result.hidden = false;
      var ring = result.querySelector(".score-ring");
      ring.style.setProperty("--p", sc.pct);
      ring.style.setProperty("--ring-c", sc.pct >= 85 ? "var(--ok)" : sc.pct >= 60 ? "var(--mid)" : "var(--bad)");
      result.querySelector(".score-val").textContent = sc.pct + "%";
      var verdict = result.querySelector(".verdict");
      if (sc.pct >= 85) verdict.innerHTML = "ممتاز! 🎉<small>نطقك واضح، واصل!</small>";
      else if (sc.pct >= 60) verdict.innerHTML = "جيد 👍<small>ركّز على الكلمات الحمراء.</small>";
      else verdict.innerHTML = "حاول مرة أخرى 💪<small>استمع للجملة ببطء ثم أعد المحاولة.</small>";
      result.querySelector(".heard").textContent = heardText;

      var wc = result.querySelector(".wordcheck");
      wc.innerHTML = "";
      /* show original casing from the sentence */
      var origWords = sentence.en.replace(/[.!?,;:"]/g, "").split(/\s+/).filter(Boolean);
      sc.words.forEach(function (w, i) {
        var span = document.createElement("span");
        span.className = "w " + (sc.flags[i] ? "ok" : "bad");
        span.textContent = origWords[i] || w;
        wc.appendChild(span);
        wc.appendChild(document.createTextNode(" "));
      });
      updateBars();

      var badge = card.querySelector(".best-badge");
      var best = state.best[key];
      badge.hidden = false;
      badge.textContent = best >= 85 ? "⭐ " + best + "%" : "أفضل نتيجة: " + best + "%";

      if (sc.pct >= 60) speak("Well done", 1);
    }

    rec.onresult = function (ev) {
      var best = "";
      try {
        var res = ev.results[0];
        var top = res[0];
        best = top.transcript;
        /* prefer alternative with more target words matched */
        var bestScore = scoreSentence(sentence.en, best).pct;
        for (var i = 1; i < res.length; i++) {
          var p = scoreSentence(sentence.en, res[i].transcript).pct;
          if (p > bestScore) { bestScore = p; best = res[i].transcript; }
        }
      } catch (e) {}
      finish(best);
    };
    rec.onerror = function (ev) {
      cleanup();
      if (ev && ev.error === "not-allowed") {
        toast("الميكروفون محظور. فعّل الإذن من إعدادات المتصفح.", 4200);
      } else if (ev && ev.error === "no-speech") {
        toast("ما سمعت صوت، اقترب من الميكروفون وحاول مرة أخرى");
      } else if (ev && ev.error === "network") {
        toast("التعرف على الصوت يحتاج إنترنت");
      } else {
        toast("صار خطأ في التعرف على الصوت، حاول مرة أخرى");
      }
    };
    rec.onend = function () { if (!finished) { cleanup(); finish(null); } };

    try { rec.start(); } catch (e) { cleanup(); toast("تعذر تشغيل الميكروفون"); }
    /* stop when user taps the button again */
    micBtn.onclick = function () { try { rec.stop(); } catch (e) {} };
    setTimeout(function restore() {
      micBtn.onclick = null;
    }, 100);
  }

  /* ---------- Day navigation ---------- */
  document.getElementById("prev-day").addEventListener("click", function () {
    if (viewDay > 0) { viewDay--; render(); }
  });
  document.getElementById("next-day").addEventListener("click", function () {
    if (viewDay < totalDays - 1) { viewDay++; render(); }
  });

  /* ---------- Service worker ---------- */
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  render();
})();
