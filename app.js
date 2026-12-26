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
  var lastEnd = 0;
  var liveRec = null; /* recognition object currently holding the mic, tracked across sessions */
  var IS_IOS = window.__FORCE_IOS || /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var DEBUG = /[?&]debug=1/.test(location.search);
  var dbgEl = null;
  function dbg(msg) {
    if (!DEBUG) return;
    if (!dbgEl) { dbgEl = document.createElement("div"); dbgEl.id = "dbg-log"; document.body.appendChild(dbgEl); }
    var t = new Date();
    dbgEl.textContent += ("0" + t.getMinutes()).slice(-2) + ":" + ("0" + t.getSeconds()).slice(-2) + " " + msg + "\n";
    dbgEl.scrollTop = dbgEl.scrollHeight;
  }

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
      card.querySelector(".fb-score").addEventListener("click", function () {
        var input = card.querySelector(".fb-input");
        var t = (input.value || "").trim();
        if (!t) { toast("انطق أو اكتب الجملة أولاً"); return; }
        card.querySelector(".fallback").hidden = true;
        input.value = "";
        showResult(card, s, key, t);
      });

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
  function showFallback(card) {
    var fb = card.querySelector(".fallback");
    if (fb) fb.hidden = false;
  }

  function practice(card, micBtn, sentence, key) {
    var hint = card.querySelector(".recording-hint");
    var result = card.querySelector(".result");

    /* second tap = Stop */
    if (activeRec && activeRec.card === card) { activeRec.stop(); return; }
    if (activeRec) { activeRec.stop(); }

    if (!SR) {
      toast("التعرف على الصوت غير مدعوم في هذا المتصفح. على آيفون: استخدم سفاري.", 4200);
      return;
    }
    if (window.speechSynthesis) speechSynthesis.cancel();
    /* a playing <audio> element breaks the next recognition on iOS (WebKit bug 321436) */
    document.querySelectorAll("audio.playback").forEach(function (a) {
      try { a.pause(); } catch (e) {}
      try { a.removeAttribute("src"); a.load(); } catch (e) {}
    });
    dbg("practice: start card " + key);

    /* Full teardown of any recognition still holding the mic. Safari aborts a new
       recognition that starts before the previous one released the audio session. */
    var teardownWait = 0;
    if (liveRec) {
      var prev = liveRec; liveRec = null;
      try { prev.abort(); } catch (e) {}
      teardownWait = 700;
    }

    var session = { card: card, stopped: false, finalText: "", rec: null, mr: null, stream: null, chunks: [], mime: "", ended: false, errs: [], liveText: "", restarts: 0, startRetries: 0, heardAnySound: false };
    activeRec = session;

    result.hidden = true;
    var fb0 = card.querySelector(".fallback"); if (fb0) fb0.hidden = true;
    hint.hidden = false;
    hint.textContent = "🎙️ يسجّل… انطق الجملة ثم اضغط إيقاف";
    micBtn.classList.add("recording");
    micBtn.textContent = "⏹️ إيقاف";
    var old = card.querySelector(".playback"); if (old) old.remove();

    function startSR() {
      if (session.stopped || session.srActive) return;
      /* never overlap recognitions: abort a lingering one from a previous session first */
      if (liveRec && liveRec._session !== session) {
        var lingering = liveRec; liveRec = null;
        try { lingering.abort(); } catch (e) {}
      }
      var rec = new SR();
      rec._session = session;
      session.rec = rec; session.srActive = true;
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.onstart = function () { dbg("sr: start"); };
      rec.onaudiostart = function () { dbg("sr: audiostart"); };
      /* iOS 27 deaf sessions fire start+audiostart but never soundstart (WebKit 326069),
         so soundstart/speechstart/result are the "alive" signals */
      rec.onsoundstart = function () { session.heardAnySound = true; dbg("sr: soundstart"); };
      rec.onspeechstart = function () { session.heardAnySound = true; dbg("sr: speechstart"); };
      rec.onresult = function (ev) {
        session.heardAnySound = true;
        session.startRetries = 0; /* recognition is alive: reset the abort-retry budget */
        var fin = "", interim = "";
        for (var i = 0; i < ev.results.length; i++) {
          var r = ev.results[i];
          if (r.isFinal) {
            var best = r[0].transcript, bs = scoreSentence(sentence.en, best).pct;
            for (var a = 1; a < r.length; a++) {
              var p = scoreSentence(sentence.en, r[a].transcript).pct;
              if (p > bs) { bs = p; best = r[a].transcript; }
            }
            fin += " " + best;
          } else interim += " " + r[0].transcript;
        }
        session.segFinal = fin; session.segInterim = interim;
        session.liveText = (session.finalText + " " + fin + " " + interim).replace(/\s+/g, " ").trim();
        dbg("sr: result " + session.liveText.length + " chars");
      };
      rec.onerror = function (ev) {
        var code = ev && ev.error;
        dbg("sr: error " + code);
        if (!code) return;
        if (code === "not-allowed") { session.denied = true; toast("الميكروفون محظور. فعّل الإذن من إعدادات المتصفح.", 4200); session.stop(); return; }
        if (session.stopped) return; /* expected during teardown */
        if (code === "network") { session.netErr = true; return; }
        if (code === "aborted" || code === "audio-capture") {
          /* Safari tore the session down (usually because the previous recording had
             not fully released the mic): retry a fresh recognition instead of failing. */
          session.srActive = false;
          if (liveRec === rec) liveRec = null;
          rec.__aborted = true;
          if (session.startRetries++ < 5) { session.retryPending = true; setTimeout(startSR, 650); return; }
          session.errs.push(code);
          session.stop(); /* retries exhausted: end the attempt with the reason instead of hanging */
          return;
        }
        session.errs.push(code);
      };
      rec.onend = function () {
        dbg("sr: end");
        if (liveRec === rec) liveRec = null;
        session.srActive = false;
        /* iOS ends recognition on short pauses: bank the text and restart until user taps Stop */
        session.finalText = ((session.finalText + " " + (session.segFinal || "") + " " + (session.segInterim || "")).trim());
        session.segFinal = ""; session.segInterim = "";
        var skip = rec.__aborted && session.retryPending;
        rec.__aborted = false;
        if (!session.stopped && !skip && session.restarts++ < 30) { setTimeout(startSR, 250); }
        else if (!session.stopped && !skip) { session.stop(); }
        else if (!session.stopped) { /* an abort-retry is already scheduled; let it run */ }
        else { session.srDone = true; maybeFinish(); }
      };
      try { rec.start(); liveRec = rec; session.retryPending = false; }
      catch (e) {
        session.srActive = false;
        try { rec.abort(); } catch (e2) {}
        if (!session.stopped && session.startRetries++ < 5) { session.retryPending = true; setTimeout(startSR, 650); }
        else { session.errs.push("start-failed"); session.stop(); }
      }
    }

    function startRecorder() {
      if (session.stopped) { session.mrDone = true; return; }
      /* On iOS the extra getUserMedia track gets muted during recognition and its
         playback element breaks the next session: skip the recorder there entirely */
      if (IS_IOS || !navigator.mediaDevices || !window.MediaRecorder) { session.mrDone = true; startSR(); return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        session.stream = stream;
        if (session.stopped) { stream.getTracks().forEach(function (t) { t.stop(); }); session.mrDone = true; return; }
        var mime = "";
        ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].some(function (m) {
          if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; return true; } return false;
        });
        try { session.mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e) { session.mrDone = true; startSR(); return; }
        session.mime = session.mr.mimeType || mime;
        session.mr.ondataavailable = function (e) { if (e.data && e.data.size) session.chunks.push(e.data); };
        session.mr.onstop = function () { session.mrDone = true; maybeFinish(); };
        session.mr.start();
        setTimeout(startSR, 250);
      }).catch(function () { session.mrDone = true; startSR(); });
    }

    session.stop = function () {
      if (session.stopped) return;
      session.stopped = true;
      dbg("practice: stop");
      micBtn.classList.remove("recording");
      micBtn.textContent = "⏳ أحلّل…";
      hint.textContent = "⏳ أحلّل تسجيلك…";
      try { if (session.mr && session.mr.state !== "inactive") session.mr.stop(); else session.mrDone = true; } catch (e) { session.mrDone = true; }
      if (liveRec && liveRec._session === session) liveRec = null;
      try { if (session.rec) session.rec.stop(); else session.srDone = true; } catch (e) { session.srDone = true; }
      if (session.stream) session.stream.getTracks().forEach(function (t) { t.stop(); });
      /* safety: never hang */
      setTimeout(function () { session.srDone = true; session.mrDone = true; maybeFinish(); }, 5000);
    };

    function maybeFinish() {
      if (session.ended || !session.srDone || !session.mrDone) return;
      session.ended = true;
      if (activeRec === session) activeRec = null;
      if (liveRec && liveRec._session === session) liveRec = null;
      hint.hidden = true;
      micBtn.classList.remove("recording");
      micBtn.textContent = "🎤 سجّل نطقك";
      var text = (session.finalText || session.liveText || "").replace(/\s+/g, " ").trim();
      dbg("practice: finish, heardAnySound=" + session.heardAnySound + ", text " + text.length + " chars, errs=" + session.errs.join(","));
      lastEnd = Date.now();
      if (session.chunks.length && !IS_IOS) {
        var blob = new Blob(session.chunks, { type: session.mime || "audio/mp4" });
        var au = document.createElement("audio");
        au.className = "playback"; au.controls = true; au.src = URL.createObjectURL(blob);
        card.querySelector(".controls").after(au);
      }
      if (session.denied) return;
      if (!text) {
        /* iOS 27 WebKit regression (bug 326069): after the first recognition session in a
           tab the recognizer receives silent audio - soundstart never fires. Offer the
           keyboard-dictation fallback instead of a dead-end error toast. */
        if (IS_IOS && !session.heardAnySound && !session.netErr) { showFallback(card); return; }
        var why = session.errs.length ? " (" + session.errs.slice(0, 3).join(",") + ")" : "";
        toast(session.netErr ? "التعرف على الصوت يحتاج إنترنت" : "ما قدرت أفهم الصوت" + why + ". انطق الجملة كاملة بوضوح وحاول مرة أخرى.", 4800);
        return;
      }
      showResult(card, sentence, key, text);
    }

    /* give iOS time to release the mic after the previous recording */
    var wait = Math.max(0, 900 - (Date.now() - lastEnd));
    if (teardownWait > wait) wait = teardownWait;
    setTimeout(startRecorder, wait);
    /* if the mic permission/recorder is slow, start recognition anyway */
    setTimeout(function () { if (!session.rec && !session.stopped) startSR(); }, wait + 1800);
  }

  function showResult(card, sentence, key, heardText) {
    var result = card.querySelector(".result");
    var sc = scoreSentence(sentence.en, heardText);
    state.practiced[key] = true;
    state.days[dateKey(new Date())] = true;
    if (state.best[key] == null || sc.pct > state.best[key]) state.best[key] = sc.pct;
    saveState();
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
  }

  /* ---------- Weekly plan + checklist ---------- */
  var DAILY_TASKS = [
    { id: "sentences", txt: "عشر جمل في التطبيق (٢٠ دقيقة). الهدف ٥ جمل فوق ٩٠٪" },
    { id: "imessage", txt: "رسالة إنجليزي في الآيمسج (٥ دقائق)" },
    { id: "nora", txt: "مكالمة Nora (١٠ دقائق)، ٣ مرات بالأسبوع" }
  ];
  var WEEKLY_TASKS = [
    { id: "nora3", txt: "٣ مكالمات Nora هذا الأسبوع" },
    { id: "review", txt: "مراجعة نهاية الأسبوع: أرسل له أصعب جملة في الآيمسج" },
    { id: "ten", txt: "١٠ جمل جديدة هذا الأسبوع" }
  ];

  function weekKey(d) {
    var t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    t.setDate(t.getDate() - ((t.getDay() + 6) % 7) + 3); /* ISO week Thursday */
    var first = new Date(t.getFullYear(), 0, 4);
    var week = 1 + Math.round((t - first) / 604800000);
    return t.getFullYear() + "-W" + week;
  }

  /* plan checks live in the same localStorage state; daily items reset each day,
     weekly items reset each ISO week */
  function planState() {
    if (!state.plan) state.plan = { dailyDate: "", daily: {}, weekKey: "", weekly: {} };
    var today = dateKey(new Date());
    if (state.plan.dailyDate !== today) { state.plan.dailyDate = today; state.plan.daily = {}; }
    var wk = weekKey(new Date());
    if (state.plan.weekKey !== wk) { state.plan.weekKey = wk; state.plan.weekly = {}; }
    return state.plan;
  }

  function renderCheckList(listEl, tasks, store, counterEl) {
    listEl.innerHTML = "";
    var done = 0;
    tasks.forEach(function (t) {
      var li = document.createElement("li");
      li.className = "check-item" + (store[t.id] ? " done" : "");
      li.dataset.id = t.id;
      var box = document.createElement("span"); box.className = "box";
      var txt = document.createElement("span"); txt.className = "txt"; txt.textContent = t.txt;
      li.appendChild(box); li.appendChild(txt);
      listEl.appendChild(li);
      if (store[t.id]) done++;
    });
    counterEl.textContent = done + "/" + tasks.length;
  }

  function renderPlan() {
    var plan = planState();
    saveState();
    renderCheckList(document.getElementById("daily-list"), DAILY_TASKS, plan.daily, document.getElementById("daily-done"));
    renderCheckList(document.getElementById("weekly-list"), WEEKLY_TASKS, plan.weekly, document.getElementById("weekly-done"));
  }

  function bindCheckList(listEl, tasks, getStore) {
    listEl.addEventListener("click", function (ev) {
      var li = ev.target.closest ? ev.target.closest(".check-item") : null;
      if (!li) return;
      var store = getStore();
      store[li.dataset.id] = !store[li.dataset.id];
      saveState();
      li.classList.toggle("done", !!store[li.dataset.id]);
      var done = 0;
      tasks.forEach(function (t) { if (store[t.id]) done++; });
      listEl.parentElement.querySelector("small").textContent = done + "/" + tasks.length;
    });
  }
  bindCheckList(document.getElementById("daily-list"), DAILY_TASKS, function () { return planState().daily; });
  bindCheckList(document.getElementById("weekly-list"), WEEKLY_TASKS, function () { return planState().weekly; });

  var currentView = "sentences";
  var viewButtons = {
    sentences: document.getElementById("sentences-toggle"),
    stories: document.getElementById("stories-toggle"),
    plan: document.getElementById("plan-toggle")
  };
  function route() {
    var hash = location.hash.slice(1);
    return hash === "stories" || hash === "plan" ? hash : "sentences";
  }
  function showView(view) {
    if (view === currentView) return;
    if (activeRec) activeRec.stop();
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (currentView === "stories" && window.EnglishStories) window.EnglishStories.hide();
    if (currentView === "sentences") {
      cardsEl.querySelectorAll("audio.playback").forEach(function (audio) { audio.pause(); });
    }
    currentView = view;
    var lessons = view === "sentences";
    ["daybar", "day-progress", "cards", "stats-bar"].forEach(function (id) {
      document.getElementById(id).hidden = !lessons;
    });
    document.getElementById("empty-state").hidden = !lessons || DAYS[viewDay] != null;
    document.getElementById("stories").hidden = view !== "stories";
    document.getElementById("plan").hidden = view !== "plan";
    Object.keys(viewButtons).forEach(function (key) {
      if (view === key) viewButtons[key].setAttribute("aria-current", "page");
      else viewButtons[key].removeAttribute("aria-current");
    });
    if (view === "stories" && window.EnglishStories) window.EnglishStories.show();
    if (view === "plan") renderPlan();
    window.scrollTo(0, 0);
  }
  Object.keys(viewButtons).forEach(function (view) {
    viewButtons[view].addEventListener("click", function () {
      if (view === currentView) return;
      var hash = view === "sentences" ? "" : "#" + view;
      history.pushState(null, "", location.pathname + location.search + hash);
      showView(view);
    });
  });
  window.addEventListener("popstate", function () { showView(route()); });
  window.addEventListener("hashchange", function () { showView(route()); });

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
  showView(route());
})();
