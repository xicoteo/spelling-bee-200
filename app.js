// ============================================================================
// BUZZYBEE ACADEMY - SPELLING BEE 200
// MOTOR PRINCIPAL + PRONUNCIACIÓN NATIVA + EVALUADOR DE VOZ (MICRÓFONO) + REPETICIÓN DE ERRORES
// ============================================================================

(function () {
  const STORAGE_KEY = "buzzybee_spelling_200_v3";

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Rangos de jugador según gotas de miel (XP)
  const RANKS = [
    { min: 0, title: "Abeja Exploradora", icon: "🐣", next: 100 },
    { min: 100, title: "Abeja Obrera", icon: "🐝", next: 300 },
    { min: 300, title: "Guardián del Panal", icon: "🛡️", next: 600 },
    { min: 600, title: "Piloto Supersónico", icon: "⚡", next: 1000 },
    { min: 1000, title: "Maestro de las Letras", icon: "🧙‍♂️", next: 1600 },
    { min: 1600, title: "Campeón Spelling Bee", icon: "👑", next: 99999 }
  ];

  // Medallas desbloqueables
  const MEDALS = [
    { id: "first_word", icon: "🍯", title: "Primera Gota", desc: "Completa tu primera palabra" },
    { id: "streak_5", icon: "🔥", title: "Racha de Fuego", desc: "Logra 5 aciertos seguidos" },
    { id: "streak_10", icon: "☄️", title: "Imparable x10", desc: "Logra 10 aciertos seguidos" },
    { id: "master_25", icon: "🥉", title: "Bronce (25)", desc: "Domina 25 palabras de la lista" },
    { id: "master_50", icon: "🥈", title: "Plata (50)", desc: "Domina 50 palabras de la lista" },
    { id: "master_100", icon: "🥇", title: "Oro (100)", desc: "Domina 100 palabras de la lista" },
    { id: "master_200", icon: "🏆", title: "Trofeo Real 200", desc: "¡Domina las 200 palabras!" },
    { id: "blitz_hero", icon: "⚡", title: "Rayo Veloz", desc: "Consigue 10+ puntos en Reto 60s" },
    { id: "oral_star", icon: "🎤", title: "Voz de Campeón", desc: "Pronuncia 5 palabras con éxito en el micrófono" }
  ];

  // Mapa de homófonos de letras en inglés que el reconocedor de voz suele devolver al deletrear
  const SPOKEN_LETTER_ALIASES = {
    a: ["a", "ay", "eh", "hey"],
    b: ["b", "bee", "be"],
    c: ["c", "see", "sea", "si"],
    d: ["d", "dee", "di"],
    e: ["e", "ee", "he"],
    f: ["f", "ef", "eff"],
    g: ["g", "gee", "jee", "ji"],
    h: ["h", "aitch", "ach", "age", "eight"],
    i: ["i", "eye", "aye", "ai"],
    j: ["j", "jay", "jei"],
    k: ["k", "kay", "kei", "ok"],
    l: ["l", "el", "ell"],
    m: ["m", "em", "am"],
    n: ["n", "en", "an", "in"],
    o: ["o", "oh", "owe"],
    p: ["p", "pee", "pea", "pi"],
    q: ["q", "cue", "queue", "kew", "cute"],
    r: ["r", "ar", "are", "our"],
    s: ["s", "ess", "es", "is"],
    t: ["t", "tee", "tea", "ti"],
    u: ["u", "you", "yu", "ew"],
    v: ["v", "vee", "vi"],
    w: ["w", "doubleu", "doubleyou", "double"],
    x: ["x", "ex", "eggs"],
    y: ["y", "why", "wai"],
    z: ["z", "zee", "zed", "zi"],
    " ": ["space", "espacio", "blank"]
  };

  // Estado persistente del alumno activo
  let state = {
    activeClientId: 1,
    playerName: "Campeón Principal",
    playerAvatar: "🐝",
    playerAge: 9,
    playerGrade: "4° Primaria",
    parentName: "",
    honey: 0,
    streak: 0,
    bestStreak: 0,
    soundEnabled: true,
    autoSpeak: true,
    voiceEngine: "auto",       // 'auto' | 'cloud' | 'local'
    preferredVoiceURI: "",
    masteredIds: [],
    trickyIds: [],             // Palabras con errores pendientes o guardadas en repaso
    mistakesByWord: {},        // { [wordId]: totalMistakesCount }
    recoveryStreak: {},        // { [wordId]: consecutiveCorrectAfterMistake } (2 aciertos limpian el error)
    medals: [],
    oralCount: 0,
    bestBlitzScore: 0
  };

  let clientsCache = [];       // Lista de todos los clientes en la BD SQLite (o fallback local)
  let dbOnline = false;        // true cuando el servidor SQLite responde en /api/clients

  // Estado de sesión UI
  let ui = {
    mode: "bee",             // 'bee' | 'scramble' | 'oral' | 'blitz' | 'explorer'
    filterType: "all",       // 'all' | 'mistakes' | 'm1'..'m8' | 'b1'..'b8' | 'caps' | 'spaces' | 'doubles' | 'typos'
    shuffledOrder: false,
    currentWordList: [],
    currentIndex: 0,
    // Modo 1 (Torneo Escribir)
    typedValue: "",
    showSentence: false,
    showTrick: false,
    roundStatus: "playing",  // 'playing' | 'correct' | 'wrong'
    feedbackMsg: "",
    // Estado del Micrófono (Evaluador de Pronunciación y Deletreo)
    micListening: false,
    micMode: "word",         // 'word' (pronunciar palabra completa) | 'spell' (deletrear letra por letra)
    micTranscript: "",
    micScore: null,          // 0..100
    micStatusMsg: "",
    // Modo 2 (Panal Revuelto)
    scrambleTiles: [],
    placedTiles: [],
    // Modo 3 (Escenario Oral)
    oralHideLetters: false,
    oralActiveCharIdx: -1,
    oralSpokenIndices: [],
    // Modo 4 (Blitz 60s)
    blitzRunning: false,
    blitzTimeLeft: 60,
    blitzScore: 0,
    blitzQuestion: null,
    blitzTimerId: null,
    // Modo 5 (Explorador)
    searchQuery: "",
    showAlphabetGuide: true
  };

  // ============================================================================
  // CARGA Y GUARDADO DE PROGRESO (BASE DE DATOS SQLITE + LOCALSTORAGE)
  // ============================================================================
  const LOCAL_CLIENTS_KEY = "buzzybee_clients_list_v1";

  function applyClientObjectToState(clientObj) {
    if (!clientObj) return;
    state.activeClientId = clientObj.id;
    state.playerName = clientObj.name || "Campeón";
    state.playerAvatar = clientObj.avatar || "🐝";
    state.playerAge = clientObj.age || 9;
    state.playerGrade = clientObj.grade || "4° Primaria";
    state.parentName = clientObj.parentName || "";
    state.honey = clientObj.honey || 0;
    state.streak = clientObj.streak || 0;
    state.bestStreak = clientObj.bestStreak || 0;
    state.bestBlitzScore = clientObj.bestBlitzScore || 0;
    state.oralCount = clientObj.oralCount || 0;
    state.masteredIds = Array.isArray(clientObj.masteredIds) ? clientObj.masteredIds : [];
    state.trickyIds = Array.isArray(clientObj.trickyIds) ? clientObj.trickyIds : [];
    state.mistakesByWord = clientObj.mistakesByWord || {};
    state.recoveryStreak = clientObj.recoveryStreak || {};
    state.medals = Array.isArray(clientObj.medals) ? clientObj.medals : [];
  }

  function loadState() {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem("buzzybee_spelling_200_v2") ||
        localStorage.getItem("buzzybee_spelling_200_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        state = Object.assign({}, state, parsed);
        if (!state.mistakesByWord) state.mistakesByWord = {};
        if (!state.recoveryStreak) state.recoveryStreak = {};
      }
    } catch (e) {
      console.warn("No se pudo leer localStorage:", e);
    }
  }

  async function initDatabaseClients() {
    try {
      const resp = await fetch("/api/clients");
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && Array.isArray(data.clients) && data.clients.length > 0) {
          dbOnline = true;
          clientsCache = data.clients;
          const active =
            clientsCache.find(c => c.id === state.activeClientId) || clientsCache[0];
          applyClientObjectToState(active);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          renderAll();
          return;
        }
      }
    } catch (e) {
      dbOnline = false;
    }

    // Fallback para modo offline / GitHub Pages
    try {
      const rawList = localStorage.getItem(LOCAL_CLIENTS_KEY);
      if (rawList) {
        clientsCache = JSON.parse(rawList);
      }
    } catch (e) {}
    if (!clientsCache || !clientsCache.length) {
      clientsCache = [
        {
          id: state.activeClientId || 1,
          name: state.playerName || "Campeón Principal",
          avatar: state.playerAvatar || "🐝",
          age: state.playerAge || 9,
          grade: state.playerGrade || "4° Primaria",
          parentName: state.parentName || "",
          honey: state.honey || 0,
          streak: state.streak || 0,
          bestStreak: state.bestStreak || 0,
          bestBlitzScore: state.bestBlitzScore || 0,
          oralCount: state.oralCount || 0,
          masteredIds: state.masteredIds || [],
          trickyIds: state.trickyIds || [],
          mistakesByWord: state.mistakesByWord || {},
          recoveryStreak: state.recoveryStreak || {},
          medals: state.medals || [],
          updatedAt: new Date().toLocaleString()
        }
      ];
      localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clientsCache));
    }
  }

  function saveState(logEvent = null) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

      // Actualizar copia en caché local
      const idx = clientsCache.findIndex(c => c.id === state.activeClientId);
      const snapshot = {
        id: state.activeClientId || 1,
        name: state.playerName,
        avatar: state.playerAvatar || "🐝",
        age: state.playerAge || 9,
        grade: state.playerGrade || "",
        parentName: state.parentName || "",
        honey: state.honey,
        streak: state.streak,
        bestStreak: state.bestStreak,
        bestBlitzScore: state.bestBlitzScore,
        oralCount: state.oralCount,
        masteredIds: state.masteredIds,
        trickyIds: state.trickyIds,
        mistakesByWord: state.mistakesByWord,
        recoveryStreak: state.recoveryStreak,
        medals: state.medals,
        updatedAt: new Date().toLocaleString()
      };
      if (idx >= 0) {
        clientsCache[idx] = Object.assign({}, clientsCache[idx], snapshot);
      } else {
        clientsCache.push(snapshot);
      }
      localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clientsCache));
    } catch (e) {
      console.warn("No se pudo guardar localStorage:", e);
    }

    // Sincronizar con la base de datos SQLite en el servidor
    if (state.activeClientId) {
      fetch(`/api/clients/${state.activeClientId}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honey: state.honey,
          streak: state.streak,
          bestStreak: state.bestStreak,
          bestBlitzScore: state.bestBlitzScore,
          oralCount: state.oralCount,
          masteredIds: state.masteredIds,
          trickyIds: state.trickyIds,
          mistakesByWord: state.mistakesByWord,
          recoveryStreak: state.recoveryStreak,
          medals: state.medals,
          logEvent
        })
      })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data && data.ok && data.client) {
            dbOnline = true;
            const i = clientsCache.findIndex(c => c.id === data.client.id);
            if (i >= 0) clientsCache[i] = data.client;
          }
        })
        .catch(() => {});
    }

    updateTopHud();
  }

  // ============================================================================
  // EFECTOS DE SONIDO SINTETIZADOS (WEB AUDIO API)
  // ============================================================================
  let audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone(freq, type, duration, delay = 0, vol = 0.14) {
    if (!state.soundEnabled) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  function sfxClick() {
    playTone(520, "sine", 0.06, 0, 0.1);
  }

  function sfxTilePop() {
    playTone(660, "triangle", 0.08, 0, 0.14);
  }

  function sfxCorrect() {
    playTone(523.25, "triangle", 0.12, 0, 0.16);
    playTone(659.25, "triangle", 0.12, 0.09, 0.16);
    playTone(783.99, "triangle", 0.14, 0.18, 0.16);
    playTone(1046.5, "triangle", 0.28, 0.27, 0.18);
  }

  function sfxWrong() {
    playTone(240, "sawtooth", 0.16, 0, 0.12);
    playTone(180, "sawtooth", 0.24, 0.14, 0.12);
  }

  function sfxMedal() {
    playTone(587.33, "sine", 0.12, 0, 0.18);
    playTone(880, "sine", 0.12, 0.1, 0.18);
    playTone(1174.66, "sine", 0.35, 0.2, 0.2);
  }

  // ============================================================================
  // MOTOR DE PRONUNCIACIÓN NATIVA EN INGLÉS (DICCIONARIO + CLOUD US + WEB SPEECH)
  // ============================================================================
  let englishVoicesList = [];
  let selectedEnglishVoice = null;
  let currentHtmlAudio = null;
  let dictAudioCache = {};

  function initVoices() {
    if (!("speechSynthesis" in window)) return;
    const refreshVoices = () => {
      const allVoices = window.speechSynthesis.getVoices() || [];
      englishVoicesList = allVoices.filter(v => /^en[-_]/i.test(v.lang) || /^en$/i.test(v.lang));

      if (state.preferredVoiceURI) {
        selectedEnglishVoice = englishVoicesList.find(v => v.voiceURI === state.preferredVoiceURI) || null;
      }
      if (!selectedEnglishVoice && englishVoicesList.length > 0) {
        selectedEnglishVoice =
          englishVoicesList.find(v => /en[-_]US/i.test(v.lang) && /Natural|Online|Google|Aria|Jenny|Guy|Samantha/i.test(v.name)) ||
          englishVoicesList.find(v => /en[-_]US/i.test(v.lang) && /Zira|David|Mark/i.test(v.name)) ||
          englishVoicesList.find(v => /en[-_]US/i.test(v.lang)) ||
          englishVoicesList[0];
      }
    };
    refreshVoices();
    window.speechSynthesis.onvoiceschanged = refreshVoices;
  }

  let spellIntervalId = null;
  function stopSpeech() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (currentHtmlAudio) {
      try {
        currentHtmlAudio.pause();
        currentHtmlAudio.currentTime = 0;
      } catch (e) {}
      currentHtmlAudio = null;
    }
    if (spellIntervalId) {
      clearTimeout(spellIntervalId);
      spellIntervalId = null;
    }
  }

  function playCloudEnglishTTS(text, rate = 1.0, onEndCallback = null) {
    const isSlow = rate < 0.72;
    const speedParam = isSlow ? "0.28" : "1";
    const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=en-US&ttsspeed=${speedParam}&q=${encodeURIComponent(text)}`;

    const audio = new Audio();
    audio.referrerPolicy = "no-referrer";
    audio.src = url;
    audio.playbackRate = isSlow ? 0.88 : Math.min(Math.max(rate, 0.75), 1.1);
    currentHtmlAudio = audio;

    if (onEndCallback) {
      audio.onended = onEndCallback;
    }

    audio.play().catch(() => {
      playLocalSpeechSynthesis(text, rate, onEndCallback);
    });
  }

  function playLocalSpeechSynthesis(text, rate = 0.88, onEndCallback = null) {
    if (!("speechSynthesis" in window)) {
      if (onEndCallback) onEndCallback();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    if (selectedEnglishVoice) {
      utter.voice = selectedEnglishVoice;
    }
    utter.rate = rate;
    utter.pitch = 1.02;
    if (onEndCallback) {
      utter.onend = onEndCallback;
      utter.onerror = onEndCallback;
    }
    window.speechSynthesis.speak(utter);
  }

  async function tryFetchDictionaryHumanAudio(word) {
    const clean = word.trim().toLowerCase();
    if (dictAudioCache[clean] !== undefined) {
      return dictAudioCache[clean];
    }
    try {
      const resp = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`);
      if (!resp.ok) {
        dictAudioCache[clean] = null;
        return null;
      }
      const data = await resp.json();
      if (Array.isArray(data)) {
        for (const entry of data) {
          if (Array.isArray(entry.phonetics)) {
            const usAudio = entry.phonetics.find(p => p.audio && /-us\.mp3/i.test(p.audio));
            if (usAudio && usAudio.audio) {
              dictAudioCache[clean] = usAudio.audio;
              return usAudio.audio;
            }
            const anyAudio = entry.phonetics.find(p => p.audio && p.audio.endsWith(".mp3"));
            if (anyAudio && anyAudio.audio) {
              dictAudioCache[clean] = anyAudio.audio;
              return anyAudio.audio;
            }
          }
        }
      }
    } catch (e) {}
    dictAudioCache[clean] = null;
    return null;
  }

  async function speakEnglish(text, rate = 0.88) {
    stopSpeech();

    const isSingleWord = !text.includes(" ") && text.length > 1;
    if (isSingleWord && rate >= 0.78 && state.voiceEngine !== "local" && navigator.onLine) {
      const humanMp3 = await tryFetchDictionaryHumanAudio(text);
      if (humanMp3) {
        try {
          const audio = new Audio(humanMp3);
          currentHtmlAudio = audio;
          await audio.play();
          return;
        } catch (err) {}
      }
    }

    if (state.voiceEngine === "cloud" && navigator.onLine) {
      playCloudEnglishTTS(text, rate);
    } else if (state.voiceEngine === "local" && selectedEnglishVoice) {
      playLocalSpeechSynthesis(text, rate);
    } else {
      if (selectedEnglishVoice) {
        playLocalSpeechSynthesis(text, rate);
      } else if (navigator.onLine) {
        playCloudEnglishTTS(text, rate);
      } else {
        playLocalSpeechSynthesis(text, rate);
      }
    }
  }

  function speakSingleLetter(letterChar) {
    stopSpeech();
    if (letterChar === " ") {
      speakEnglish("space", 0.9);
      return;
    }
    const lower = letterChar.toLowerCase();
    const isCap = letterChar >= "A" && letterChar <= "Z";
    const guide = window.ENGLISH_ALPHABET_GUIDE[lower];
    const phoneticName = guide && guide.tts ? guide.tts : lower;
    const textToSpeak = isCap ? `Capital ${phoneticName}` : phoneticName;
    speakEnglish(textToSpeak, 0.85);
  }

  function speakSpellingStepByStep(wordObj, onCharHighlight) {
    stopSpeech();
    const word = wordObj.word;
    const steps = [];

    steps.push({ text: word, charIndex: -1, delay: 1150 });

    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      if (ch === " ") {
        steps.push({ text: "space", charIndex: i, delay: 800 });
      } else {
        const lower = ch.toLowerCase();
        const guide = window.ENGLISH_ALPHABET_GUIDE[lower];
        const letterSound = guide && guide.tts ? guide.tts : lower;
        if (ch >= "A" && ch <= "Z") {
          steps.push({ text: "Capital " + letterSound, charIndex: i, delay: 950 });
        } else {
          steps.push({ text: letterSound, charIndex: i, delay: 740 });
        }
      }
    }

    steps.push({ text: word, charIndex: -1, delay: 1000 });

    let idx = 0;
    function runNext() {
      if (idx >= steps.length) {
        if (onCharHighlight) onCharHighlight(-1);
        return;
      }
      const step = steps[idx];
      if (onCharHighlight) onCharHighlight(step.charIndex);

      if (selectedEnglishVoice || state.voiceEngine === "local" || !navigator.onLine) {
        playLocalSpeechSynthesis(step.text, 0.86);
      } else {
        playCloudEnglishTTS(step.text, 0.92);
      }

      idx++;
      spellIntervalId = setTimeout(runNext, step.delay);
    }
    runNext();
  }

  // ============================================================================
  // RECONOCIMIENTO DE VOZ (MICRÓFONO) PARA REVISAR PRONUNCIACIÓN Y DELETREO
  // ============================================================================
  let activeRecognition = null;

  function stopMicRecognition() {
    if (activeRecognition) {
      try {
        activeRecognition.onresult = null;
        activeRecognition.onend = null;
        activeRecognition.onerror = null;
        activeRecognition.stop();
      } catch (e) {}
      activeRecognition = null;
    }
    ui.micListening = false;
  }

  // Distancia de edición (Levenshtein) para calcular porcentaje de precisión fonética
  function calcSimilarityPct(strA, strB) {
    const a = strA.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
    const b = strB.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
    if (!a || !b) return 0;
    if (a === b || a.replace(/\s+/g, "") === b.replace(/\s+/g, "")) return 100;
    if (a.includes(b) || b.includes(a)) return 92;

    const s1 = a.replace(/\s+/g, "");
    const s2 = b.replace(/\s+/g, "");
    const m = s1.length;
    const n = s2.length;
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    const dist = dp[m][n];
    const maxLen = Math.max(m, n);
    return Math.max(0, Math.round(((maxLen - dist) / maxLen) * 100));
  }

  // Inicia evaluación por micrófono de la pronunciación de la palabra completa
  function startPronunciationCheck(wordObj) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      ui.micStatusMsg = "⚠️ Tu navegador no soporta reconocimiento de voz. Usa Google Chrome o Microsoft Edge para usar el micrófono.";
      renderAll();
      return;
    }

    if (ui.micListening) {
      stopMicRecognition();
      renderAll();
      return;
    }

    stopSpeech();
    stopMicRecognition();

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 5;

    ui.micListening = true;
    ui.micMode = "word";
    ui.micTranscript = "";
    ui.micScore = null;
    ui.micStatusMsg = `🎙️ Escuchando... ¡Di fuerte en inglés: "${wordObj.word}" (/${wordObj.pron}/)!`;
    activeRecognition = rec;
    renderAll();

    rec.onresult = event => {
      const candidates = [];
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        for (let j = 0; j < res.length; j++) {
          candidates.push(res[j].transcript.trim());
        }
      }

      if (!candidates.length) return;
      ui.micTranscript = candidates[0];

      // Evaluar el mejor candidato contra la palabra objetivo
      let bestScore = 0;
      let bestHeard = candidates[0];
      for (const cand of candidates) {
        const sc = calcSimilarityPct(cand, wordObj.word);
        if (sc > bestScore) {
          bestScore = sc;
          bestHeard = cand;
        }
      }

      const isFinal = event.results[event.results.length - 1].isFinal;
      if (bestScore >= 88 || isFinal) {
        stopMicRecognition();
        ui.micScore = bestScore;
        ui.micTranscript = bestHeard;

        if (bestScore >= 85) {
          sfxCorrect();
          launchConfetti();
          state.oralCount += 1;
          recordWordSuccess(wordObj.id, 15);
          ui.micStatusMsg = `🌟 ¡Excelente pronunciación (${bestScore}%)! Escuché <strong>"${bestHeard}"</strong>. ¡Ganaste +15 🍯!`;
        } else if (bestScore >= 60) {
          sfxTilePop();
          ui.micStatusMsg = `👍 ¡Muy cerca (${bestScore}%)! Escuché <strong>"${bestHeard}"</strong>. Escucha cómo suena <em>/${wordObj.pron}/</em> e inténtalo una vez más.`;
          speakEnglish(wordObj.word, 0.72);
        } else {
          sfxWrong();
          registerMistake(wordObj.id);
          ui.micStatusMsg = `🔄 Escuché <strong>"${bestHeard}"</strong> (${bestScore}%). La agregué a tus palabras por repetir. Escucha el audio lento e imítalo: <em>/${wordObj.pron}/</em>.`;
          speakEnglish(wordObj.word, 0.6);
        }
        renderAll();
      } else {
        renderAll();
      }
    };

    rec.onerror = err => {
      stopMicRecognition();
      if (err.error === "not-allowed") {
        ui.micStatusMsg = "🔒 Permiso de micrófono bloqueado. Haz clic en el ícono de candado/micrófono en la barra de dirección de tu navegador y permite el micrófono.";
      } else {
        ui.micStatusMsg = "🎙️ No alcancé a escucharte bien. ¡Presiona el botón del micrófono y habla fuerte!";
      }
      renderAll();
    };

    rec.onend = () => {
      if (ui.micListening) {
        ui.micListening = false;
        if (ui.micScore === null && !ui.micTranscript) {
          ui.micStatusMsg = "🎙️ No se detectó voz. ¡Toca el botón de micrófono y di la palabra!";
        }
        renderAll();
      }
    };

    try {
      rec.start();
    } catch (e) {
      stopMicRecognition();
    }
  }

  // Inicia evaluación por micrófono del DELETREO letra por letra en el Escenario Oral
  function startOralSpellingMic(wordObj) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      ui.micStatusMsg = "⚠️ Usa Google Chrome o Microsoft Edge para activar el micrófono.";
      renderAll();
      return;
    }

    if (ui.micListening) {
      stopMicRecognition();
      renderAll();
      return;
    }

    stopSpeech();
    stopMicRecognition();

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;

    ui.micListening = true;
    ui.micMode = "spell";
    ui.oralSpokenIndices = [];
    ui.micTranscript = "";
    ui.micScore = null;
    ui.micStatusMsg = `🎙️ ¡Deletrea en voz alta letra por letra en inglés! (Se irán iluminando en verde al escucharte)`;
    activeRecognition = rec;
    renderAll();

    rec.onresult = event => {
      let fullHeard = "";
      for (let i = 0; i < event.results.length; i++) {
        for (let j = 0; j < event.results[i].length; j++) {
          fullHeard += " " + event.results[i][j].transcript.toLowerCase();
        }
      }
      ui.micTranscript = event.results[event.results.length - 1][0].transcript;

      const target = wordObj.word;
      const tokens = fullHeard
        .replace(/[^a-z0-9 ]/g, " ")
        .split(/\s+/)
        .filter(Boolean);

      // Avanzar el puntero de letras deletreadas según lo que el niño va diciendo
      let nextIdx = ui.oralSpokenIndices.length;
      if (
        fullHeard.replace(/\s+/g, "").includes(target.toLowerCase().replace(/\s+/g, "")) &&
        tokens.length >= Math.min(3, target.length)
      ) {
        // Si el motor de voz unió las letras deletreadas formando la palabra completa
        for (let k = 0; k < target.length; k++) {
          if (!ui.oralSpokenIndices.includes(k)) ui.oralSpokenIndices.push(k);
        }
      } else {
        for (const tok of tokens) {
          if (nextIdx >= target.length) break;
          const expectedChar = target[nextIdx].toLowerCase();
          const aliases = SPOKEN_LETTER_ALIASES[expectedChar] || [expectedChar];
          if (aliases.includes(tok) || tok === expectedChar) {
            if (!ui.oralSpokenIndices.includes(nextIdx)) {
              ui.oralSpokenIndices.push(nextIdx);
              sfxTilePop();
            }
            nextIdx++;
          }
        }
      }

      if (ui.oralSpokenIndices.length >= target.length) {
        stopMicRecognition();
        ui.micScore = 100;
        sfxCorrect();
        launchConfetti();
        state.oralCount += 1;
        recordWordSuccess(wordObj.id, 20);
        ui.micStatusMsg = `🏆 ¡Deletreo por micrófono completado al 100%! Deletreaste <strong>${wordObj.word}</strong> como un campeón (+20 🍯).`;
      }
      renderAll();
    };

    rec.onerror = () => {
      stopMicRecognition();
      renderAll();
    };

    rec.onend = () => {
      if (ui.micListening) {
        ui.micListening = false;
        renderAll();
      }
    };

    try {
      rec.start();
    } catch (e) {
      stopMicRecognition();
    }
  }

  // Renderiza la tarjeta del Evaluador de Pronunciación por Micrófono
  function getMicCheckerHtml(wordObj, includeOralSpellBtn = false) {
    const scoreClass =
      ui.micScore === null ? "" : ui.micScore >= 85 ? "high" : ui.micScore >= 60 ? "medium" : "low";

    return `
      <div class="mic-checker-box ${ui.micListening ? "listening" : ""}">
        <div style="display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn-3d btn-mic-live ${ui.micListening && ui.micMode === "word" ? "active-recording" : ""}" id="btnMicPronounceWord">
            ${
              ui.micListening && ui.micMode === "word"
                ? `⏹️ Detener Micrófono <span class="voice-wave"><span></span><span></span><span></span><span></span></span>`
                : `🎙️ Evaluar Mi Pronunciación (Hablar)`
            }
          </button>

          ${
            includeOralSpellBtn
              ? `<button type="button" class="btn-3d btn-purple ${ui.micListening && ui.micMode === "spell" ? "active-recording" : ""}" id="btnMicSpellLetters">
                  ${
                    ui.micListening && ui.micMode === "spell"
                      ? `⏹️ Escuchando letras... <span class="voice-wave"><span></span><span></span><span></span><span></span></span>`
                      : `🔤 Deletrear en Micrófono (A-B-C)`
                  }
                </button>`
              : ""
          }
        </div>

        ${
          ui.micStatusMsg
            ? `<div style="margin-top:10px; font-weight:800; font-size:0.94rem; color:#1E1B4B;">
                ${ui.micStatusMsg}
              </div>`
            : `<div style="margin-top:8px; font-weight:700; font-size:0.84rem; color:#6B21A8;">
                🎤 Presiona el botón rosa y di <strong>"${wordObj.word}"</strong> <em>(/${wordObj.pron}/)</em> para que la app califique tu pronunciación.
              </div>`
        }

        ${
          ui.micScore !== null
            ? `<div class="pron-score-pill ${scoreClass}">
                🎯 Precisión de Voz: ${ui.micScore}% ${ui.micTranscript ? `· Escuchado: "${ui.micTranscript}"` : ""}
              </div>`
            : ""
        }
      </div>
    `;
  }

  // ============================================================================
  // CONFETI DE CELEBRACIÓN
  // ============================================================================
  function launchConfetti() {
    const canvas = document.getElementById("confettiCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#F59E0B", "#10B981", "#3B82F6", "#EC4899", "#8B5CF6", "#FEF08A"];
    const pieces = Array.from({ length: 65 }, () => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 260,
      y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 14 - 4,
      size: Math.random() * 9 + 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * 360,
      vrot: (Math.random() - 0.5) * 12
    }));

    let frame = 0;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.42;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
      frame++;
      if (frame < 75) {
        requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(draw);
  }

  // ============================================================================
  // HELPERS DE PALABRAS Y ETIQUETAS ESPECIALES
  // ============================================================================
  function hasCapitalLetter(word) {
    return /[A-Z]/.test(word);
  }

  function hasSpace(word) {
    return word.includes(" ");
  }

  function hasDoubleLetters(word) {
    return /([a-zA-Z])\1/i.test(word);
  }

  function getSpecialTagsHtml(wordObj) {
    const tags = [];
    const mistakeCount = state.mistakesByWord[wordObj.id] || 0;
    if (mistakeCount > 0) {
      const rec = state.recoveryStreak[wordObj.id] || 0;
      tags.push(
        `<span class="error-repeat-badge">🔄Por repetir (Fallada ${mistakeCount} ${mistakeCount === 1 ? "vez" : "veces"} · Progreso: ${rec}/2)</span>`
      );
    }
    if (hasCapitalLetter(wordObj.word)) {
      tags.push(`<span class="tag-badge cap">🅰️ Lleva Mayúscula ("Capital")</span>`);
    }
    if (hasSpace(wordObj.word)) {
      const count = wordObj.word.split(" ").length;
      tags.push(`<span class="tag-badge space">␣ ${count} palabras (di "space")</span>`);
    }
    if (hasDoubleLetters(wordObj.word)) {
      tags.push(`<span class="tag-badge double">✨ Letra Doble</span>`);
    }
    if (wordObj.pdfTypo || wordObj.pdfNote) {
      tags.push(`<span class="tag-badge pdf-warn" title="${wordObj.pdfNote || ""}">⚠️ Nota en hoja PDF</span>`);
    }
    return tags.join("");
  }

  function getPhoneticBreakdownHtml(word) {
    return word
      .split("")
      .map(ch => {
        if (ch === " ") {
          return `<span class="mini-letter-pill"><b>␣</b> <i>(space)</i></span>`;
        }
        const lower = ch.toLowerCase();
        const guide = window.ENGLISH_ALPHABET_GUIDE[lower] || { name: lower };
        const isCap = ch >= "A" && ch <= "Z";
        return `<span class="mini-letter-pill"><b>${isCap ? "Cap " + ch : ch}</b> <i>(${guide.name})</i></span>`;
      })
      .join("");
  }

  // ============================================================================
  // SISTEMA DE FILTRADO Y REPETICIÓN INTELIGENTE DE ERRORES
  // ============================================================================
  function getMistakeWordIds() {
    const idsFromMistakes = Object.keys(state.mistakesByWord)
      .filter(k => state.mistakesByWord[k] > 0)
      .map(Number);
    const combined = new Set([...idsFromMistakes, ...state.trickyIds]);
    return Array.from(combined);
  }

  function applyFilter(filterKey, preserveIndex = false) {
    ui.filterType = filterKey;
    const all = window.SPELLING_WORDS.slice();
    let filtered = all;

    if (filterKey.startsWith("m") && filterKey.length === 2) {
      const mission = window.SPELLING_MISSIONS.find(m => m.id === filterKey);
      if (mission) {
        filtered = all.filter(w => w.id >= mission.range[0] && w.id <= mission.range[1]);
      }
    } else if (filterKey.startsWith("b")) {
      const blockNum = parseInt(filterKey.slice(1), 10);
      const start = (blockNum - 1) * 25 + 1;
      const end = blockNum * 25;
      filtered = all.filter(w => w.id >= start && w.id <= end);
    } else if (filterKey === "mistakes" || filterKey === "tricky") {
      const mistakeIds = getMistakeWordIds();
      filtered = all.filter(w => mistakeIds.includes(w.id));
      // Ordenar primero las que tienen más errores acumulados
      filtered.sort((a, b) => (state.mistakesByWord[b.id] || 0) - (state.mistakesByWord[a.id] || 0));
      if (!filtered.length) {
        filtered = all.slice(0, 10);
      }
    } else if (filterKey === "caps") {
      filtered = all.filter(w => hasCapitalLetter(w.word));
    } else if (filterKey === "spaces") {
      filtered = all.filter(w => hasSpace(w.word));
    } else if (filterKey === "doubles") {
      filtered = all.filter(w => hasDoubleLetters(w.word));
    } else if (filterKey === "typos") {
      filtered = all.filter(w => w.pdfTypo || w.pdfNote);
    }

    if (ui.shuffledOrder && filterKey !== "mistakes") {
      filtered = filtered.slice().sort(() => Math.random() - 0.5);
    }

    ui.currentWordList = filtered;
    if (!preserveIndex || ui.currentIndex >= filtered.length) {
      ui.currentIndex = 0;
    }
    prepareCurrentWord();
    renderAll();
  }

  function getCurrentWord() {
    if (!ui.currentWordList.length) {
      ui.currentWordList = window.SPELLING_WORDS.slice();
    }
    return ui.currentWordList[ui.currentIndex] || ui.currentWordList[0];
  }

  function prepareCurrentWord() {
    stopSpeech();
    stopMicRecognition();
    const w = getCurrentWord();
    ui.typedValue = "";
    ui.showSentence = false;
    ui.showTrick = false;
    ui.roundStatus = "playing";
    ui.feedbackMsg = "";
    ui.micTranscript = "";
    ui.micScore = null;
    ui.micStatusMsg = "";
    ui.oralActiveCharIdx = -1;
    ui.oralSpokenIndices = [];

    const chars = w.word.split("").map((ch, idx) => ({
      id: idx,
      char: ch,
      used: false
    }));
    ui.scrambleTiles = chars.slice().sort(() => Math.random() - 0.5);
    ui.placedTiles = [];
  }

  // ============================================================================
  // RECOMPENSAS, REGISTRO DE ERRORES Y REPETICIÓN ESPACIADA
  // ============================================================================
  function getCurrentRank() {
    let current = RANKS[0];
    for (const r of RANKS) {
      if (state.honey >= r.min) current = r;
    }
    return current;
  }

  function recordWordSuccess(wordId, amount) {
    state.honey += amount;
    state.streak += 1;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;

    if (wordId && !state.masteredIds.includes(wordId)) {
      state.masteredIds.push(wordId);
    }

    // Si esta palabra estaba en la lista de errores, sumar racha de recuperación (2 aciertos la limpian)
    let clearedMistake = false;
    if (wordId && (state.mistakesByWord[wordId] > 0 || state.trickyIds.includes(wordId))) {
      state.recoveryStreak[wordId] = (state.recoveryStreak[wordId] || 0) + 1;
      if (state.recoveryStreak[wordId] >= 2) {
        delete state.mistakesByWord[wordId];
        delete state.recoveryStreak[wordId];
        const tIdx = state.trickyIds.indexOf(wordId);
        if (tIdx >= 0) state.trickyIds.splice(tIdx, 1);
        clearedMistake = true;
      }
    }

    const wObj = wordId ? window.SPELLING_WORDS.find(x => x.id === wordId) : null;
    checkMedals();
    saveState(
      wObj
        ? {
            wordId: wObj.id,
            word: wObj.word,
            mode: ui.mode,
            result: "correct",
            pronScore: ui.micScore || null
          }
        : null
    );

    const honeyPill = document.getElementById("hudHoneyPill");
    if (honeyPill) {
      honeyPill.classList.remove("pop");
      void honeyPill.offsetWidth;
      honeyPill.classList.add("pop");
    }
    return clearedMistake;
  }

  // Registra un error y programa la palabra para volver a repetirse automáticamente
  function registerMistake(wordId) {
    state.streak = 0;
    let wObj = null;
    if (wordId) {
      state.mistakesByWord[wordId] = (state.mistakesByWord[wordId] || 0) + 1;
      state.recoveryStreak[wordId] = 0;
      if (!state.trickyIds.includes(wordId)) {
        state.trickyIds.push(wordId);
      }

      // Repetición espaciada en la sesión actual: re-insertar la palabra 3 lugares más adelante
      wObj = window.SPELLING_WORDS.find(x => x.id === wordId);
      if (wObj && ui.currentWordList.length > 1) {
        const insertPos = Math.min(ui.currentIndex + 3, ui.currentWordList.length);
        const nextFew = ui.currentWordList.slice(ui.currentIndex + 1, insertPos + 1);
        if (!nextFew.some(x => x.id === wordId)) {
          ui.currentWordList.splice(insertPos, 0, wObj);
        }
      }
    }
    saveState(
      wObj
        ? {
            wordId: wObj.id,
            word: wObj.word,
            mode: ui.mode,
            result: "wrong",
            pronScore: ui.micScore || null
          }
        : null
    );
  }

  function checkMedals() {
    const unlock = id => {
      if (!state.medals.includes(id)) {
        state.medals.push(id);
        sfxMedal();
      }
    };
    if (state.masteredIds.length >= 1) unlock("first_word");
    if (state.streak >= 5) unlock("streak_5");
    if (state.streak >= 10) unlock("streak_10");
    if (state.masteredIds.length >= 25) unlock("master_25");
    if (state.masteredIds.length >= 50) unlock("master_50");
    if (state.masteredIds.length >= 100) unlock("master_100");
    if (state.masteredIds.length >= 200) unlock("master_200");
    if (state.bestBlitzScore >= 10) unlock("blitz_hero");
    if (state.oralCount >= 5) unlock("oral_star");
  }

  function toggleStarWord(wordId) {
    sfxClick();
    const idx = state.trickyIds.indexOf(wordId);
    if (idx >= 0) {
      state.trickyIds.splice(idx, 1);
      delete state.mistakesByWord[wordId];
    } else {
      state.trickyIds.push(wordId);
      if (!state.mistakesByWord[wordId]) state.mistakesByWord[wordId] = 1;
    }
    saveState();
    renderAll();
  }

  // ============================================================================
  // ACTUALIZACIÓN DEL HUD SUPERIOR
  // ============================================================================
  function updateTopHud() {
    const rank = getCurrentRank();
    const mistakeCount = getMistakeWordIds().length;
    const elClientAvatar = document.getElementById("hudActiveClientAvatar");
    const elClientName = document.getElementById("hudActiveClientName");
    const elHoney = document.getElementById("hudHoneyVal");
    const elStreak = document.getElementById("hudStreakVal");
    const elRank = document.getElementById("hudRankLabel");
    const elMastered = document.getElementById("hudMasteredVal");
    const elMistakes = document.getElementById("hudMistakesVal");
    const elSound = document.getElementById("btnToggleSound");

    if (elClientAvatar) elClientAvatar.textContent = state.playerAvatar || "🐝";
    if (elClientName) elClientName.textContent = state.playerName || "Campeón";
    if (elHoney) elHoney.textContent = state.honey;
    if (elStreak) elStreak.textContent = state.streak;
    if (elRank) elRank.textContent = `${rank.icon} ${rank.title}`;
    if (elMastered) elMastered.textContent = `${state.masteredIds.length}/200`;
    if (elMistakes) elMistakes.textContent = mistakeCount;
    if (elSound) elSound.innerHTML = state.soundEnabled ? "🔊 Sonido" : "🔇 Silencio";
  }

  // ============================================================================
  // RENDERIZADO DE LA BARRA DE FILTROS Y MISIONES
  // ============================================================================
  function renderFilterBar() {
    const container = document.getElementById("filterBarContainer");
    if (!container) return;

    const mistakeIds = getMistakeWordIds();
    const mistakeCount = mistakeIds.length;

    const missionChipsHtml = [
      `<button class="mission-chip ${ui.filterType === "all" ? "active" : ""}" data-filter="all">
        🐝 Todas <span class="chip-count">200</span>
      </button>`,
      `<button class="mission-chip ${ui.filterType === "mistakes" ? "active" : ""}" data-filter="mistakes" style="${
        mistakeCount > 0 && ui.filterType !== "mistakes" ? "border-color:#EF4444; background:#FEF2F2; color:#991B1B;" : ""
      }">
        🔄 Mis Palabras Erróneas por Repetir <span class="chip-count">${mistakeCount}</span>
      </button>`,
      ...window.SPELLING_MISSIONS.map(m => {
        const count = m.range[1] - m.range[0] + 1;
        return `<button class="mission-chip ${ui.filterType === m.id ? "active" : ""}" data-filter="${m.id}">
          ${m.icon} Misión ${m.num}: ${m.title} <span class="chip-count">#${m.range[0]}-${m.range[1]} (${count})</span>
        </button>`;
      }),
      `<button class="mission-chip ${ui.filterType === "caps" ? "active" : ""}" data-filter="caps">
        🅰️ Con Mayúscula
      </button>`,
      `<button class="mission-chip ${ui.filterType === "spaces" ? "active" : ""}" data-filter="spaces">
        ␣ 2+ Palabras
      </button>`,
      `<button class="mission-chip ${ui.filterType === "doubles" ? "active" : ""}" data-filter="doubles">
        ✨ Letras Dobles
      </button>`,
      `<button class="mission-chip ${ui.filterType === "typos" ? "active" : ""}" data-filter="typos">
        ⚠️ Notas del PDF (6)
      </button>`
    ].join("");

    const blockChipsHtml = [1, 2, 3, 4, 5, 6, 7, 8]
      .map(b => {
        const s = (b - 1) * 25 + 1;
        const e = b * 25;
        const key = "b" + b;
        return `<button class="mission-chip ${ui.filterType === key ? "active" : ""}" data-filter="${key}">
          📋 #${s}–#${e}
        </button>`;
      })
      .join("");

    container.innerHTML = `
      <div class="filter-bar">
        <div class="filter-header">
          <div class="filter-title">
            🗺️ Elige tu Misión o Bloque (${ui.currentWordList.length} palabras activas)
          </div>
          <div class="filter-controls">
            ${
              mistakeCount > 0 && ui.filterType !== "mistakes"
                ? `<button class="btn-3d btn-pink btn-sm" id="btnQuickRepeatMistakes">
                    🔄 Practicar mis ${mistakeCount} errores ahora
                  </button>`
                : ""
            }
            <button class="btn-3d btn-slate btn-sm" id="btnToggleAutoSpeak">
              ${state.autoSpeak ? "🔊 Auto-Voz: Activada" : "🔇 Auto-Voz: Apagada"}
            </button>
            <button class="btn-3d btn-slate btn-sm" id="btnToggleShuffle">
              ${ui.shuffledOrder ? "🔀 Orden: Mezclado" : "🔢 Orden: Del 1 al 200"}
            </button>
          </div>
        </div>
        <div class="mission-chips" style="margin-bottom: 8px;">
          ${missionChipsHtml}
        </div>
        <div class="mission-chips">
          ${blockChipsHtml}
        </div>
      </div>
    `;

    container.querySelectorAll("[data-filter]").forEach(btn => {
      btn.addEventListener("click", () => {
        sfxClick();
        applyFilter(btn.getAttribute("data-filter"));
      });
    });

    const btnQuickMistakes = document.getElementById("btnQuickRepeatMistakes");
    if (btnQuickMistakes) {
      btnQuickMistakes.addEventListener("click", () => {
        sfxClick();
        applyFilter("mistakes");
      });
    }

    const btnShuffle = document.getElementById("btnToggleShuffle");
    if (btnShuffle) {
      btnShuffle.addEventListener("click", () => {
        sfxClick();
        ui.shuffledOrder = !ui.shuffledOrder;
        applyFilter(ui.filterType);
      });
    }

    const btnAutoSpeak = document.getElementById("btnToggleAutoSpeak");
    if (btnAutoSpeak) {
      btnAutoSpeak.addEventListener("click", () => {
        sfxClick();
        state.autoSpeak = !state.autoSpeak;
        saveState();
        renderFilterBar();
      });
    }
  }

  // ============================================================================
  // MODO 1: TORNEO SPELLING BEE (ESCRIBIR + PRONUNCIAR CON MICRÓFONO)
  // ============================================================================
  function renderBeeMode(stage) {
    const w = getCurrentWord();
    const isStarred = getMistakeWordIds().includes(w.id);
    const isMastered = state.masteredIds.includes(w.id);
    const total = ui.currentWordList.length;
    const progressPct = Math.round(((ui.currentIndex + 1) / total) * 100);

    const slotsHtml = w.word
      .split("")
      .map((targetChar, idx) => {
        const typedChar = ui.typedValue[idx] || "";
        const isSpace = targetChar === " ";
        const isCap = targetChar >= "A" && targetChar <= "Z";
        let cls = "letter-slot";
        if (isSpace) cls += " space-slot";
        if (idx === ui.typedValue.length && ui.roundStatus === "playing") cls += " active-cursor";
        if (typedChar) cls += " filled";
        if (ui.roundStatus === "correct") cls += " correct";
        if (ui.roundStatus === "wrong" && typedChar.toLowerCase() !== targetChar.toLowerCase()) cls += " wrong";

        const guide = window.ENGLISH_ALPHABET_GUIDE[targetChar.toLowerCase()];
        const phoneticHint = ui.roundStatus === "correct" && guide ? `<span class="phonetic-sub">${guide.name}</span>` : "";

        return `
          <div class="${cls}">
            ${isCap ? `<span class="cap-indicator">CAP</span>` : ""}
            <span>${isSpace ? (typedChar === " " ? "␣" : "SPACE") : typedChar}</span>
            ${phoneticHint}
          </div>
        `;
      })
      .join("");

    const kbRows = [
      ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
      ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
      ["z", "x", "c", "v", "b", "n", "m"]
    ];

    const kbHtml = kbRows
      .map(
        row => `
        <div class="kb-row">
          ${row
            .map(k => {
              const g = window.ENGLISH_ALPHABET_GUIDE[k];
              return `<button type="button" class="kb-key" data-key="${k}">
                ${k.toUpperCase()}
                <small>${g ? g.name : ""}</small>
              </button>`;
            })
            .join("")}
        </div>
      `
      )
      .join("");

    stage.innerHTML = `
      <div class="arena-card">
        <div class="arena-top-bar">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="word-number-badge">🐝 Palabra #${w.id} de 200</span>
            <span style="font-weight:800; font-size:0.88rem; color:#64748B;">
              (${ui.currentIndex + 1} de ${total} en esta misión)
            </span>
            ${isMastered ? `<span class="tag-badge" style="background:#D1FAE5;color:#065F46;">✅ Dominada</span>` : ""}
          </div>
          <div class="progress-strip">
            <div class="progress-fill" style="width:${progressPct}%"></div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="star-fav-btn ${isStarred ? "starred" : ""}" id="btnStarCurrent">
              ${isStarred ? "🔄 En Repaso de Errores" : "☆ Agregar a Repaso"}
            </button>
          </div>
        </div>

        <div class="clue-stage">
          <div class="emoji-hero" id="emojiHeroBtn" title="¡Haz clic para escuchar la pronunciación!">
            ${w.emoji}
          </div>
          <div class="spanish-meaning">${w.es}</div>

          <div class="pron-badge" id="btnPronBadge" title="Haz clic para escuchar cómo se pronuncia en inglés">
            🔊 Se pronuncia: <span class="pron-phonetic">/${w.pron || w.word}/</span>
          </div>

          <div class="special-tags">${getSpecialTagsHtml(w)}</div>

          <div class="audio-controls-row">
            <button class="btn-3d btn-honey" id="btnSpeakNormal">
              🔊 Escuchar Pronunciación
            </button>
            <button class="btn-3d btn-sky" id="btnSpeakSlow">
              🐢 Escuchar Lento
            </button>
            <button class="btn-3d btn-purple" id="btnSpeakSentence">
              💬 Oír en Oración
            </button>
            <button class="btn-3d btn-pink" id="btnSpeakLetterByLetter">
              🔤 Oír Deletreo (A-B-C)
            </button>
            <button class="btn-3d btn-slate" id="btnHintLetter">
              💡 Dame 1 Letra (${ui.typedValue.length}/${w.word.length})
            </button>
            <button class="btn-3d btn-slate" id="btnToggleTrick">
              🧠 Ver Truco
            </button>
          </div>

          ${getMicCheckerHtml(w, false)}

          ${
            ui.showSentence
              ? `<div class="sentence-bubble">💬 "${w.sentence}"</div>`
              : ""
          }
          ${
            ui.showTrick || w.pdfNote
              ? `<div class="trick-bubble">
                  💡 <strong>Truco:</strong> ${w.trick}
                  ${w.pdfNote ? `<br><span style="color:#B91C1C;">📄 <strong>Nota de tu hoja impresa:</strong> ${w.pdfNote}</span>` : ""}
                </div>`
              : ""
          }
        </div>

        <div class="letter-slots-container" id="letterSlotsBox">
          ${slotsHtml}
        </div>

        <form id="spellingForm" class="typing-box-wrap" autocomplete="off">
          <input
            type="text"
            id="spellingInput"
            class="spelling-input"
            placeholder="Escribe aquí la palabra en inglés..."
            value="${ui.typedValue.replace(/"/g, "&quot;")}"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
          />
          <button type="submit" class="btn-3d btn-emerald">
            ✅ Comprobar
          </button>
        </form>

        ${
          ui.feedbackMsg
            ? `<div class="feedback-banner ${ui.roundStatus === "correct" ? "success" : "error"}">
                <div>${ui.feedbackMsg}</div>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="btn-3d btn-purple btn-sm" id="btnListenSpellAfter">
                    🔤 Escuchar Deletreo Oficial
                  </button>
                  <button type="button" class="btn-3d btn-honey btn-sm" id="btnNextWordBanner">
                    Siguiente Palabra ➡️
                  </button>
                </div>
              </div>`
            : ""
        }

        <div class="virtual-kb">
          ${kbHtml}
          <div class="kb-row">
            <button type="button" class="kb-key wide" data-key="CLEAR">🗑️ Borrar Todo</button>
            <button type="button" class="kb-key space-key" data-key=" ">␣ ESPACIO (SPACE)</button>
            <button type="button" class="kb-key wide" data-key="BACKSPACE">⌫ Borrar 1</button>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:22px; padding-top:14px; border-top:2px dashed #E2E8F0; flex-wrap:wrap; gap:10px;">
          <button class="btn-3d btn-slate btn-sm" id="btnPrevWord">⬅️ Anterior</button>
          <span style="font-size:0.85rem; font-weight:800; color:#64748B;">
            💡 Las palabras en las que te equivoques se guardan en <strong>🔄 Errores</strong> y vuelven a salir para que las domines.
          </span>
          <button class="btn-3d btn-slate btn-sm" id="btnNextWord">Siguiente ➡️</button>
        </div>
      </div>
    `;

    const input = document.getElementById("spellingInput");
    if (input && ui.roundStatus === "playing" && !ui.micListening) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }

    input.addEventListener("input", e => {
      ui.typedValue = e.target.value;
      ui.roundStatus = "playing";
      ui.feedbackMsg = "";
      renderBeeSlotsOnly();
    });

    document.getElementById("spellingForm").addEventListener("submit", e => {
      e.preventDefault();
      verifyBeeAnswer();
    });

    document.getElementById("btnSpeakNormal").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("emojiHeroBtn").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("btnPronBadge").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("btnSpeakSlow").addEventListener("click", () => speakEnglish(w.word, 0.52));
    document.getElementById("btnSpeakLetterByLetter").addEventListener("click", () => speakSpellingStepByStep(w));
    document.getElementById("btnSpeakSentence").addEventListener("click", () => {
      ui.showSentence = true;
      speakEnglish(w.sentence, 0.86);
      renderAll();
    });

    const btnMicPron = document.getElementById("btnMicPronounceWord");
    if (btnMicPron) {
      btnMicPron.addEventListener("click", () => startPronunciationCheck(w));
    }

    document.getElementById("btnToggleTrick").addEventListener("click", () => {
      sfxClick();
      ui.showTrick = !ui.showTrick;
      renderAll();
    });

    document.getElementById("btnHintLetter").addEventListener("click", () => {
      sfxTilePop();
      const target = w.word;
      let nextLen = 1;
      for (let i = 0; i < target.length; i++) {
        if ((ui.typedValue[i] || "").toLowerCase() === target[i].toLowerCase()) {
          nextLen = i + 2;
        } else {
          nextLen = i + 1;
          break;
        }
      }
      const nextIdx = Math.min(nextLen, target.length);
      ui.typedValue = target.slice(0, nextIdx);
      speakSingleLetter(target[nextIdx - 1]);
      renderAll();
    });

    document.getElementById("btnStarCurrent").addEventListener("click", () => toggleStarWord(w.id));
    document.getElementById("btnPrevWord").addEventListener("click", () => goWordDelta(-1));
    document.getElementById("btnNextWord").addEventListener("click", () => goWordDelta(1));

    const btnNextBanner = document.getElementById("btnNextWordBanner");
    if (btnNextBanner) {
      btnNextBanner.addEventListener("click", () => goWordDelta(1));
    }

    const btnListenSpellAfter = document.getElementById("btnListenSpellAfter");
    if (btnListenSpellAfter) {
      btnListenSpellAfter.addEventListener("click", () => {
        speakSpellingStepByStep(w);
      });
    }

    stage.querySelectorAll(".kb-key").forEach(keyBtn => {
      keyBtn.addEventListener("click", () => {
        sfxTilePop();
        const k = keyBtn.getAttribute("data-key");
        if (k === "CLEAR") {
          ui.typedValue = "";
        } else if (k === "BACKSPACE") {
          ui.typedValue = ui.typedValue.slice(0, -1);
        } else {
          const pos = ui.typedValue.length;
          const expectedChar = w.word[pos];
          if (expectedChar && expectedChar >= "A" && expectedChar <= "Z" && k.toLowerCase() === expectedChar.toLowerCase()) {
            ui.typedValue += expectedChar;
          } else {
            ui.typedValue += k;
          }
        }
        ui.roundStatus = "playing";
        ui.feedbackMsg = "";
        renderAll();
      });
    });
  }

  function renderBeeSlotsOnly() {
    const w = getCurrentWord();
    const box = document.getElementById("letterSlotsBox");
    if (!box) return;
    box.innerHTML = w.word
      .split("")
      .map((targetChar, idx) => {
        const typedChar = ui.typedValue[idx] || "";
        const isSpace = targetChar === " ";
        const isCap = targetChar >= "A" && targetChar <= "Z";
        let cls = "letter-slot";
        if (isSpace) cls += " space-slot";
        if (idx === ui.typedValue.length) cls += " active-cursor";
        if (typedChar) cls += " filled";
        return `
          <div class="${cls}">
            ${isCap ? `<span class="cap-indicator">CAP</span>` : ""}
            <span>${isSpace ? (typedChar === " " ? "␣" : "SPACE") : typedChar}</span>
          </div>
        `;
      })
      .join("");
  }

  function verifyBeeAnswer() {
    const w = getCurrentWord();
    const cleaned = ui.typedValue.trim();
    if (!cleaned) {
      speakEnglish(w.word, 0.88);
      return;
    }

    const exactMatch = cleaned === w.word;
    const caseInsensitiveMatch = cleaned.toLowerCase() === w.word.toLowerCase();
    const pdfTypoMatch = w.pdfTypo && cleaned.toLowerCase() === w.pdfTypo.toLowerCase();

    if (exactMatch || caseInsensitiveMatch || pdfTypoMatch) {
      ui.roundStatus = "correct";
      ui.typedValue = w.word;
      sfxCorrect();
      launchConfetti();
      const clearedMistake = recordWordSuccess(w.id, 15);

      let extraNote = "";
      if (clearedMistake) {
        extraNote += ` <br><small>🌟 <strong>¡Superaste esta palabra difícil 2 veces y salió de tu lista de errores!</strong></small>`;
      }
      if (!exactMatch && caseInsensitiveMatch && hasCapitalLetter(w.word)) {
        extraNote += ` <br><small>💡 ¡Recuerda decir <strong>"Capital ${w.word[0]}"</strong> al deletrearla en voz alta!</small>`;
      } else if (pdfTypoMatch && !caseInsensitiveMatch) {
        extraNote += ` <br><small>📄 Escribiste la versión impresa del PDF (<em>${w.pdfTypo}</em>). En inglés correcto es <strong>${w.word}</strong>.</small>`;
      }

      ui.feedbackMsg = `🎉 ¡Increíble! <strong>${w.word}</strong> (se pronuncia <em>/${w.pron}/</em>) — ¡Ganaste +15 🍯 Gotas de Miel!${extraNote}`;
      speakEnglish(w.word, 0.9);
      renderAll();
    } else {
      ui.roundStatus = "wrong";
      ui.showTrick = true;
      sfxWrong();
      registerMistake(w.id);
      ui.feedbackMsg = `🐝 ¡Casi! La forma correcta es <strong>${w.word}</strong> (se pronuncia <em>/${w.pron}/</em>). Se guardó en <strong>🔄 Mis Palabras Erróneas</strong> y volverá a aparecer más adelante para que la domines.`;
      speakEnglish(w.word, 0.72);
      renderAll();
    }
  }

  // ============================================================================
  // MODO 2: PANAL REVUELTO (ARMA LA PALABRA CON FICHAS)
  // ============================================================================
  function renderScrambleMode(stage) {
    const w = getCurrentWord();
    const total = ui.currentWordList.length;
    const progressPct = Math.round(((ui.currentIndex + 1) / total) * 100);

    const slotsHtml = w.word
      .split("")
      .map((targetChar, idx) => {
        const placed = ui.placedTiles[idx];
        const isSpace = targetChar === " ";
        const isCap = targetChar >= "A" && targetChar <= "Z";
        let cls = "letter-slot";
        if (isSpace) cls += " space-slot";
        if (placed) cls += " filled";
        if (ui.roundStatus === "correct") cls += " correct";
        if (ui.roundStatus === "wrong") cls += " wrong";

        return `
          <div class="${cls}" data-placed-idx="${idx}" style="cursor:${placed ? "pointer" : "default"};" title="${placed ? "Clic para quitar ficha" : ""}">
            ${isCap ? `<span class="cap-indicator">CAP</span>` : ""}
            <span>${placed ? (placed.char === " " ? "␣" : placed.char) : isSpace ? "SPACE" : ""}</span>
          </div>
        `;
      })
      .join("");

    const poolHtml = ui.scrambleTiles
      .map((tile, idx) => {
        const isSpace = tile.char === " ";
        return `
          <button
            type="button"
            class="honey-tile ${isSpace ? "space-tile" : ""}"
            data-tile-idx="${idx}"
            ${tile.used ? "disabled" : ""}
          >
            ${isSpace ? "␣ SPACE" : tile.char}
          </button>
        `;
      })
      .join("");

    stage.innerHTML = `
      <div class="arena-card">
        <div class="arena-top-bar">
          <span class="word-number-badge">🍯 Panal Revuelto · Palabra #${w.id}</span>
          <div class="progress-strip">
            <div class="progress-fill" style="width:${progressPct}%"></div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn-3d btn-slate btn-sm" id="btnScramblePrev">⬅️</button>
            <button class="btn-3d btn-slate btn-sm" id="btnScrambleNext">➡️</button>
          </div>
        </div>

        <div class="clue-stage">
          <div class="emoji-hero" id="btnScrambleEmoji">${w.emoji}</div>
          <div class="spanish-meaning">${w.es}</div>
          <div class="pron-badge" id="btnScramblePronBadge">
            🔊 Se pronuncia: <span class="pron-phonetic">/${w.pron || w.word}/</span>
          </div>
          <div class="special-tags">${getSpecialTagsHtml(w)}</div>
          <div class="audio-controls-row">
            <button class="btn-3d btn-honey" id="btnScrambleSpeak">🔊 Escuchar Pronunciación</button>
            <button class="btn-3d btn-sky" id="btnScrambleSlow">🐢 Lento</button>
            <button class="btn-3d btn-purple" id="btnScrambleSpell">🔤 Oír Deletreo</button>
            <button class="btn-3d btn-slate" id="btnScrambleReset">🔄 Revolver Fichas</button>
          </div>
          <div class="trick-bubble" style="margin-top:12px;">💡 <strong>Pista:</strong> ${w.trick}</div>
        </div>

        <p style="text-align:center; font-weight:800; color:#475569; font-size:0.92rem;">
          👇 Toca las fichas de miel en orden (o presiona las letras en tu teclado) para armar la palabra:
        </p>

        <div class="letter-slots-container" id="scrambleSlots">
          ${slotsHtml}
        </div>

        <div class="tile-pool" id="scramblePool">
          ${poolHtml}
        </div>

        ${
          ui.feedbackMsg
            ? `<div class="feedback-banner ${ui.roundStatus === "correct" ? "success" : "error"}">
                <div>${ui.feedbackMsg}</div>
                <button class="btn-3d btn-honey btn-sm" id="btnScrambleNextBanner">Siguiente Palabra ➡️</button>
              </div>`
            : ""
        }
      </div>
    `;

    document.getElementById("btnScrambleSpeak").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("btnScrambleEmoji").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("btnScramblePronBadge").addEventListener("click", () => speakEnglish(w.word, 0.88));
    document.getElementById("btnScrambleSlow").addEventListener("click", () => speakEnglish(w.word, 0.52));
    document.getElementById("btnScrambleSpell").addEventListener("click", () => speakSpellingStepByStep(w));
    document.getElementById("btnScramblePrev").addEventListener("click", () => goWordDelta(-1));
    document.getElementById("btnScrambleNext").addEventListener("click", () => goWordDelta(1));
    document.getElementById("btnScrambleReset").addEventListener("click", () => {
      sfxClick();
      prepareCurrentWord();
      renderAll();
    });

    const nextBanner = document.getElementById("btnScrambleNextBanner");
    if (nextBanner) nextBanner.addEventListener("click", () => goWordDelta(1));

    stage.querySelectorAll("[data-tile-idx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tIdx = parseInt(btn.getAttribute("data-tile-idx"), 10);
        pickScrambleTile(tIdx);
      });
    });

    stage.querySelectorAll("[data-placed-idx]").forEach(slot => {
      slot.addEventListener("click", () => {
        const pIdx = parseInt(slot.getAttribute("data-placed-idx"), 10);
        if (ui.placedTiles[pIdx]) {
          sfxClick();
          const removed = ui.placedTiles.splice(pIdx, 1)[0];
          const orig = ui.scrambleTiles.find(t => t.id === removed.id);
          if (orig) orig.used = false;
          ui.roundStatus = "playing";
          ui.feedbackMsg = "";
          renderAll();
        }
      });
    });
  }

  function pickScrambleTile(tileIdx) {
    const tile = ui.scrambleTiles[tileIdx];
    if (!tile || tile.used) return;
    sfxTilePop();
    tile.used = true;
    ui.placedTiles.push(tile);

    const w = getCurrentWord();
    if (ui.placedTiles.length === w.word.length) {
      const built = ui.placedTiles.map(t => t.char).join("");
      if (built.toLowerCase() === w.word.toLowerCase()) {
        ui.roundStatus = "correct";
        sfxCorrect();
        launchConfetti();
        const cleared = recordWordSuccess(w.id, 12);
        ui.feedbackMsg = `🍯 ¡Panal completado! <strong>${w.word}</strong> (se pronuncia <em>/${w.pron}/</em>) (+12 🍯)${
          cleared ? " · 🌟 ¡Palabra superada de tu lista de errores!" : ""
        }`;
        speakEnglish(w.word, 0.9);
      } else {
        ui.roundStatus = "wrong";
        sfxWrong();
        registerMistake(w.id);
        ui.feedbackMsg = `🐝 ¡Ups! Algunas fichas quedaron en otro orden. Se guardó en tus palabras por repetir. Toca una casilla para corregirla o presiona "Revolver Fichas".`;
      }
    }
    renderAll();
  }

  // ============================================================================
  // MODO 3: ESCENARIO ORAL (SIMULADOR DE CONCURSO + MICRÓFONO EN VIVO)
  // ============================================================================
  function renderOralMode(stage) {
    const w = getCurrentWord();

    const letterBoxesHtml = w.word
      .split("")
      .map((ch, idx) => {
        const isSpace = ch === " ";
        const isCap = ch >= "A" && ch <= "Z";
        const guide = window.ENGLISH_ALPHABET_GUIDE[ch.toLowerCase()] || { name: ch };
        const isActive = ui.oralActiveCharIdx === idx || ui.oralSpokenIndices.includes(idx);

        return `
          <div class="oral-letter-box ${isActive ? "spoken" : ""}" data-oral-char-idx="${idx}" title="Toca para escuchar esta letra en inglés">
            <div class="big-char">
              ${ui.oralHideLetters && !isActive ? "❓" : isSpace ? "␣" : ch}
            </div>
            <div class="eng-sound">
              ${
                ui.oralHideLetters && !isActive
                  ? "Toca para oír"
                  : isSpace
                  ? '"space"'
                  : isCap
                  ? `"Capital ${guide.name}"`
                  : `"${guide.name}"`
              }
            </div>
          </div>
        `;
      })
      .join("");

    stage.innerHTML = `
      <div class="arena-card">
        <div class="arena-top-bar">
          <span class="word-number-badge">🎤 Escenario Real Spelling Bee · Palabra #${w.id}</span>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn-3d btn-slate btn-sm" id="btnToggleHideOral">
              ${ui.oralHideLetters ? "👁️ Mostrar Letras" : "🙈 Modo Examen (Ocultar Letras)"}
            </button>
            <button class="btn-3d btn-slate btn-sm" id="btnOralPrev">⬅️ Anterior</button>
            <button class="btn-3d btn-slate btn-sm" id="btnOralNext">Siguiente ➡️</button>
          </div>
        </div>

        <div class="clue-stage" style="margin-bottom:12px;">
          <div class="emoji-hero" id="btnOralEmoji">${w.emoji}</div>
          <div class="spanish-meaning">${w.es}</div>
          <div class="pron-badge" id="btnOralPronBadge">
            🔊 Se pronuncia: <span class="pron-phonetic">/${w.pron || w.word}/</span>
          </div>
          <div class="special-tags">${getSpecialTagsHtml(w)}</div>

          <div class="audio-controls-row">
            <button class="btn-3d btn-honey" id="btnOralWord">
              🔊 1. Escuchar Pronunciación
            </button>
            <button class="btn-3d btn-purple" id="btnOralStepByStep">
              🔤 2. Escuchar Deletreo Oficial Paso a Paso
            </button>
            <button class="btn-3d btn-sky" id="btnOralSentence">
              💬 "Can you use it in a sentence?"
            </button>
          </div>

          ${getMicCheckerHtml(w, true)}
        </div>

        <div class="oral-protocol-steps">
          <div class="protocol-card current-step">
            <h4>PASO 1: Di la palabra</h4>
            <p>Repite fuerte: <br><strong>"${w.word}"</strong> <em>(/${w.pron}/)</em></p>
          </div>
          <div class="protocol-card current-step">
            <h4>PASO 2: Deletrea en inglés</h4>
            <p>Usa el botón <strong>🔤 Deletrear en Micrófono</strong> o toca cada tarjeta abajo</p>
          </div>
          <div class="protocol-card current-step">
            <h4>PASO 3: Cierra con la palabra</h4>
            <p>Vuelve a decir: <br><strong>"${w.word}"</strong> <em>(/${w.pron}/)</em></p>
          </div>
        </div>

        <div class="oral-letter-cards">
          ${letterBoxesHtml}
        </div>

        <div class="trick-bubble" style="margin: 0 auto 18px; text-align:center;">
          💡 <strong>Tip de Campeón:</strong> ${w.trick}
          ${w.pdfNote ? `<br><span style="color:#B91C1C;">📄 ${w.pdfNote}</span>` : ""}
        </div>

        <div style="display:flex; justify-content:center; gap:14px; flex-wrap:wrap;">
          <button class="btn-3d btn-emerald" id="btnOralSuccess">
            🏆 ¡Lo deletreé en voz alta sin errores! (+15 🍯)
          </button>
          <button class="btn-3d btn-pink" id="btnOralRepeat">
            🔄 Me equivoqué (Guardar para repetir)
          </button>
        </div>

        ${
          ui.feedbackMsg
            ? `<div class="feedback-banner success" style="margin-top:16px;">
                <div>${ui.feedbackMsg}</div>
                <button class="btn-3d btn-honey btn-sm" id="btnOralBannerNext">Siguiente Palabra ➡️</button>
              </div>`
            : ""
        }
      </div>
    `;

    document.getElementById("btnOralWord").addEventListener("click", () => speakEnglish(w.word, 0.86));
    document.getElementById("btnOralEmoji").addEventListener("click", () => speakEnglish(w.word, 0.86));
    document.getElementById("btnOralPronBadge").addEventListener("click", () => speakEnglish(w.word, 0.86));
    document.getElementById("btnOralSentence").addEventListener("click", () => speakEnglish(w.sentence, 0.86));
    document.getElementById("btnOralPrev").addEventListener("click", () => goWordDelta(-1));
    document.getElementById("btnOralNext").addEventListener("click", () => goWordDelta(1));

    const btnMicPron = document.getElementById("btnMicPronounceWord");
    if (btnMicPron) {
      btnMicPron.addEventListener("click", () => startPronunciationCheck(w));
    }

    const btnMicSpell = document.getElementById("btnMicSpellLetters");
    if (btnMicSpell) {
      btnMicSpell.addEventListener("click", () => startOralSpellingMic(w));
    }

    document.getElementById("btnToggleHideOral").addEventListener("click", () => {
      sfxClick();
      ui.oralHideLetters = !ui.oralHideLetters;
      ui.oralSpokenIndices = [];
      renderAll();
    });

    document.getElementById("btnOralStepByStep").addEventListener("click", () => {
      ui.oralSpokenIndices = [];
      speakSpellingStepByStep(w, activeIdx => {
        ui.oralActiveCharIdx = activeIdx;
        if (activeIdx >= 0 && !ui.oralSpokenIndices.includes(activeIdx)) {
          ui.oralSpokenIndices.push(activeIdx);
        }
        renderAll();
      });
    });

    stage.querySelectorAll("[data-oral-char-idx]").forEach(box => {
      box.addEventListener("click", () => {
        const idx = parseInt(box.getAttribute("data-oral-char-idx"), 10);
        if (!ui.oralSpokenIndices.includes(idx)) {
          ui.oralSpokenIndices.push(idx);
        }
        speakSingleLetter(w.word[idx]);
        renderAll();
      });
    });

    document.getElementById("btnOralSuccess").addEventListener("click", () => {
      sfxCorrect();
      launchConfetti();
      state.oralCount += 1;
      const cleared = recordWordSuccess(w.id, 15);
      ui.feedbackMsg = `🎤 ¡Bravísimo! Deletreaste <strong>${w.word}</strong> como todo un campeón (+15 🍯)${
        cleared ? " · 🌟 ¡Salió de tu lista de errores!" : ""
      }`;
      renderAll();
    });

    document.getElementById("btnOralRepeat").addEventListener("click", () => {
      sfxWrong();
      registerMistake(w.id);
      ui.oralSpokenIndices = [];
      ui.feedbackMsg = `🔄 Guardada en <strong>Mis Palabras Erróneas</strong> para volver a practicarla. ¡Escucha el deletreo paso a paso!`;
      speakSpellingStepByStep(w, activeIdx => {
        ui.oralActiveCharIdx = activeIdx;
        if (activeIdx >= 0) ui.oralSpokenIndices.push(activeIdx);
        renderAll();
      });
    });

    const btnBannerNext = document.getElementById("btnOralBannerNext");
    if (btnBannerNext) btnBannerNext.addEventListener("click", () => goWordDelta(1));
  }

  // ============================================================================
  // MODO 4: RETO RELÁMPAGO 60 SEGUNDOS
  // ============================================================================
  function generateBlitzQuestion() {
    const pool = ui.currentWordList.length >= 4 ? ui.currentWordList : window.SPELLING_WORDS;
    const correctWordObj = pool[Math.floor(Math.random() * pool.length)];
    const correct = correctWordObj.word;

    const distractors = new Set();
    const variations = [
      correct.replace(/ll/i, "l"),
      correct.replace(/ss/i, "s"),
      correct.replace(/mm/i, "m"),
      correct.replace(/nn/i, "n"),
      correct.replace(/oo/i, "o"),
      correct.replace(/ee/i, "e"),
      correct.replace(/ii/i, "i"),
      correct.replace(/ck/i, "k"),
      correct.replace(/ph/i, "f"),
      correct.replace(/th/i, "t"),
      correct.replace(/sh/i, "ch"),
      correct.replace(/tion/i, "cion"),
      correct.replace(/y$/, "i"),
      correct.replace(/e$/, ""),
      correct + "e",
      correct.length > 4 ? correct.slice(0, 2) + correct[2] + correct.slice(2) : correct + "s",
      correct.replace(/a/i, "e"),
      correct.replace(/e/i, "i"),
      correct.replace(/i/i, "y")
    ];

    for (const v of variations) {
      if (v && v.toLowerCase() !== correct.toLowerCase() && v.length >= 2) {
        distractors.add(v);
      }
      if (distractors.size >= 3) break;
    }

    while (distractors.size < 3) {
      const randOther = pool[Math.floor(Math.random() * pool.length)].word;
      if (randOther.toLowerCase() !== correct.toLowerCase()) {
        distractors.add(randOther);
      } else {
        distractors.add(correct + "s");
      }
    }

    const options = [correct, ...Array.from(distractors).slice(0, 3)].sort(() => Math.random() - 0.5);
    return {
      wordObj: correctWordObj,
      options,
      answered: null
    };
  }

  function startBlitzGame() {
    stopBlitzTimer();
    ui.blitzRunning = true;
    ui.blitzTimeLeft = 60;
    ui.blitzScore = 0;
    ui.blitzQuestion = generateBlitzQuestion();
    speakEnglish(ui.blitzQuestion.wordObj.word, 0.9);
    renderAll();

    ui.blitzTimerId = setInterval(() => {
      ui.blitzTimeLeft -= 1;
      const timerEl = document.getElementById("blitzTimerVal");
      if (timerEl) timerEl.textContent = ui.blitzTimeLeft + "s";
      if (ui.blitzTimeLeft <= 0) {
        stopBlitzTimer();
        ui.blitzRunning = false;
        if (ui.blitzScore > state.bestBlitzScore) {
          state.bestBlitzScore = ui.blitzScore;
        }
        checkMedals();
        saveState();
        sfxMedal();
        launchConfetti();
        renderAll();
      }
    }, 1000);
  }

  function stopBlitzTimer() {
    if (ui.blitzTimerId) {
      clearInterval(ui.blitzTimerId);
      ui.blitzTimerId = null;
    }
  }

  function renderBlitzMode(stage) {
    if (!ui.blitzRunning) {
      stage.innerHTML = `
        <div class="arena-card" style="text-align:center; padding:40px 20px;">
          <div style="font-size:4.2rem; margin-bottom:10px;">⚡🐝⚡</div>
          <h2 style="font-size:2rem; font-weight:900; color:#1E1B4B; margin-bottom:8px;">
            Reto Relámpago de 60 Segundos
          </h2>
          <p style="font-size:1.08rem; color:#475569; font-weight:700; max-width:560px; margin:0 auto 22px;">
            ¡Pon a prueba tus reflejos! Escucha la pronunciación en inglés, mira su dibujo y atrapa la opción escrita correctamente. Las que falles se guardarán automáticamente para repasarlas.
          </p>
          ${
            ui.blitzScore > 0
              ? `<div class="feedback-banner success" style="max-width:460px; margin:0 auto 22px; justify-content:center;">
                  🎉 ¡Terminaste con <strong>${ui.blitzScore} aciertos</strong>! (Récord: ${state.bestBlitzScore})
                </div>`
              : `<p style="font-weight:900; color:#D97706; margin-bottom:20px;">🏆 Tu Récord Actual: ${state.bestBlitzScore} palabras</p>`
          }
          <button class="btn-3d btn-honey" id="btnStartBlitz" style="font-size:1.25rem; padding:16px 32px;">
            🚀 ¡Iniciar Reto de 60 Segundos!
          </button>
        </div>
      `;
      document.getElementById("btnStartBlitz").addEventListener("click", startBlitzGame);
      return;
    }

    const q = ui.blitzQuestion;
    const w = q.wordObj;

    stage.innerHTML = `
      <div class="arena-card">
        <div class="blitz-hud">
          <div class="blitz-metric" style="background:#EF4444;">
            ⏱️ Tiempo: <span id="blitzTimerVal">${ui.blitzTimeLeft}s</span>
          </div>
          <div class="blitz-metric" style="background:#10B981;">
            🎯 Aciertos: <span>${ui.blitzScore}</span>
          </div>
          <div class="blitz-metric" style="background:#F59E0B; color:#1E1B4B;">
            🏆 Récord: <span>${Math.max(state.bestBlitzScore, ui.blitzScore)}</span>
          </div>
        </div>

        <div class="clue-stage" style="margin-bottom:10px;">
          <div class="emoji-hero" id="btnBlitzSpeak">${w.emoji}</div>
          <div class="spanish-meaning">${w.es} <small style="color:#64748B;">(#${w.id})</small></div>
          <div class="pron-badge" id="btnBlitzPron">
            🔊 Suena: <span class="pron-phonetic">/${w.pron || w.word}/</span>
          </div>
          <button class="btn-3d btn-honey btn-sm" id="btnBlitzAudio" style="margin-top:4px;">
            🔊 Volver a Escuchar
          </button>
        </div>

        <p style="text-align:center; font-weight:900; color:#1E1B4B; font-size:1.1rem;">
          ¿Cuál de estas 4 opciones está escrita correctamente en inglés?
        </p>

        <div class="blitz-options-grid">
          ${q.options
            .map(opt => {
              let cls = "blitz-option-btn";
              if (q.answered) {
                if (opt === w.word) cls += " correct-choice";
                else if (opt === q.answered) cls += " wrong-choice";
              }
              return `<button class="${cls}" data-blitz-opt="${opt.replace(/"/g, "&quot;")}">${opt}</button>`;
            })
            .join("")}
        </div>
      </div>
    `;

    document.getElementById("btnBlitzSpeak").addEventListener("click", () => speakEnglish(w.word, 0.9));
    document.getElementById("btnBlitzPron").addEventListener("click", () => speakEnglish(w.word, 0.9));
    document.getElementById("btnBlitzAudio").addEventListener("click", () => speakEnglish(w.word, 0.9));

    stage.querySelectorAll("[data-blitz-opt]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (q.answered) return;
        const chosen = btn.getAttribute("data-blitz-opt");
        q.answered = chosen;
        if (chosen === w.word) {
          sfxCorrect();
          ui.blitzScore += 1;
          recordWordSuccess(w.id, 5);
        } else {
          sfxWrong();
          registerMistake(w.id);
        }
        renderAll();
        setTimeout(() => {
          if (!ui.blitzRunning) return;
          ui.blitzQuestion = generateBlitzQuestion();
          speakEnglish(ui.blitzQuestion.wordObj.word, 0.92);
          renderAll();
        }, 550);
      });
    });
  }

  // ============================================================================
  // MODO 5: EXPLORADOR DE TARJETAS + ABECEDARIO SONORO EN INGLÉS
  // ============================================================================
  function renderExplorerMode(stage) {
    const query = ui.searchQuery.trim().toLowerCase();
    const mistakeIds = getMistakeWordIds();
    const list = ui.currentWordList.filter(w => {
      if (!query) return true;
      return (
        w.word.toLowerCase().includes(query) ||
        w.es.toLowerCase().includes(query) ||
        (w.pron && w.pron.toLowerCase().includes(query)) ||
        String(w.id) === query
      );
    });

    const alphaHtml = Object.keys(window.ENGLISH_ALPHABET_GUIDE)
      .filter(k => k !== " ")
      .map(letter => {
        const g = window.ENGLISH_ALPHABET_GUIDE[letter];
        return `
          <div class="alpha-card" data-alpha="${letter}" title="${g.tip}">
            <strong>${letter.toUpperCase()} ${letter}</strong>
            <span>"${g.name}"</span>
          </div>
        `;
      })
      .join("");

    const cardsHtml = list
      .map(w => {
        const isMastered = state.masteredIds.includes(w.id);
        const isStarred = mistakeIds.includes(w.id);
        return `
          <div class="word-card ${isMastered ? "mastered" : ""}">
            <div>
              <div class="word-card-header">
                <span class="word-card-num">#${w.id}</span>
                <div style="display:flex; gap:6px; align-items:center;">
                  ${isMastered ? `<span title="Dominada">✅</span>` : ""}
                  <button class="star-fav-btn ${isStarred ? "starred" : ""}" data-card-star="${w.id}" style="padding:3px 8px; font-size:0.78rem;">
                    ${isStarred ? "🔄 Repetir" : "☆"}
                  </button>
                </div>
              </div>

              <div class="word-card-main">
                <div class="word-card-emoji" data-card-speak="${w.id}" style="cursor:pointer;" title="Escuchar pronunciación">${w.emoji}</div>
                <div>
                  <div class="word-card-en">${w.word}</div>
                  <div class="word-card-es">${w.es}</div>
                  <div style="margin-top:4px; font-size:0.84rem; font-weight:900; color:#1E40AF; cursor:pointer;" data-card-speak="${w.id}">
                    🔊 Suena: <span style="background:#FEF3C7; color:#B45309; padding:1px 7px; border-radius:8px;">/${w.pron || w.word}/</span>
                  </div>
                </div>
              </div>

              <div class="special-tags" style="justify-content:flex-start; margin-bottom:8px;">
                ${getSpecialTagsHtml(w)}
              </div>

              <div class="word-card-phonetics">
                ${getPhoneticBreakdownHtml(w.word)}
              </div>

              <p style="font-size:0.8rem; color:#065F46; background:#ECFDF5; padding:6px 10px; border-radius:10px; font-weight:800; margin-top:6px;">
                💡 ${w.trick}
              </p>
            </div>

            <div style="display:flex; gap:6px; margin-top:12px; flex-wrap:wrap;">
              <button class="btn-3d btn-honey btn-sm" data-card-speak="${w.id}" style="flex:1;" title="Escuchar velocidad normal">
                🔊 Normal
              </button>
              <button class="btn-3d btn-sky btn-sm" data-card-slow="${w.id}" title="Escuchar lento">
                🐢 Lento
              </button>
              <button class="btn-3d btn-purple btn-sm" data-card-spell="${w.id}" style="flex:1;" title="Escuchar deletreo letra por letra">
                🔤 Deletrear
              </button>
              <button class="btn-3d btn-emerald btn-sm" data-card-practice="${w.id}" title="Ir a practicar esta palabra">
                🎯 Jugar
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    stage.innerHTML = `
      <div class="alphabet-drawer">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="font-size:1.15rem; font-weight:900; color:#1E1B4B;">
              🔤 Abecedario Sonoro en Inglés (Toca cualquier letra para escuchar cómo se llama en inglés)
            </h3>
            <p style="font-size:0.86rem; font-weight:800; color:#1E40AF;">
              ⚠️ ¡Cuidado con las gemelas tramposas!: <strong>A (ei) / E (i) / I (ai)</strong> · <strong>G (yi) / J (yei)</strong> · <strong>B (bi) / V (vi)</strong>
            </p>
          </div>
          <button class="btn-3d btn-sky btn-sm" id="btnToggleAlphaGrid">
            ${ui.showAlphabetGuide ? "🔼 Ocultar Abecedario" : "🔽 Mostrar Abecedario (A-Z)"}
          </button>
        </div>
        ${ui.showAlphabetGuide ? `<div class="alphabet-grid">${alphaHtml}</div>` : ""}
      </div>

      <div class="explorer-toolbar">
        <input
          type="text"
          id="explorerSearchInput"
          class="search-input"
          placeholder="🔍 Buscar por palabra en inglés, significado en español o número (#1 a #200)..."
          value="${ui.searchQuery.replace(/"/g, "&quot;")}"
        />
      </div>

      <div class="words-grid">
        ${cardsHtml || `<p style="font-weight:800; padding:20px;">No se encontraron palabras con esa búsqueda.</p>`}
      </div>
    `;

    const btnToggleAlpha = document.getElementById("btnToggleAlphaGrid");
    if (btnToggleAlpha) {
      btnToggleAlpha.addEventListener("click", () => {
        sfxClick();
        ui.showAlphabetGuide = !ui.showAlphabetGuide;
        renderAll();
      });
    }

    stage.querySelectorAll("[data-alpha]").forEach(card => {
      card.addEventListener("click", () => {
        const letter = card.getAttribute("data-alpha");
        speakSingleLetter(letter);
      });
    });

    const searchInput = document.getElementById("explorerSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", e => {
        ui.searchQuery = e.target.value;
        renderExplorerMode(stage);
        const newSearch = document.getElementById("explorerSearchInput");
        if (newSearch) {
          newSearch.focus();
          newSearch.setSelectionRange(newSearch.value.length, newSearch.value.length);
        }
      });
    }

    stage.querySelectorAll("[data-card-speak]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-card-speak"), 10);
        const wObj = window.SPELLING_WORDS.find(x => x.id === id);
        if (wObj) speakEnglish(wObj.word, 0.88);
      });
    });

    stage.querySelectorAll("[data-card-slow]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-card-slow"), 10);
        const wObj = window.SPELLING_WORDS.find(x => x.id === id);
        if (wObj) speakEnglish(wObj.word, 0.52);
      });
    });

    stage.querySelectorAll("[data-card-spell]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-card-spell"), 10);
        const wObj = window.SPELLING_WORDS.find(x => x.id === id);
        if (wObj) speakSpellingStepByStep(wObj);
      });
    });

    stage.querySelectorAll("[data-card-star]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-card-star"), 10);
        toggleStarWord(id);
      });
    });

    stage.querySelectorAll("[data-card-practice]").forEach(btn => {
      btn.addEventListener("click", () => {
        sfxClick();
        const id = parseInt(btn.getAttribute("data-card-practice"), 10);
        const idxInCurrent = ui.currentWordList.findIndex(x => x.id === id);
        if (idxInCurrent >= 0) {
          ui.currentIndex = idxInCurrent;
        } else {
          ui.filterType = "all";
          ui.currentWordList = window.SPELLING_WORDS.slice();
          ui.currentIndex = ui.currentWordList.findIndex(x => x.id === id);
        }
        ui.mode = "bee";
        prepareCurrentWord();
        renderAll();
        const wObj = getCurrentWord();
        speakEnglish(wObj.word, 0.88);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  // ============================================================================
  // NAVEGACIÓN ENTRE PALABRAS Y MODOS
  // ============================================================================
  function goWordDelta(delta) {
    sfxClick();
    const len = ui.currentWordList.length;
    if (!len) return;
    ui.currentIndex = (ui.currentIndex + delta + len) % len;
    prepareCurrentWord();
    renderAll();
    const w = getCurrentWord();
    if (state.autoSpeak && (ui.mode === "bee" || ui.mode === "scramble" || ui.mode === "oral")) {
      speakEnglish(w.word, 0.88);
    }
  }

  function setMode(newMode) {
    sfxClick();
    stopBlitzTimer();
    stopMicRecognition();
    ui.blitzRunning = false;
    ui.mode = newMode;
    prepareCurrentWord();
    renderAll();
  }

  // ============================================================================
  // MODAL DE BASE DE DATOS DE CLIENTES / ALUMNOS Y REPORTES DE AVANCE
  // ============================================================================
  const CLIENT_AVATARS = ["🐝", "🦁", "🦄", "🚀", "🦖", "🦊", "🐼", "👑", "⚡", "🦋"];

  async function openClientsModal() {
    sfxClick();
    const modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) return;

    // Refrescar desde el servidor SQLite si está en línea
    try {
      const resp = await fetch("/api/clients");
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && Array.isArray(data.clients)) {
          dbOnline = true;
          clientsCache = data.clients;
        }
      }
    } catch (e) {
      dbOnline = false;
    }

    let selectedNewAvatar = "🐝";

    const renderModalContent = () => {
      const clientsHtml = clientsCache
        .map(c => {
          const isActive = c.id === state.activeClientId;
          const masteredCount = Array.isArray(c.masteredIds) ? c.masteredIds.length : 0;
          const pct = Math.round((masteredCount / 200) * 100);
          const mistakeKeys = Object.keys(c.mistakesByWord || {}).filter(
            k => c.mistakesByWord[k] > 0
          );

          return `
            <div class="client-row-card ${isActive ? "active-client" : ""}">
              <div class="client-avatar-circle">${c.avatar || "🐝"}</div>
              <div style="flex:1; min-width:180px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <strong style="font-size:1.08rem; font-weight:900; color:#1E1B4B;">
                    ${escapeHtml(c.name)}
                  </strong>
                  ${
                    isActive
                      ? `<span style="background:#10B981; color:#FFF; font-size:0.72rem; font-weight:900; padding:2px 8px; border-radius:999px;">ACTIVO AHORA</span>`
                      : ""
                  }
                  <span style="font-size:0.78rem; font-weight:800; color:#64748B;">
                    ${c.age || 9} años · ${escapeHtml(c.grade || "Primaria")}
                    ${c.parentName ? ` · Tutor: ${escapeHtml(c.parentName)}` : ""}
                  </span>
                </div>

                <div style="margin-top:6px; display:flex; gap:10px; flex-wrap:wrap; font-size:0.82rem; font-weight:800; color:#334155;">
                  <span>✅ Dominadas: <strong>${masteredCount}/200 (${pct}%)</strong></span>
                  <span>🍯 Miel: <strong>${c.honey || 0}</strong></span>
                  <span>🔥 Mejor Racha: <strong>${c.bestStreak || 0}</strong></span>
                  <span style="color:${mistakeKeys.length > 0 ? "#E11D48" : "#059669"};">
                    🎯 Errores por reforzar: <strong>${mistakeKeys.length}</strong>
                  </span>
                </div>

                <div style="margin-top:6px; background:#E2E8F0; height:8px; border-radius:999px; overflow:hidden;">
                  <div style="width:${pct}%; height:100%; background:linear-gradient(90deg,#10B981,#F59E0B);"></div>
                </div>
              </div>

              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                ${
                  !isActive
                    ? `<button class="btn-3d btn-emerald btn-sm" data-select-client="${c.id}">
                        ✅ Elegir Alumno
                      </button>`
                    : ""
                }
                <button class="btn-3d btn-sky btn-sm" data-report-client="${c.id}" title="Ver historial y palabras con error">
                  📊 Reporte
                </button>
                ${
                  clientsCache.length > 1
                    ? `<button class="btn-3d btn-slate btn-sm" data-delete-client="${c.id}" title="Eliminar cliente">
                        🗑️
                      </button>`
                    : ""
                }
              </div>
            </div>
          `;
        })
        .join("");

      const avatarButtonsHtml = CLIENT_AVATARS.map(
        av => `
          <button type="button" class="avatar-option-btn ${
            av === selectedNewAvatar ? "selected" : ""
          }" data-pick-avatar="${av}">
            ${av}
          </button>
        `
      ).join("");

      modalRoot.innerHTML = `
        <div class="modal-backdrop" id="clientsModalBackdrop">
          <div class="modal-card" style="max-width:780px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
              <div>
                <h2 style="font-size:1.45rem; font-weight:900; color:#1E1B4B;">
                  👥 Base de Datos de Clientes / Alumnos (${clientsCache.length})
                </h2>
                <div style="font-size:0.8rem; font-weight:800; color:${
                  dbOnline ? "#059669" : "#D97706"
                };">
                  ${
                    dbOnline
                      ? "🟢 Conectado a Base de Datos Local SQLite (database/buzzybee_clientes.sqlite)"
                      : "🟠 Modo Nube / Memoria Local del Navegador Activa"
                  }
                </div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <a href="/api/export.csv" download="reporte_clientes_buzzybee.csv" class="btn-3d btn-emerald btn-sm" style="text-decoration:none;">
                  📥 Descargar Excel (CSV)
                </a>
                <button class="btn-3d btn-slate btn-sm" id="btnCloseClientsModal">✖ Cerrar</button>
              </div>
            </div>

            <div class="clients-list-grid">
              ${clientsHtml}
            </div>

            <!-- Formulario para dar de alta nuevo cliente / alumno -->
            <div style="margin-top:16px; background:#F8FAFC; border:2px dashed #94A3B8; border-radius:18px; padding:14px;">
              <h3 style="font-size:1.05rem; font-weight:900; color:#1E1B4B; margin-bottom:8px;">
                ➕ Registrar Nuevo Cliente / Alumno
              </h3>

              <div class="avatar-picker-row" id="avatarPickerRow">
                ${avatarButtonsHtml}
              </div>

              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; margin-bottom:10px;">
                <input type="text" id="newClientName" class="search-input" placeholder="Nombre del niño(a) *" />
                <input type="number" id="newClientAge" class="search-input" placeholder="Edad (ej. 9)" value="9" min="4" max="18" />
                <input type="text" id="newClientGrade" class="search-input" placeholder="Grado (ej. 4° Primaria)" value="4° Primaria" />
                <input type="text" id="newClientParent" class="search-input" placeholder="Nombre de Mamá/Papá o Tutor" />
              </div>

              <div style="display:flex; justify-content:flex-end;">
                <button class="btn-3d btn-honey btn-sm" id="btnCreateNewClient">
                  ➕ Guardar Nuevo Alumno y Empezar
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      const close = () => {
        modalRoot.innerHTML = "";
      };
      document.getElementById("btnCloseClientsModal").addEventListener("click", close);
      document.getElementById("clientsModalBackdrop").addEventListener("click", e => {
        if (e.target.id === "clientsModalBackdrop") close();
      });

      // Selector de avatar
      modalRoot.querySelectorAll("[data-pick-avatar]").forEach(btn => {
        btn.addEventListener("click", () => {
          sfxClick();
          selectedNewAvatar = btn.getAttribute("data-pick-avatar");
          renderModalContent();
        });
      });

      // Seleccionar un cliente existente
      modalRoot.querySelectorAll("[data-select-client]").forEach(btn => {
        btn.addEventListener("click", () => {
          sfxClick();
          const cid = Number(btn.getAttribute("data-select-client"));
          const found = clientsCache.find(c => c.id === cid);
          if (found) {
            applyClientObjectToState(found);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            prepareCurrentWord();
            renderAll();
            renderModalContent();
          }
        });
      });

      // Ver reporte detallado de un cliente
      modalRoot.querySelectorAll("[data-report-client]").forEach(btn => {
        btn.addEventListener("click", () => {
          const cid = Number(btn.getAttribute("data-report-client"));
          openClientDetailModal(cid);
        });
      });

      // Eliminar un cliente
      modalRoot.querySelectorAll("[data-delete-client]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const cid = Number(btn.getAttribute("data-delete-client"));
          const target = clientsCache.find(c => c.id === cid);
          if (!target) return;
          if (!confirm(`¿Seguro que deseas eliminar el perfil de "${target.name}"?`)) return;

          try {
            await fetch(`/api/clients/${cid}`, { method: "DELETE" });
          } catch (e) {}

          clientsCache = clientsCache.filter(c => c.id !== cid);
          localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clientsCache));
          if (state.activeClientId === cid && clientsCache.length > 0) {
            applyClientObjectToState(clientsCache[0]);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            renderAll();
          }
          renderModalContent();
        });
      });

      // Crear nuevo cliente
      document.getElementById("btnCreateNewClient").addEventListener("click", async () => {
        const nameEl = document.getElementById("newClientName");
        const ageEl = document.getElementById("newClientAge");
        const gradeEl = document.getElementById("newClientGrade");
        const parentEl = document.getElementById("newClientParent");

        const name = (nameEl.value || "").trim();
        if (!name) {
          alert("Por favor escribe el nombre del niño(a) o cliente.");
          nameEl.focus();
          return;
        }

        const payload = {
          name,
          avatar: selectedNewAvatar,
          age: Number(ageEl.value) || 9,
          grade: (gradeEl.value || "4° Primaria").trim(),
          parentName: (parentEl.value || "").trim()
        };

        let createdClient = null;
        try {
          const resp = await fetch("/api/clients", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          if (resp.ok) {
            const data = await resp.json();
            if (data && data.ok && data.client) {
              createdClient = data.client;
              dbOnline = true;
            }
          }
        } catch (e) {}

        if (!createdClient) {
          createdClient = {
            id: Date.now(),
            name: payload.name,
            avatar: payload.avatar,
            age: payload.age,
            grade: payload.grade,
            parentName: payload.parentName,
            honey: 0,
            streak: 0,
            bestStreak: 0,
            bestBlitzScore: 0,
            oralCount: 0,
            masteredIds: [],
            trickyIds: [],
            mistakesByWord: {},
            recoveryStreak: {},
            medals: [],
            updatedAt: new Date().toLocaleString()
          };
        }

        clientsCache.push(createdClient);
        localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(clientsCache));
        applyClientObjectToState(createdClient);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        sfxCorrect();
        prepareCurrentWord();
        renderAll();
        renderModalContent();
      });
    };

    renderModalContent();
  }

  async function openClientDetailModal(clientId) {
    sfxClick();
    const modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) return;

    let client = clientsCache.find(c => c.id === clientId);
    let logs = [];

    try {
      const resp = await fetch(`/api/clients/${clientId}`);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && data.client) {
          client = data.client;
          logs = Array.isArray(data.logs) ? data.logs : [];
        }
      }
    } catch (e) {}

    if (!client) return;

    const mistakeEntries = Object.entries(client.mistakesByWord || {})
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);

    const mistakesHtml = mistakeEntries.length
      ? mistakeEntries
          .map(([wid, count]) => {
            const wObj = window.SPELLING_WORDS.find(x => x.id === Number(wid));
            if (!wObj) return "";
            return `
              <span style="background:#FFE4E6; border:2px solid #FB7185; color:#9F1239; font-weight:900; font-size:0.84rem; padding:5px 10px; border-radius:12px; display:inline-flex; align-items:center; gap:6px;">
                #${wObj.id} ${escapeHtml(wObj.word)} (${escapeHtml(wObj.es)})
                <strong style="background:#E11D48; color:#FFF; border-radius:999px; padding:1px 7px; font-size:0.74rem;">${count}x</strong>
              </span>
            `;
          })
          .join("")
      : `<div style="color:#059669; font-weight:800; font-size:0.9rem;">🎉 ¡Sin errores pendientes! Este alumno lleva todas sus palabras al día.</div>`;

    const logsHtml = logs.length
      ? logs
          .slice(0, 20)
          .map(
            l => `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-bottom:1px solid #E2E8F0; font-size:0.82rem; font-weight:800;">
              <span>
                ${l.result === "correct" ? "✅" : "❌"}
                <strong>${escapeHtml(l.word)}</strong>
                <span style="color:#64748B;">(Modo: ${escapeHtml(l.mode)})</span>
                ${l.pron_score ? ` · 🎙️ Pronunciación: ${l.pron_score}%` : ""}
              </span>
              <span style="color:#64748B; font-size:0.75rem;">${escapeHtml(l.created_at || "")}</span>
            </div>
          `
          )
          .join("")
      : `<div style="padding:10px; color:#64748B; font-weight:700; font-size:0.85rem;">Aún no hay jugadas registradas en la bitácora para este alumno.</div>`;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="clientDetailBackdrop">
        <div class="modal-card" style="max-width:700px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h2 style="font-size:1.35rem; font-weight:900; color:#1E1B4B;">
              ${client.avatar || "🐝"} Reporte Clínico de Avance: ${escapeHtml(client.name)}
            </h2>
            <button class="btn-3d btn-slate btn-sm" id="btnBackToClients">⬅ Volver a Clientes</button>
          </div>

          <div style="background:#FFFBEB; border:2px solid #F59E0B; border-radius:16px; padding:12px; display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:10px; text-align:center; margin-bottom:14px;">
            <div>
              <div style="font-size:0.75rem; font-weight:800; color:#92400E;">DOMINADAS</div>
              <div style="font-size:1.3rem; font-weight:900; color:#1E1B4B;">${(client.masteredIds || []).length}/200</div>
            </div>
            <div>
              <div style="font-size:0.75rem; font-weight:800; color:#92400E;">AVANCE TOTAL</div>
              <div style="font-size:1.3rem; font-weight:900; color:#059669;">${Math.round(((client.masteredIds || []).length / 200) * 100)}%</div>
            </div>
            <div>
              <div style="font-size:0.75rem; font-weight:800; color:#92400E;">GOTAS DE MIEL</div>
              <div style="font-size:1.3rem; font-weight:900; color:#D97706;">🍯 ${client.honey || 0}</div>
            </div>
            <div>
              <div style="font-size:0.75rem; font-weight:800; color:#92400E;">MEJOR RACHA</div>
              <div style="font-size:1.3rem; font-weight:900; color:#E11D48;">🔥 ${client.bestStreak || 0}</div>
            </div>
          </div>

          <h3 style="font-size:1rem; font-weight:900; color:#1E1B4B; margin-bottom:8px;">
            🎯 Palabras con Errores Detectados (Para Repaso Dirigido):
          </h3>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:16px; background:#FFF1F2; border:2px solid #FECDD3; border-radius:14px; padding:12px;">
            ${mistakesHtml}
          </div>

          <h3 style="font-size:1rem; font-weight:900; color:#1E1B4B; margin-bottom:8px;">
            🕒 Últimas 20 Actividades Registradas en Base de Datos:
          </h3>
          <div style="max-height:200px; overflow-y:auto; background:#F8FAFC; border:2px solid #CBD5E1; border-radius:14px;">
            ${logsHtml}
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnBackToClients").addEventListener("click", openClientsModal);
    document.getElementById("clientDetailBackdrop").addEventListener("click", e => {
      if (e.target.id === "clientDetailBackdrop") openClientsModal();
    });
  }

  // ============================================================================
  // MODAL DE CÓDIGO QR PARA CELULAR O TABLET
  // ============================================================================
  function openQrModal() {
    sfxClick();
    const modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) return;

    const wifiUrl = "https://xicoteo.github.io/spelling-bee-200/";
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="qrModalBackdrop">
        <div class="modal-card" style="text-align:center; max-width:480px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h2 style="font-size:1.4rem; font-weight:900; color:#1E1B4B;">
              📱 Escanea para Jugar en Celular o Tablet
            </h2>
            <button class="btn-3d btn-slate btn-sm" id="btnCloseQrModal">✖</button>
          </div>

          <p style="font-size:0.92rem; font-weight:700; color:#475569; margin-bottom:14px;">
            Escanea este código QR con la cámara de cualquier celular, iPad o tablet:
          </p>

          <div style="background:#FFFFFF; border:4px solid #F59E0B; border-radius:24px; padding:16px; display:inline-block; box-shadow:0 6px 0 #D97706; margin-bottom:14px;">
            <img src="qr_buzzybee.png" alt="Código QR BuzzyBee Academy" style="width:240px; height:240px; display:block;" />
          </div>

          <div style="background:#FEF3C7; border:2px solid #F59E0B; border-radius:14px; padding:10px 14px; font-weight:900; font-size:0.95rem; color:#1E1B4B; margin-bottom:16px; word-break:break-all;">
            🌐 ${wifiUrl}
          </div>

          <button class="btn-3d btn-honey btn-sm" id="btnCloseQrModal2">
            ¡Listo! 🐝
          </button>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = "";
    };
    document.getElementById("btnCloseQrModal").addEventListener("click", close);
    document.getElementById("btnCloseQrModal2").addEventListener("click", close);
    document.getElementById("qrModalBackdrop").addEventListener("click", e => {
      if (e.target.id === "qrModalBackdrop") close();
    });
  }

  // ============================================================================
  // MODAL DE CONFIGURACIÓN DE VOZ EN INGLÉS
  // ============================================================================
  function openVoiceSettingsModal() {
    sfxClick();
    const modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) return;

    const voiceOptionsHtml = englishVoicesList.length
      ? englishVoicesList
          .map(
            v =>
              `<option value="${v.voiceURI.replace(/"/g, "&quot;")}" ${
                selectedEnglishVoice && selectedEnglishVoice.voiceURI === v.voiceURI ? "selected" : ""
              }>${v.name} (${v.lang})</option>`
          )
          .join("")
      : `<option value="">(Usando Voz Cloud Nativa US porque tu Windows no tiene voces locales en inglés)</option>`;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="voiceModalBackdrop">
        <div class="modal-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <h2 style="font-size:1.45rem; font-weight:900; color:#1E1B4B;">
              🎙️ Configuración de Voz y Micrófono
            </h2>
            <button class="btn-3d btn-slate btn-sm" id="btnCloseVoiceModal">✖ Cerrar</button>
          </div>

          <p style="font-size:0.92rem; font-weight:700; color:#475569; margin-bottom:16px;">
            La app combina <strong>Grabaciones Reales de Diccionario (US)</strong>, <strong>Voz Nativa Cloud US</strong> y <strong>Reconocimiento de Voz por Micrófono</strong> para revisar si el niño pronuncia correctamente.
          </p>

          <div style="margin-bottom:16px;">
            <label style="display:block; font-weight:900; color:#1E1B4B; margin-bottom:6px;">
              1. Motor de Pronunciación Preferido:
            </label>
            <select id="selectVoiceEngine" class="search-input" style="width:100%;">
              <option value="auto" ${state.voiceEngine === "auto" ? "selected" : ""}>
                🌟 Automático Inteligente (Diccionario Humano + Voz Nativa US)
              </option>
              <option value="cloud" ${state.voiceEngine === "cloud" ? "selected" : ""}>
                ☁️ Voz Google US English (Online)
              </option>
              <option value="local" ${state.voiceEngine === "local" ? "selected" : ""}>
                💻 Voz Local instalada en Windows/Mac
              </option>
            </select>
          </div>

          <div style="margin-bottom:16px;">
            <label style="display:block; font-weight:900; color:#1E1B4B; margin-bottom:6px;">
              2. Voz en Inglés del Navegador (${englishVoicesList.length} detectadas):
            </label>
            <select id="selectBrowserVoice" class="search-input" style="width:100%;">
              ${voiceOptionsHtml}
            </select>
          </div>

          <div style="margin-bottom:18px; display:flex; align-items:center; gap:10px;">
            <input type="checkbox" id="chkAutoSpeakModal" ${state.autoSpeak ? "checked" : ""} style="width:20px; height:20px;" />
            <label for="chkAutoSpeakModal" style="font-weight:800; color:#1E1B4B; cursor:pointer;">
              🔊 Pronunciar automáticamente cada palabra al avanzar
            </label>
          </div>

          <div style="background:#EFF6FF; border:2px solid #93C5FD; border-radius:16px; padding:14px; display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
            <button class="btn-3d btn-honey btn-sm" id="btnTestWordAudio">
              🔊 Probar Palabra ("waterskiing")
            </button>
            <button class="btn-3d btn-purple btn-sm" id="btnTestSpellAudio">
              🔤 Probar Deletreo ("Wednesday")
            </button>
          </div>

          <div style="margin-top:20px; text-align:right;">
            <button class="btn-3d btn-emerald btn-sm" id="btnSaveVoiceModal">
              ✅ Listo
            </button>
          </div>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = "";
      renderFilterBar();
    };

    document.getElementById("btnCloseVoiceModal").addEventListener("click", close);
    document.getElementById("btnSaveVoiceModal").addEventListener("click", close);
    document.getElementById("voiceModalBackdrop").addEventListener("click", e => {
      if (e.target.id === "voiceModalBackdrop") close();
    });

    document.getElementById("selectVoiceEngine").addEventListener("change", e => {
      state.voiceEngine = e.target.value;
      saveState();
    });

    document.getElementById("selectBrowserVoice").addEventListener("change", e => {
      state.preferredVoiceURI = e.target.value;
      selectedEnglishVoice = englishVoicesList.find(v => v.voiceURI === state.preferredVoiceURI) || selectedEnglishVoice;
      saveState();
    });

    document.getElementById("chkAutoSpeakModal").addEventListener("change", e => {
      state.autoSpeak = e.target.checked;
      saveState();
    });

    document.getElementById("btnTestWordAudio").addEventListener("click", () => {
      speakEnglish("waterskiing", 0.88);
    });

    document.getElementById("btnTestSpellAudio").addEventListener("click", () => {
      const wed = window.SPELLING_WORDS.find(w => w.id === 187) || { word: "Wednesday" };
      speakSpellingStepByStep(wed);
    });
  }

  // ============================================================================
  // MODAL DE MEDALLAS Y PROGRESO DEL JUGADOR
  // ============================================================================
  function openMedalsModal() {
    sfxClick();
    const rank = getCurrentRank();
    const modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) return;

    const medalsHtml = MEDALS.map(m => {
      const unlocked = state.medals.includes(m.id);
      return `
        <div class="medal-item ${unlocked ? "unlocked" : ""}">
          <div class="medal-icon">${m.icon}</div>
          <strong>${m.title}</strong>
          <span>${m.desc}</span>
        </div>
      `;
    }).join("");

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="modalBackdrop">
        <div class="modal-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <h2 style="font-size:1.5rem; font-weight:900; color:#1E1B4B;">
              👑 Salón de Trofeos y Progreso
            </h2>
            <button class="btn-3d btn-slate btn-sm" id="btnCloseModal">✖ Cerrar</button>
          </div>

          <div style="background:#FFFBEB; border:2px solid #F59E0B; border-radius:18px; padding:16px; display:flex; align-items:center; gap:16px; flex-wrap:wrap;">
            <div style="font-size:3.2rem;">${rank.icon}</div>
            <div style="flex:1;">
              <div style="font-weight:900; font-size:1.2rem; color:#1E1B4B;">Rango: ${rank.title}</div>
              <div style="font-weight:800; font-size:0.9rem; color:#92400E;">
                🍯 ${state.honey} Gotas de Miel · 🔥 Mejor Racha: ${state.bestStreak} · ✅ ${state.masteredIds.length}/200 Palabras Dominadas
              </div>
            </div>
          </div>

          <h3 style="margin-top:18px; font-size:1.1rem; font-weight:900; color:#1E1B4B;">
            🏅 Tus Medallas (${state.medals.length}/${MEDALS.length})
          </h3>
          <div class="medals-grid">
            ${medalsHtml}
          </div>

          <div style="margin-top:22px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <button class="btn-3d btn-slate btn-sm" id="btnResetProgress">
              🗑️ Reiniciar Progreso desde Cero
            </button>
            <button class="btn-3d btn-honey btn-sm" id="btnCloseModal2">
              ¡Seguir Jugando! 🚀
            </button>
          </div>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = "";
    };
    document.getElementById("btnCloseModal").addEventListener("click", close);
    document.getElementById("btnCloseModal2").addEventListener("click", close);
    document.getElementById("modalBackdrop").addEventListener("click", e => {
      if (e.target.id === "modalBackdrop") close();
    });
    document.getElementById("btnResetProgress").addEventListener("click", () => {
      if (confirm("¿Seguro que quieres reiniciar tus puntos y medallas a cero?")) {
        localStorage.removeItem(STORAGE_KEY);
        location.reload();
      }
    });
  }

  // ============================================================================
  // RENDER PRINCIPAL
  // ============================================================================
  function renderAll() {
    updateTopHud();

    document.querySelectorAll("[data-mode-tab]").forEach(tab => {
      const m = tab.getAttribute("data-mode-tab");
      tab.classList.toggle("active", m === ui.mode);
    });

    renderFilterBar();

    const stage = document.getElementById("gameStage");
    if (!stage) return;

    if (ui.mode === "bee") {
      renderBeeMode(stage);
    } else if (ui.mode === "scramble") {
      renderScrambleMode(stage);
    } else if (ui.mode === "oral") {
      renderOralMode(stage);
    } else if (ui.mode === "blitz") {
      renderBlitzMode(stage);
    } else if (ui.mode === "explorer") {
      renderExplorerMode(stage);
    }
  }

  // ============================================================================
  // SOPORTE DE TECLADO FÍSICO EN MODO PANAL REVUELTO
  // ============================================================================
  window.addEventListener("keydown", e => {
    if (ui.mode !== "scramble") return;
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      if (ui.placedTiles.length > 0) {
        sfxClick();
        const removed = ui.placedTiles.pop();
        const orig = ui.scrambleTiles.find(t => t.id === removed.id);
        if (orig) orig.used = false;
        ui.roundStatus = "playing";
        ui.feedbackMsg = "";
        renderAll();
      }
      return;
    }

    if (e.key.length === 1) {
      const idx = ui.scrambleTiles.findIndex(
        t => !t.used && t.char.toLowerCase() === e.key.toLowerCase()
      );
      if (idx >= 0) {
        e.preventDefault();
        pickScrambleTile(idx);
      }
    }
  });

  // ============================================================================
  // INICIALIZACIÓN
  // ============================================================================
  window.addEventListener("DOMContentLoaded", () => {
    loadState();
    initVoices();
    initDatabaseClients();

    document.querySelectorAll("[data-mode-tab]").forEach(tab => {
      tab.addEventListener("click", () => {
        setMode(tab.getAttribute("data-mode-tab"));
      });
    });

    const btnClients = document.getElementById("btnOpenClientsModal");
    if (btnClients) {
      btnClients.addEventListener("click", openClientsModal);
    }

    const btnSound = document.getElementById("btnToggleSound");
    if (btnSound) {
      btnSound.addEventListener("click", () => {
        state.soundEnabled = !state.soundEnabled;
        saveState();
      });
    }

    const btnVoice = document.getElementById("btnOpenVoiceSettings");
    if (btnVoice) {
      btnVoice.addEventListener("click", openVoiceSettingsModal);
    }

    const btnQr = document.getElementById("btnOpenQrModal");
    if (btnQr) {
      btnQr.addEventListener("click", openQrModal);
    }

    const btnMedals = document.getElementById("btnOpenMedals");
    if (btnMedals) {
      btnMedals.addEventListener("click", openMedalsModal);
    }

    const hudRank = document.getElementById("hudRankPill");
    if (hudRank) {
      hudRank.addEventListener("click", openMedalsModal);
    }

    const hudMistakes = document.getElementById("hudMistakesPill");
    if (hudMistakes) {
      hudMistakes.addEventListener("click", () => {
        sfxClick();
        applyFilter("mistakes");
      });
    }

    applyFilter("all");
  });
})();
