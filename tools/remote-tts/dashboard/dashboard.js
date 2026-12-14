/* LidaGid TTS — live dispatcher. Vanilla JS, no build step, no external requests. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const CIRC = 2 * Math.PI * 90;
  const POLL_MS = 1500;
  const STATUSES = new Set(['queued', 'running', 'done', 'failed']);
  const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.3 4.3L19 7"/></svg>';
  const SPIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>';

  let clockOffset = 0;
  let lastData = null;
  let lastOkAt = 0;
  let busy = false;
  let jobsSignature = '';
  const jobRows = new Map();
  let feedSignature = '';

  const pad = (n) => String(Math.floor(Math.abs(Number(n) || 0))).padStart(2, '0');
  const num = (v, fallback = 0) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : fallback;
  };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const fmtInt = (v) => Math.round(num(v)).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
  const fmtOne = (v) => num(v).toFixed(1).replace('.', ',');

  function fmtHMS(sec) {
    sec = Math.max(0, Math.floor(num(sec)));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function fmtMMSS(sec) {
    sec = Math.max(0, Math.round(num(sec)));
    return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  }

  function fmtHuman(sec) {
    if (sec == null || !Number.isFinite(sec)) return '—';
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return `~${sec} с`;
    if (sec < 3600) return `~${Math.max(1, Math.round(sec / 60))} хв`;
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return m > 0 ? `~${h} гадз ${m} хв` : `~${h} гадз`;
  }

  function fmtUptime(sec) {
    sec = Math.max(0, Math.floor(num(sec)));
    if (sec < 60) return `${sec} с`;
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d} д ${h} г ${pad(m)} хв`;
    if (h > 0) return `${h} г ${pad(m)} хв`;
    return `${m} хв ${pad(sec % 60)} с`;
  }

  function fmtGB(bytes) {
    return `${(num(bytes) / 1e9).toFixed(2).replace('.', ',')} ГБ`;
  }

  function ago(epoch, nowSec) {
    if (!epoch) return '';
    const d = Math.max(0, Math.floor(nowSec - num(epoch)));
    if (d < 2) return 'толькі што';
    if (d < 60) return `${d} с таму`;
    if (d < 3600) return `${Math.floor(d / 60)} хв таму`;
    return `${Math.floor(d / 3600)} гадз таму`;
  }

  function wallTime(epoch) {
    const d = new Date(num(epoch) * 1000);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function initWave() {
    const wave = $('wave');
    const count = 58;
    for (let i = 0; i < count; i += 1) {
      const bar = document.createElement('i');
      const envelope = Math.abs(Math.sin((i + 2) * 0.43)) * (0.55 + 0.45 * Math.abs(Math.cos(i * 0.19)));
      const h = Math.round(15 + envelope * 82);
      bar.style.height = `${h}%`;
      bar.style.animationDuration = `${(0.72 + (i % 7) * 0.115).toFixed(2)}s`;
      bar.style.animationDelay = `-${((i * 37) % 100) / 100}s`;
      wave.appendChild(bar);
    }
  }

  function derive(data) {
    const now = Date.now() / 1000 + clockOffset;
    const rawBatch = data && data.batch;
    const batch = rawBatch && rawBatch.state ? rawBatch.state : (rawBatch && Array.isArray(rawBatch.jobs) ? rawBatch : null);
    const telemetry = (data && data.telemetry) || null;
    const jobs = batch && Array.isArray(batch.jobs) ? batch.jobs.filter((j) => j && typeof j === 'object') : [];
    let done = 0, doneRu = 0, doneEn = 0, fresh = 0, errors = 0, audioS = 0;
    let totalChars = 0, weightedChars = 0, chunksDone = 0;
    let running = null, failedJob = null, lastDone = null, nextQueued = null;
    const newDone = [];
    for (const job of jobs) {
      const chars = Math.max(0, num(job.chars));
      const total = Math.max(1, num(job.chunks_total, 1));
      const doneChunks = clamp(num(job.chunks_done), 0, total);
      totalChars += chars;
      chunksDone += doneChunks;
      let status = STATUSES.has(job.status) ? job.status : 'queued';
      if (status === 'done') {
        done += 1;
        if (job.lang === 'en') doneEn += 1; else doneRu += 1;
        if (job.fresh) fresh += 1; else newDone.push(job);
        weightedChars += chars;
        audioS += Math.max(0, num(job.duration_s));
        lastDone = job;
      } else if (status === 'running') {
        running = job;
        weightedChars += chars * (doneChunks / total);
      } else if (status === 'failed') {
        errors += 1;
        failedJob = job;
      } else if (!nextQueued) {
        nextQueued = job;
      }
    }
    const totalJobs = Math.max(0, num(batch && batch.total_jobs, jobs.length));
    const totalCharsAll = totalChars;
    const fraction = totalCharsAll > 0 ? clamp(weightedChars / totalCharsAll) : (totalJobs > 0 ? clamp(done / totalJobs) : 0);
    const status = batch ? String(batch.status || 'running') : 'idle';
    const started = num(batch && batch.started_at);
    const finished = num(batch && batch.finished_at);
    const elapsed = batch ? Math.max(0, (status === 'running' ? now : (finished || now)) - started) : 0;

    let remainingChars = 0;
    for (const job of jobs) {
      const chars = Math.max(0, num(job.chars));
      const total = Math.max(1, num(job.chunks_total, 1));
      const doneChunks = clamp(num(job.chunks_done), 0, total);
      if (job.status === 'queued') remainingChars += chars;
      else if (job.status === 'running') remainingChars += chars * Math.max(0, 1 - doneChunks / total);
    }

    // Speed estimate: prefer completed jobs from this run (includes all real overhead).
    let wallNew = 0, charsNew = 0, audioNew = 0;
    for (const job of newDone) {
      const chars = Math.max(0, num(job.chars));
      const w = Math.max(0, num(job.elapsed_s));
      const a = Math.max(0, num(job.duration_s));
      if (chars > 0 && w > 0) { wallNew += w; charsNew += chars; }
      audioNew += a;
    }
    let avgPerChar = charsNew > 0 ? wallNew / charsNew : null;
    if (avgPerChar == null && telemetry && num(telemetry.total_chars) > 0 && num(telemetry.total_synth_s) > 0) {
      avgPerChar = num(telemetry.total_synth_s) / num(telemetry.total_chars);
    }
    // Prefer the GPU worker's own synthesis timing when available; otherwise use wall time of finished jobs.
    let rtf = telemetry && num(telemetry.avg_rtf) > 0 ? num(telemetry.avg_rtf) : null;
    if (rtf == null && audioNew > 0 && wallNew > 0) rtf = wallNew / audioNew;
    let eta = null;
    if (status === 'completed') eta = 0;
    else if (status === 'running' && avgPerChar != null && remainingChars > 0) eta = avgPerChar * remainingChars;

    const events = batch && Array.isArray(batch.events) ? batch.events.slice(-80) : [];
    let currentPreview = '';
    if (running) currentPreview = running.current_preview || running.preview || '';
    if (telemetry && telemetry.current && telemetry.current.preview && telemetry.current.active) {
      // Worker telemetry is the most immediate source for the active fragment.
      currentPreview = telemetry.current.preview;
    }

    return {
      now, batch, telemetry, jobs, status, done, doneRu, doneEn, fresh, errors, audioS,
      totalChars: totalCharsAll, weightedChars, chunksDone, totalJobs, fraction, elapsed, started, finished,
      running, failedJob, lastDone, nextQueued, remainingJobs: Math.max(0, totalJobs - done),
      audioNew, wallNew, charsNew, avgPerChar, rtf, eta, remainingChars, events, currentPreview,
    };
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function renderConnection(data, stats) {
    const pill = $('connectionPill');
    const online = Boolean(data && data.service && data.service.status === 'ok');
    pill.classList.remove('is-online', 'is-offline');
    pill.classList.add(online ? 'is-online' : 'is-offline');
    setText('connectionText', online ? 'Сэрвіс онлайн' : 'Сэрвіс недаступны');
    const notice = $('notice');
    let message = '';
    if (!online) {
      message = 'Сэрвіс XTTS-v2 зараз не адказвае. Паказаны апошні вядомы стан генерацыі.';
    } else if (stats.batch && stats.status === 'running' && num(stats.batch.updated_at) > 0 && stats.now - num(stats.batch.updated_at) > 240) {
      message = `Апошняе паведамленне ад генератара было ${ago(stats.batch.updated_at, stats.now)}. Магчыма, працэс генерацыі спынены.`;
    } else if (stats.batch && stats.status === 'failed') {
      message = 'Генерацыя спынілася на памылцы. Падрабязнасці — у картцы «Апошнія аперацыі».';
    }
    notice.hidden = !message;
    if (message) notice.textContent = message;
  }

  function renderProgress(stats) {
    const pct = Math.round(stats.fraction * 100);
    setText('overallPercent', stats.batch ? `${pct}%` : '—');
    setText('doneJobs', stats.batch ? stats.done : '0');
    setText('totalJobs', stats.totalJobs || 42);
    $('ringValue').style.strokeDashoffset = String(CIRC * (1 - stats.fraction));
    $('ringValue').style.strokeDasharray = String(CIRC);

    const badge = $('runBadge');
    const stateMap = {
      running: ['Ідзе', 'running'], completed: ['Завершаны', 'completed'], failed: ['Памылка', 'failed'], idle: ['Чаканне', 'idle'],
    };
    const stateInfo = stateMap[stats.status] || [stats.status, 'idle'];
    badge.textContent = stateInfo[0];
    badge.dataset.state = stateInfo[1];

    let caption = 'Чакаем звесткі ад генератара…';
    if (stats.batch) {
      if (stats.status === 'running') {
        caption = stats.running
          ? `Зараз у працы: ${stats.running.title || stats.running.id}`
          : (stats.nextQueued ? `Наступны: ${stats.nextQueued.title || stats.nextQueued.id}` : 'Генератар рыхтуе наступны аб’ект…');
      } else if (stats.status === 'completed') {
        caption = `Усе ${stats.totalJobs} файлаў згенераваныя і гатовыя да публікацыі`;
      } else if (stats.status === 'failed') {
        caption = stats.failedJob ? `Памылка на аб’екце «${stats.failedJob.title || stats.failedJob.id}»` : 'Генерацыя спыненая з-за памылкі';
      } else {
        caption = 'Апошні запуск неактыўны';
      }
    }
    setText('progressCaption', caption);
    setText('runElapsed', fmtHMS(stats.elapsed));
    setText('remainingJobsValue', stats.batch ? `${stats.remainingJobs}` : '—');
    setText('langSplit', stats.batch ? `${stats.doneRu} / ${stats.doneEn}` : '— / —');

    const charPct = stats.totalChars > 0 ? clamp(stats.weightedChars / stats.totalChars) * 100 : 0;
    $('charProgressBar').style.width = `${charPct.toFixed(2)}%`;
    setText('charProgressText', stats.totalChars > 0
      ? `${fmtInt(stats.weightedChars)} з ${fmtInt(stats.totalChars)} знакаў`
      : '0 з 0 знакаў');
  }

  function renderNow(stats) {
    const card = $('nowCard');
    card.classList.remove('is-running', 'is-complete', 'is-failed');
    let mode = 'idle';
    let job = null;
    let eyebrow = 'Зараз у працы';
    let live = 'IDLE';
    if (stats.batch) {
      if (stats.status === 'running' && stats.running) {
        mode = 'running'; job = stats.running; live = 'LIVE';
      } else if (stats.status === 'running') {
        mode = 'running'; job = stats.nextQueued || null; eyebrow = 'Наступны ў чарзе'; live = 'LIVE';
      } else if (stats.status === 'failed') {
        mode = 'failed'; job = stats.failedJob || stats.lastDone; eyebrow = 'Спынена на памылцы'; live = 'ERROR';
      } else if (stats.status === 'completed') {
        mode = 'complete'; job = stats.lastDone; eyebrow = 'Апошні завершаны аб’ект'; live = 'DONE';
      } else {
        job = stats.lastDone; eyebrow = 'Апошні аб’ект'; live = 'IDLE';
      }
    }
    if (mode !== 'idle') card.classList.add(`is-${mode}`);
    $('nowLive').innerHTML = `<span></span>${live}`;
    setText('nowEyebrowText', eyebrow);

    const langBadge = $('nowLang');
    langBadge.className = 'lang-badge lang-badge--empty';
    if (job) {
      const lang = job.lang === 'en' ? 'en' : 'ru';
      langBadge.className = `lang-badge lang-badge--${lang}`;
      langBadge.textContent = lang.toUpperCase();
      setText('nowTitle', job.title || job.id || 'Без назвы');
      const input = job.text_rel || `tools/tts-texts/${lang}/${job.id}.txt`;
      const output = job.output || `assets/audio/${lang}/${job.id}.${lang}.mp3`;
      setText('nowPath', `${input}  →  ${output}`);
      const total = Math.max(1, num(job.chunks_total, 1));
      const doneChunks = clamp(num(job.chunks_done), 0, total);
      const currentChunk = clamp(num(job.current_chunk, doneChunks || 1), 1, total);
      setText('chunkCounter', mode === 'complete' ? `${total} / ${total}` : `${mode === 'running' ? currentChunk : doneChunks} / ${total}`);
      $('chunkProgressBar').style.width = `${mode === 'complete' ? 100 : (doneChunks / total) * 100}%`;
      let preview = (mode === 'running' ? (job.current_preview || stats.currentPreview || job.preview) : job.preview) || '';
      if (mode === 'failed' && job.error) preview = `Памылка: ${job.error}`;
      if (!preview && mode === 'complete') preview = 'Аўдыяфайл запісаны і гатовы да праверкі.';
      if (!preview) preview = mode === 'running' ? 'Сэрвіс рыхтуе першы фрагмент тэксту…' : 'Чакаем наступнага задання.';
      setText('nowPreview', preview);
      let elapsed = 0;
      if (mode === 'running' && job.started_at) elapsed = stats.now - num(job.started_at);
      else if (job.elapsed_s != null) elapsed = num(job.elapsed_s);
      else if (job.started_at && job.finished_at) elapsed = num(job.finished_at) - num(job.started_at);
      setText('nowJobElapsed', fmtHMS(elapsed));
      setText('nowChars', fmtInt(job.chars));
      let rtf = stats.telemetry && stats.telemetry.last ? stats.telemetry.last.rtf : null;
      if (rtf == null) rtf = job.last_chunk_rtf;
      if (rtf == null && stats.batch && stats.status === 'completed') rtf = stats.rtf;
      setText('nowRtf', rtf != null && Number.isFinite(Number(rtf)) ? `${num(rtf).toFixed(1)}×` : '—');
    } else {
      langBadge.textContent = '—';
      setText('nowTitle', mode === 'complete' ? 'Усе файлы гатовыя' : 'Няма актыўнага задання');
      setText('nowPath', stats.batch ? `Запуск ${stats.batch.run_id || ''}`.trim() : '—');
      setText('nowPreview', stats.batch && stats.status === 'completed'
        ? 'Генератар завяршыў апошні аб’ект. Новы запуск з’явіцца тут аўтаматычна.'
        : 'Дашборд паказвае бягучы фрагмент, як толькі генератар пачне працу.');
      setText('chunkCounter', '— / —');
      $('chunkProgressBar').style.width = '0%';
      setText('nowJobElapsed', '00:00');
      setText('nowChars', '—');
      setText('nowRtf', '—');
    }
  }

  function renderKpis(stats) {
    setText('kpiAudio', fmtHMS(stats.audioS));
    setText('kpiAudioHint', stats.batch ? `${stats.done} гатовых файлаў · XTTS-v2` : 'у гэтым запуску');
    if (stats.status === 'completed') {
      setText('kpiEta', '00:00');
      setText('kpiEtaHint', 'усе файлы гатовыя');
    } else if (stats.eta != null) {
      setText('kpiEta', fmtHuman(stats.eta));
      setText('kpiEtaHint', `засталося ${fmtInt(stats.remainingChars)} знакаў`);
    } else {
      setText('kpiEta', '—');
      setText('kpiEtaHint', stats.status === 'running' ? 'разлічваем па хуткасці' : 'чакаем запуск');
    }
    if (stats.rtf != null) {
      setText('kpiRtf', `${stats.rtf.toFixed(1)}×`);
      setText('kpiRtfHint', 'с синтэзу на 1 с аўдыя · менш — хутчэй');
    } else {
      setText('kpiRtf', '—');
      setText('kpiRtfHint', 'RTF · ніжэй — хутчэй');
    }
    const errCount = Math.max(stats.errors, stats.telemetry ? num(stats.telemetry.failed_requests) : 0);
    setText('kpiErrors', String(errCount));
    setText('kpiErrorsHint', errCount === 0 ? 'усё ідзе па плане' : 'ёсць збоі — глядзі стужку');
  }

  function renderService(data, stats) {
    const service = (data && data.service) || {};
    const online = service.status === 'ok';
    const badge = $('serviceBadge');
    badge.className = `status-badge ${online ? 'is-online' : 'is-offline'}`;
    badge.innerHTML = `<i></i>${online ? 'анлайн' : 'недаступны'}`;
    const model = service.model || 'XTTS-v2';
    setText('serviceTitle', /xtts/i.test(model) ? 'XTTS-v2' : (service.engine || 'TTS'));
    setText('serviceModel', model);
    const gpu = data && data.gpu;
    const device = String(service.device || '').toLowerCase();
    let deviceText = '—';
    if (online) {
      if (device.startsWith('cuda')) deviceText = gpu && gpu.name ? `CUDA · ${gpu.name}` : 'CUDA GPU';
      else if (device.includes('cpu')) deviceText = 'CPU';
      else deviceText = device.toUpperCase();
    }
    setText('specDevice', deviceText);
    setText('specRate', service.sample_rate ? `${fmtInt(service.sample_rate)} Гц` : '—');
    const langs = Array.isArray(service.languages) ? service.languages.map((x) => String(x).toUpperCase()).join(' · ') : '—';
    setText('specLangs', langs || '—');
    let uptime = '—';
    if (service.uptime_s != null) uptime = fmtUptime(service.uptime_s);
    else if (service.started_at) uptime = fmtUptime(stats.now - num(service.started_at));
    setText('specUptime', uptime);
    setText('specVersion', service.version ? `v${String(service.version).replace(/^v/i, '')}` : '—');

    const upd = (data && data.update) || { enabled: false, state: 'unavailable' };
    const dot = $('updateDot');
    dot.className = 'pulse-dot';
    let spec = '—';
    let note = 'Стан аўтаабнаўлення невядомы.';
    const checked = upd.last_success_at ? ago(upd.last_success_at, stats.now) : '';
    switch (upd.state) {
      case 'up_to_date':
        spec = 'актыўнае'; dot.classList.add('is-ok');
        note = `GitHub: версія ${upd.remote_version || upd.local_version || '—'} · праверка ${checked || 'выканана'}`;
        break;
      case 'updated':
        spec = 'актуалізавана'; dot.classList.add('is-ok');
        note = `Атрымана версія ${upd.remote_version || '—'} · ${checked || 'толькі што'}`;
        break;
      case 'checking':
        spec = 'праверка…'; dot.classList.add('is-busy');
        note = 'Правяраем GitHub на наяўнасць абнаўленняў…';
        break;
      case 'applying':
      case 'restarting':
        spec = upd.state === 'restarting' ? 'перазапуск…' : 'усталёўка…'; dot.classList.add('is-busy');
        note = `Атрымана версія ${upd.remote_version || '—'}, сэрвіс абнаўляецца…`;
        break;
      case 'error':
        spec = 'памылка'; dot.classList.add('is-error');
        note = `Не ўдалося праверыць абнаўленне: ${upd.error || 'памылка сеткі'}`;
        break;
      case 'starting':
        spec = 'актыўнае'; dot.classList.add('is-busy');
        note = 'Першая праверка GitHub праз некалькі секунд пасля старту.';
        break;
      case 'disabled':
        spec = 'выключана';
        note = 'Сэрвіс запушчаны без аўтаабнаўлення.';
        break;
      default:
        spec = '—';
        note = online ? 'Тэлеметрыя абнаўленняў з\'явіцца пасля абноўкі сэрвіса.' : 'Сэрвіс недаступны.';
    }
    setText('specUpdate', spec);
    setText('updateText', note);
  }

  function renderGpu(data, stats) {
    const gpu = data && data.gpu;
    const service = (data && data.service) || {};
    const online = service.status === 'ok';
    const bar = $('gpuBar');
    if (gpu && num(gpu.total_bytes) > 0) {
      const pct = clamp(num(gpu.used_bytes) / num(gpu.total_bytes)) * 100;
      setText('gpuName', gpu.name || 'NVIDIA GPU');
      setText('gpuPercent', `${Math.round(pct)}%`);
      bar.style.width = `${pct.toFixed(1)}%`;
      setText('gpuUsed', `занята ${fmtGB(gpu.used_bytes)}`);
      setText('gpuTotal', `з ${fmtGB(gpu.total_bytes)}`);
      const alloc = gpu.allocated_bytes != null ? fmtGB(gpu.allocated_bytes) : '—';
      const reserved = gpu.reserved_bytes != null ? fmtGB(gpu.reserved_bytes) : '—';
      setText('gpuNote', `CUDA ${gpu.compute_capability ? gpu.compute_capability : ''} · PyTorch выдзяляе ${alloc} ГБ, рэзерв — ${reserved} ГБ.`.replace('  ', ' '));
    } else if (gpu && gpu.error) {
      setText('gpuName', 'GPU недаступны');
      setText('gpuPercent', '—'); bar.style.width = '0%';
      setText('gpuUsed', 'няма даных'); setText('gpuTotal', '');
      setText('gpuNote', `Не ўдалося атрымаць памяць GPU: ${gpu.error}`);
    } else if (!online) {
      setText('gpuName', 'Няма сувязі з серверам');
      setText('gpuPercent', '—'); bar.style.width = '0%';
      setText('gpuUsed', '—'); setText('gpuTotal', '');
      setText('gpuNote', 'Паказ тэлеметрыі аднавіцца пасля адказу сэрвіса.');
    } else if (String(service.device || '').toLowerCase().includes('cpu')) {
      setText('gpuName', 'CPU inference'); setText('gpuPercent', '—'); bar.style.width = '0%';
      setText('gpuUsed', 'без GPU'); setText('gpuTotal', '');
      setText('gpuNote', 'Сэрвіс працуе на працэсары. Гэта значна павольней, чым на відэакарце.');
    } else {
      setText('gpuName', 'CUDA GPU'); setText('gpuPercent', '—'); bar.style.width = '0%';
      setText('gpuUsed', 'чакаем тэлеметрыю'); setText('gpuTotal', '');
      setText('gpuNote', 'Дэталёвая статыстыка памяці GPU з\'явіцца пасля абнаўлення сэрвіса да версіі з дашбордам.');
    }
    const t = stats.telemetry;
    setText('metricRequests', t ? fmtInt(t.total_requests) : (stats.batch ? fmtInt(stats.chunksDone) : '0'));
    setText('metricChars', t ? fmtInt(t.total_chars) : (stats.batch ? fmtInt(stats.weightedChars) : '0'));
    const avg = t && t.avg_rtf != null ? num(t.avg_rtf) : stats.rtf;
    setText('metricAvgRtf', avg != null ? `${avg.toFixed(1)}×` : '—');
  }

  function jobKey(job) { return `${job.lang || 'ru'}:${job.id || ''}`; }

  function ensureJobRows(stats) {
    const sig = `${stats.batch ? stats.batch.run_id || '' : ''}|${stats.jobs.map((j) => `${j.lang}:${j.id}`).join(',')}`;
    if (sig === jobsSignature) return;
    jobsSignature = sig;
    jobRows.clear();
    for (const lang of ['ru', 'en']) {
      const list = $('jobs' + (lang === 'ru' ? 'Ru' : 'En'));
      list.innerHTML = '';
      const lane = list.closest('.lane');
      lane.classList.add('lane--' + lang);
      let n = 0;
      for (const job of stats.jobs) {
        if ((job.lang === 'en' ? 'en' : 'ru') !== lang) continue;
        n += 1;
        const li = document.createElement('li');
        const numEl = document.createElement('span'); numEl.className = 'job__num'; numEl.textContent = pad(n);
        const body = document.createElement('div'); body.className = 'job__body';
        const title = document.createElement('span'); title.className = 'job__title'; title.textContent = job.title || job.id || 'Без назвы';
        const sub = document.createElement('span'); sub.className = 'job__sub';
        body.append(title, sub);
        const right = document.createElement('div'); right.className = 'job__right';
        const meta = document.createElement('span'); meta.className = 'job__meta';
        const status = document.createElement('span'); status.className = 'job__status';
        right.append(meta, status);
        li.append(numEl, body, right);
        list.appendChild(li);
        jobRows.set(jobKey(job), { row: li, meta, status, title, sub, numEl });
      }
      if (!n) {
        const empty = document.createElement('li');
        empty.className = 'feed__empty';
        empty.textContent = 'Спіс аб’ектаў з\'явіцца пасля старту генератара.';
        list.appendChild(empty);
      }
    }
  }

  function renderQueue(stats) {
    ensureJobRows(stats);
    let doneRu = 0, doneEn = 0, totalRu = 0, totalEn = 0;
    for (const job of stats.jobs) {
      const key = jobKey(job);
      const refs = jobRows.get(key);
      if (!refs) continue;
      const lang = job.lang === 'en' ? 'en' : 'ru';
      if (lang === 'en') { totalEn += 1; if (job.status === 'done') doneEn += 1; } else { totalRu += 1; if (job.status === 'done') doneRu += 1; }
      const status = STATUSES.has(job.status) ? job.status : 'queued';
      refs.row.className = `job is-${status}${job.fresh && status === 'done' ? ' is-fresh' : ''}`;
      const chars = Math.max(0, num(job.chars));
      const total = Math.max(1, num(job.chunks_total, 1));
      const doneChunks = clamp(num(job.chunks_done), 0, total);
      let metaText = '';
      let subText = '';
      let statusHTML = '';
      if (status === 'done') {
        metaText = job.duration_s != null ? `${fmtMMSS(job.duration_s)}${job.fresh ? ' · раней' : ''}` : (job.fresh ? 'раней' : 'гатовы');
        subText = `${job.id} · ${fmtInt(chars)} сімв. · ${total} фрагм.`;
        statusHTML = CHECK_SVG;
      } else if (status === 'running') {
        const cur = clamp(num(job.current_chunk, doneChunks || 1), 1, total);
        metaText = `${cur} / ${total}`;
        subText = `Фрагмент ${cur} з ${total} · ${fmtInt(chars)} сімв.`;
        statusHTML = SPIN_SVG;
      } else if (status === 'failed') {
        metaText = 'памылка';
        subText = job.error ? String(job.error).slice(0, 150) : `${job.id} · не ўдалося агучыць`;
        statusHTML = '!';
      } else {
        metaText = `${fmtInt(chars)} сімв.`;
        subText = `${job.id} · ${total} фрагм.`;
      }
      refs.meta.textContent = metaText;
      refs.sub.textContent = subText;
      refs.status.innerHTML = statusHTML;
      refs.status.setAttribute('aria-label', status);
    }
    const ruTotal = totalRu || 21;
    const enTotal = totalEn || 21;
    setText('laneRuCount', `${doneRu} / ${ruTotal}`);
    setText('laneEnCount', `${doneEn} / ${enTotal}`);
    $('laneRuBar').style.width = `${totalRu ? (doneRu / totalRu) * 100 : 0}%`;
    $('laneEnBar').style.width = `${totalEn ? (doneEn / totalEn) * 100 : 0}%`;
  }

  function renderFeed(stats) {
    const items = [];
    if (stats.events.length) {
      for (let i = stats.events.length - 1; i >= 0 && items.length < 24; i -= 1) {
        const ev = stats.events[i] || {};
        items.push({
          t: num(ev.t), type: ev.type || 'event', message: ev.message || '',
          lang: ev.lang || '', detail: ev.detail || '',
        });
      }
    } else if (stats.telemetry && Array.isArray(stats.telemetry.history) && stats.telemetry.history.length) {
      for (const h of stats.telemetry.history.slice(0, 24)) {
        const lang = String(h.lang || '').toUpperCase();
        const message = h.ok === false
          ? `Памылка сінтэзу ${lang}: ${h.error || 'невядомая памылка'}`
          : `${lang} · ${fmtInt(h.chars)} сімв. → ${fmtOne(h.audio_s)} с аўдыя за ${fmtOne(h.synth_s)} с`;
        const detail = h.ok === false ? '' : `RTF ${h.rtf != null ? fmtOne(h.rtf) + '×' : '—'}${h.job && h.job.title ? ' · ' + h.job.title : ''}`;
        items.push({ t: num(h.at), type: h.ok === false ? 'error' : 'chunk', message, lang: '', detail });
      }
    }
    const sig = items.length ? `${items.length}|${items[0].t}|${items[0].type}|${items[0].message}|${items[items.length - 1].t}` : 'empty';
    if (sig === feedSignature) return;
    feedSignature = sig;
    const feed = $('feed');
    if (!items.length) {
      feed.innerHTML = '<li class="feed__empty">Тут з\'явяцца падзеі: пачатак фрагмента, гатовыя файлы і памылкі, калі яны ўзнікнуць.</li>';
      setText('feedCount', stats.batch ? String(stats.events.length || 0) : '0');
      return;
    }
    const icons = { chunk: ['♪', 'is-job'], job_done: ['✓', 'is-job'], job_start: ['▶', 'is-event'], run_start: ['◆', 'is-event'], run_resume: ['◆', 'is-event'], run_done: ['★', 'is-event'], error: ['!', 'is-error'], job_failed: ['!', 'is-error'] };
    feed.innerHTML = items.map((it) => {
      const [icon, cls] = icons[it.type] || ['•', 'is-event'];
      const lang = it.lang ? `<span>${escapeHTML(String(it.lang).toUpperCase())}</span>` : '';
      const detail = it.detail ? `<span>${escapeHTML(it.detail)}</span>` : '';
      return `<li class="feed__item"><span class="feed__icon ${cls}" aria-hidden="true">${icon}</span><div><div class="feed__text">${escapeHTML(it.message)}</div><div class="feed__meta"><span class="mono">${wallTime(it.t)}</span>${lang}${detail}</div></div></li>`;
    }).join('');
    setText('feedCount', stats.events.length ? String(stats.events.length) : String(items.length));
  }

  function render(data) {
    lastData = data;
    const stats = derive(data);
    renderConnection(data, stats);
    renderProgress(stats);
    renderNow(stats);
    renderKpis(stats);
    renderService(data, stats);
    renderGpu(data, stats);
    renderQueue(stats);
    renderFeed(stats);
    setText('footerMeta', `Апошняе абнаўленне: ${wallTime(stats.now)} · аўтаабнаўленне кожныя 1,5 с`);
  }

  function renderPollFailure() {
    const pill = $('connectionPill');
    pill.classList.remove('is-online');
    pill.classList.add('is-offline');
    setText('connectionText', 'Няма сувязі з дашбордам');
    const notice = $('notice');
    notice.hidden = false;
    notice.textContent = 'Дашборд часова не атрымлівае адказу. Спрабуем перападключыцца…';
    setText('footerMeta', 'Апошняе паспяховае абнаўленне: ' + (lastOkAt ? wallTime(lastOkAt) : '—'));
  }

  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const res = await fetch('./api/dashboard', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.server_time) clockOffset = num(data.server_time) - Date.now() / 1000;
      lastOkAt = Date.now() / 1000;
      render(data);
    } catch (err) {
      renderPollFailure();
    } finally {
      busy = false;
    }
  }

  function tickClock() {
    const d = new Date((Date.now() / 1000 + clockOffset) * 1000);
    setText('clock', `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
  }

  initWave();
  tickClock();
  setInterval(tickClock, 250);
  poll();
  setInterval(poll, POLL_MS);
})();
