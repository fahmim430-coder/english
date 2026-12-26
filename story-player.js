(function () {
  'use strict';
  var D = 86400000;
  var list = document.getElementById('story-list');
  var section = document.getElementById('stories');
  var dateLabel = document.getElementById('story-date');
  var previous = document.getElementById('story-prev');
  var next = document.getElementById('story-next');
  var todayButton = document.getElementById('story-today');
  var status = document.getElementById('story-status');
  var retry = document.getElementById('story-retry');
  var tpl = document.getElementById('story-tpl');
  var displayDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  });
  var date = null, selected = null, lastRiyadhDay = null, catalog = null;
  var requests = new Map(), urls = [], generation = 0, activeAudio = null;
  var interval = null;

  // Riyadh remains at UTC+03:00 year-round. Use a numeric UTC-day index to do calendar math.
  function riyadhDay() { return Math.floor((Date.now() + 3 * 3600000) / D); }
  function key(day) { return new Date(day * D).toISOString().slice(0, 10); }
  function index(s) { return Date.parse(s + 'T00:00:00Z') / D; }
  function readJSON(path) {
    return fetch(path).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }
  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    return readJSON('story-index.json').then(function (data) {
      var range = { start: index(data.first), end: index(data.last) };
      if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.end < range.start) {
        throw new Error('Invalid story release dates');
      }
      catalog = range;
      return catalog;
    });
  }
  function packFor(day) {
    var start = catalog.start + Math.floor((day - catalog.start) / 7) * 7;
    if (!requests.has(start)) {
      requests.set(start, readJSON('story-pack-' + key(start) + '.json').catch(function (error) {
        requests.delete(start);
        throw error;
      }));
      if (requests.size > 2) requests.delete(requests.keys().next().value);
    }
    return requests.get(start);
  }
  function clearAudio() {
    if (activeAudio) { activeAudio.pause(); activeAudio = null; }
    list.querySelectorAll('audio').forEach(function (audio) { audio.pause(); });
    list.replaceChildren();
    urls.forEach(function (url) { URL.revokeObjectURL(url); });
    urls.length = 0;
  }
  function mp3URL(encoded) {
    var binary = atob(encoded), bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytes], {type: 'audio/mpeg'}));
    urls.push(url);
    return url;
  }
  function renderCards(items) {
    items.forEach(function (story, i) {
      var card = tpl.content.cloneNode(true);
      card.querySelector('.num').textContent = i + 1;
      card.querySelector('.story-title').textContent = story.title;
      card.querySelector('.story-text').textContent = story.text;
      var audio = card.querySelector('audio');
      var issue = card.querySelector('.story-audio-error');
      audio.setAttribute('aria-label', 'استمع: ' + story.title);
      audio.addEventListener('play', function () {
        if (activeAudio && activeAudio !== audio) activeAudio.pause();
        activeAudio = audio;
      });
      audio.addEventListener('error', function () { issue.hidden = false; });
      try { audio.src = mp3URL(story.audio); }
      catch (error) { audio.hidden = true; issue.hidden = false; }
      list.appendChild(card);
    });
  }
  function newest(day) { return Math.min(day, catalog.end); }
  function refresh(goToToday) {
    if (section.hidden) return;
    var token = ++generation;
    var day = riyadhDay();
    lastRiyadhDay = day;
    clearAudio();
    status.textContent = 'لحظة، نحمّل القصص…';
    retry.hidden = true;
    previous.disabled = next.disabled = todayButton.disabled = true;
    loadCatalog().then(function () {
      if (token !== generation) return;
      var latest = newest(day);
      if (latest < catalog.start) {
        dateLabel.textContent = displayDate.format(catalog.start * D);
        status.textContent = 'القصص تبدأ في التاريخ الموضح أعلاه.';
        return;
      }
      if (goToToday || selected === null) selected = latest;
      date = Math.max(catalog.start, Math.min(latest, selected));
      dateLabel.textContent = (date === day ? 'اليوم · ' : '') + displayDate.format(date * D);
      previous.disabled = date <= catalog.start;
      next.disabled = date >= latest;
      todayButton.disabled = date >= latest;
      return packFor(date).then(function (pack) {
        if (token !== generation) return;
        var items = pack[key(date)];
        if (!Array.isArray(items) || items.length !== 3) throw new Error('Missing stories');
        status.textContent = day > catalog.end ? 'ما فيه قصص جديدة لليوم. تقدر ترجع للقصص السابقة.' : '';
        renderCards(items);
      });
    }).catch(function () {
      if (token !== generation) return;
      status.textContent = 'ما قدرنا نحمّل القصص. تأكد من الاتصال وحاول مرة ثانية.';
      retry.hidden = false;
    });
  }
  function checkDay() {
    if (section.hidden || lastRiyadhDay === riyadhDay()) return;
    refresh(!catalog || date === newest(lastRiyadhDay));
  }
  previous.addEventListener('click', function () { selected = date - 1; refresh(false); });
  next.addEventListener('click', function () { selected = date + 1; refresh(false); });
  todayButton.addEventListener('click', function () { refresh(true); });
  retry.addEventListener('click', function () { catalog = null; refresh(false); });
  document.addEventListener('visibilitychange', checkDay);
  window.addEventListener('focus', checkDay);
  window.EnglishStories = {
    show: function () { refresh(true); if (!interval) interval = setInterval(checkDay, 30000); },
    hide: function () { ++generation; clearAudio(); clearInterval(interval); interval = null; }
  };
})();
