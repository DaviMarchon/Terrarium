"use strict";

/* ============================================================
   TERRARIUM — painel de monitoramento ambiental da estufa

   Como funciona (acesso de qualquer lugar):

     ESP32  ──(envia leituras a cada ~15 s)──▶  Supabase (tabela "readings")
                                                      │
     Este site  ◀──(lê as últimas leituras)───────────┘

   O ESP32 só faz conexões de SAÍDA para a internet, então não é preciso
   mexer no roteador. O site fica hospedado (ex.: GitHub Pages) e pode ser
   aberto de qualquer lugar. Ele só LÊ: não envia comandos.

   As configurações (endereço do Supabase e chave pública) ficam no arquivo
   config.js. O passo a passo completo está no README.md.

   Organização deste arquivo:
     1. Configuração e constantes
     2. Utilitários e normalização dos dados
     3. Comunicação com a nuvem
     4. Estado e desenho da tela
     5. Leitura periódica
     6. Inicialização
============================================================ */


/* ============================================================
   1. CONFIGURAÇÃO E CONSTANTES
============================================================ */

const CONFIG = Object.assign({
    supabaseUrl: "",
    supabaseKey: "",
    deviceId: "estufa-1",
    staleAfterSec: 90     // sem leitura nova por esse tempo = "estufa sem enviar dados"
}, window.TERRARIUM_CONFIG || {});

const POLL_MS = 5000;               // intervalo de leitura normal
const POLL_ERROR_MS = 10000;        // intervalo quando o servidor não responde
const REQUEST_TIMEOUT_MS = 8000;    // tempo máximo de espera por resposta
const FAILURES_BEFORE_ERROR = 2;    // falhas seguidas até avisar "sem acesso ao servidor"
const HISTORY_SIZE = 60;            // leituras usadas no mini-gráfico

const SVG_NS = "http://www.w3.org/2000/svg";

// decimals: casas decimais exibidas | minSpan: variação mínima do mini-gráfico
// alertCode/sensor: usados no aviso de falha de leitura
const METRICS = {
    temperature:  { column: "temperature",   decimals: 1, minSpan: 2,  alertCode: "SENSOR_TEMPERATURE",   sensor: "temperatura" },
    airHumidity:  { column: "air_humidity",  decimals: 0, minSpan: 6,  alertCode: "SENSOR_AIR_HUMIDITY",  sensor: "umidade do ar" },
    soilMoisture: { column: "soil_moisture", decimals: 0, minSpan: 6,  alertCode: "SENSOR_SOIL_MOISTURE", sensor: "umidade do solo" },
    luminosity:   { column: "luminosity",    decimals: 0, minSpan: 60, alertCode: "SENSOR_LUMINOSITY",    sensor: "luminosidade" }
};

// Texto e cor da etiqueta de conexão para cada situação
const LINK_BADGES = {
    connecting:   { state: "connecting", label: "Conectando…" },
    live:         { state: "online",     label: "Ao vivo" },
    stale:        { state: "offline",    label: "Estufa sem enviar dados" },
    empty:        { state: "offline",    label: "Sem leituras ainda" },
    error:        { state: "offline",    label: "Sem acesso ao servidor" },
    unconfigured: { state: "offline",    label: "Não configurado" }
};


/* ============================================================
   2. UTILITÁRIOS E NORMALIZAÇÃO
============================================================ */

const $ = id => document.getElementById(id);

// Cria elementos sem usar innerHTML (textos vindos de fora nunca viram HTML).
function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) continue;
        if (name === "class") node.className = value;
        else node.setAttribute(name, value === true ? "" : value);
    }
    for (const child of [].concat(children)) {
        node.append(child && child.nodeType ? child : document.createTextNode(child ?? ""));
    }
    return node;
}

function icon(id) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", `#${id}`);
    svg.append(use);
    return svg;
}

function formatNumber(value, decimals) {
    return value.toLocaleString("pt-BR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
}

function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const days = Math.floor(s / 86400);
    const hours = Math.floor((s % 86400) / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    if (days > 0) return `${days} d ${hours} h`;
    if (hours > 0) return `${hours} h ${minutes} min`;
    if (minutes > 0) return `${minutes} min`;
    return `${s} s`;
}

function formatDateTime(date) {
    const sameDay = date.toDateString() === new Date().toDateString();
    return sameDay
        ? date.toLocaleTimeString("pt-BR")
        : date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// undefined = o campo não existe | null = existe, mas a leitura falhou
function toNumber(value) {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

// O Supabase devolve datas como "2026-11-30T19:12:03.123456+00:00".
// Alguns navegadores não aceitam mais de 3 casas na fração de segundo.
function parseDate(text) {
    if (!text) return null;
    const date = new Date(String(text).replace(/(\.\d{3})\d+/, "$1"));
    return Number.isNaN(date.getTime()) ? null : date;
}

class ApiError extends Error {
    constructor(message, fatal = false) {
        super(message);
        this.name = "ApiError";
        this.fatal = fatal;   // erro de configuração: não adianta tentar de novo
    }
}

function describeError(error) {
    if (error instanceof ApiError) return error.message;
    if (error && error.name === "AbortError") return "O servidor demorou demais para responder.";
    return "Sem internet ou o servidor está fora do ar.";
}

// Converte uma linha da tabela "readings" para o formato interno.
function normalizeRow(row) {
    const sensors = {};
    for (const [key, meta] of Object.entries(METRICS)) sensors[key] = toNumber(row[meta.column]);

    return {
        sensors,
        wifiRssi: toNumber(row.wifi_rssi),
        uptimeSec: toNumber(row.uptime_sec),
        at: parseDate(row.created_at)
    };
}


/* ============================================================
   3. COMUNICAÇÃO COM A NUVEM
   GET {supabaseUrl}/rest/v1/readings → últimas leituras (mais nova primeiro)
============================================================ */

function createCloudBackend(config) {
    const base = config.supabaseUrl.trim().replace(/\/+$/, "");
    const columns = ["created_at", "wifi_rssi", "uptime_sec", ...Object.values(METRICS).map(m => m.column)];
    const url = `${base}/rest/v1/readings?select=${columns.join(",")}`
        + `&device_id=eq.${encodeURIComponent(config.deviceId)}`
        + `&order=created_at.desc&limit=${HISTORY_SIZE}`;

    return {
        async readings() {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

            try {
                const response = await fetch(url, {
                    cache: "no-store",
                    signal: controller.signal,
                    // A chave pública vai só no cabeçalho "apikey".
                    headers: { apikey: config.supabaseKey.trim(), Accept: "application/json" }
                });

                if (response.status === 401 || response.status === 403) {
                    throw new ApiError(`O servidor recusou a chave (erro ${response.status}). Confira a supabaseKey no config.js e se ela é a chave PÚBLICA (publishable/anon).`, true);
                }
                if (response.status === 404) {
                    throw new ApiError("Tabela \"readings\" não encontrada. Rode o arquivo supabase.sql no SQL Editor do Supabase.", true);
                }
                if (!response.ok) throw new ApiError(`O servidor respondeu com erro ${response.status}.`);

                const rows = await response.json();
                if (!Array.isArray(rows)) throw new ApiError("Resposta inesperada do servidor.");
                return rows.map(normalizeRow);
            } finally {
                clearTimeout(timer);
            }
        }
    };
}


/* ============================================================
   4. ESTADO E DESENHO DA TELA
============================================================ */

const store = {
    link: "connecting",     // connecting | live | stale | empty | error | unconfigured
    status: null,           // leitura mais recente (formato interno)
    lastAt: null,           // Date em que o ESP32 enviou essa leitura
    errorMessage: "",
    failures: 0,
    history: { temperature: [], airHumidity: [], soilMoisture: [], luminosity: [] }
};

let api = null;
let pollTimer = null;
let loopId = 0;
let refreshing = false;
let lastAlertsSignature = "";

// Os valores na tela só são "atuais" quando a estufa está enviando dados.
const isStale = () => store.link !== "live";

/* ---------- Conexão ---------- */

function renderConnection() {
    const badge = LINK_BADGES[store.link];
    $("connection").dataset.state = badge.state;
    $("connection-status").textContent = badge.label;
}

function renderUpdate() {
    $("last-update").textContent = store.lastAt ? formatDateTime(store.lastAt) : "--:--:--";
    $("update-note").textContent = isStale() && store.lastAt ? "dados desatualizados" : "";
}

/* ---------- Alertas ---------- */

function collectAlerts() {
    const sinceLast = store.lastAt ? (Date.now() - store.lastAt.getTime()) / 1000 : 0;

    switch (store.link) {
        case "unconfigured":
            return [{
                code: "UNCONFIGURED",
                level: "danger",
                message: "O site ainda não está configurado.",
                detail: "Preencha supabaseUrl e supabaseKey no arquivo config.js (veja o passo a passo no README)."
            }];

        case "error":
            return [{
                code: "SERVER",
                level: "danger",
                message: store.status
                    ? "Sem acesso ao servidor de dados. Os valores abaixo são da última leitura recebida."
                    : "Não foi possível carregar os dados.",
                detail: store.errorMessage
            }];

        case "empty":
            return [{
                code: "EMPTY",
                level: "warning",
                message: "Nenhuma leitura recebida ainda.",
                detail: "Ligue o ESP32 e confira se ele está conectado ao Wi-Fi. As leituras aparecem aqui assim que ele enviar a primeira."
            }];

        case "stale":
            return [{
                code: "STALE",
                level: "danger",
                message: "A estufa parou de enviar dados.",
                detail: `Última leitura recebida há ${formatDuration(sinceLast)} (${formatDateTime(store.lastAt)}). `
                    + "Confira se o ESP32 está ligado e conectado ao Wi-Fi. Os valores abaixo são da última leitura."
            }];
    }

    if (store.link !== "live" || !store.status) return [];

    // Falha de leitura: o ESP32 envia vazio (null) no sensor que falhou
    const alerts = [];
    for (const meta of Object.values(METRICS)) {
        const key = Object.keys(METRICS).find(k => METRICS[k] === meta);
        if (store.status.sensors[key] === null) {
            alerts.push({
                code: meta.alertCode,
                level: "warning",
                message: `Falha na leitura do sensor de ${meta.sensor}.`
            });
        }
    }
    return alerts;
}

function renderAlerts() {
    const alerts = collectAlerts();

    // Só redesenha quando algo mudou
    const signature = JSON.stringify(alerts.map(a => [a.code, a.level, a.message, a.detail]));
    if (signature === lastAlertsSignature) return;
    lastAlertsSignature = signature;

    const container = $("alerts");
    container.replaceChildren();

    for (const alert of alerts) {
        const body = el("div", { class: "alert-body" }, [el("strong", {}, alert.message)]);
        if (alert.detail) body.append(el("small", {}, alert.detail));

        container.append(el("div", {
            class: `alert alert-${alert.level}`,
            role: alert.level === "danger" ? "alert" : undefined
        }, [icon("i-alert"), body]));
    }
}

/* ---------- Sensores ---------- */

function metricState(value) {
    if (value === undefined) return { state: "idle", text: "Sem dados" };
    if (isStale()) return { state: "stale", text: "Desatualizado" };
    if (value === null) return { state: "fault", text: "Falha no sensor" };
    return { state: "ok", text: "Lendo" };
}

function renderSpark(key) {
    const svg = $(`${key}-spark`);
    svg.replaceChildren();

    const values = store.history[key];
    if (values.length < 2) return;

    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = Math.max(high - low, METRICS[key].minSpan);
    const floor = (high + low) / 2 - span / 2;

    // O gráfico ocupa a largura toda: da leitura mais antiga (esquerda) à mais nova (direita)
    const points = values.map((value, index) => {
        const x = (index / (values.length - 1)) * 120;
        const y = 29 - ((value - floor) / span) * 26;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const line = document.createElementNS(SVG_NS, "polyline");
    line.setAttribute("points", points.join(" "));
    svg.append(line);
}

function renderMetrics() {
    for (const [key, meta] of Object.entries(METRICS)) {
        const value = store.status ? store.status.sensors[key] : undefined;
        const { state, text } = metricState(value);

        document.querySelector(`[data-metric="${key}"]`).dataset.state = state;
        $(`${key}-value`).textContent = typeof value === "number" ? formatNumber(value, meta.decimals) : "--";
        $(`${key}-state`).textContent = text;
        renderSpark(key);
    }
}

function renderSystemInfo() {
    const parts = [];
    const status = store.status;
    if (status && store.link === "live") {
        if (typeof status.wifiRssi === "number") parts.push(`Wi-Fi da estufa: ${Math.round(status.wifiRssi)} dBm`);
        if (typeof status.uptimeSec === "number") parts.push(`ESP32 ligado há ${formatDuration(status.uptimeSec)}`);
    }
    $("system-info").textContent = parts.join(" · ");
}

function render() {
    renderConnection();
    renderUpdate();
    renderAlerts();
    renderMetrics();
    renderSystemInfo();
}


/* ============================================================
   5. LEITURA PERIÓDICA
============================================================ */

function onReadings(readings) {
    store.failures = 0;
    store.errorMessage = "";

    if (readings.length === 0) {
        store.link = "empty";
        store.status = null;
        store.lastAt = null;
        for (const key of Object.keys(store.history)) store.history[key] = [];
        render();
        return;
    }

    // readings vem da mais nova para a mais antiga
    const latest = readings[0];
    store.status = latest;
    store.lastAt = latest.at;

    for (const key of Object.keys(METRICS)) {
        store.history[key] = readings
            .map(reading => reading.sensors[key])
            .filter(value => typeof value === "number")
            .reverse();
    }

    const ageSec = latest.at ? (Date.now() - latest.at.getTime()) / 1000 : Infinity;
    store.link = ageSec <= CONFIG.staleAfterSec ? "live" : "stale";
    render();
}

function onFailure(error) {
    store.failures += 1;
    store.errorMessage = describeError(error);

    // Erro de configuração aparece na hora; instabilidade passageira só depois de repetir
    if ((error instanceof ApiError && error.fatal) || store.failures >= FAILURES_BEFORE_ERROR) {
        store.link = "error";
        render();
    }
    console.warn("Falha ao ler os dados:", error);
}

async function refresh() {
    if (refreshing) return;
    refreshing = true;

    try {
        onReadings(await api.readings());
    } catch (error) {
        onFailure(error);
    } finally {
        refreshing = false;
    }
}

async function pollLoop() {
    const id = ++loopId;
    clearTimeout(pollTimer);

    await refresh();
    if (id !== loopId) return;

    pollTimer = setTimeout(pollLoop, store.link === "error" ? POLL_ERROR_MS : POLL_MS);
}


/* ============================================================
   6. INICIALIZAÇÃO
============================================================ */

function init() {
    if (!CONFIG.supabaseUrl.trim() || !CONFIG.supabaseKey.trim()) {
        store.link = "unconfigured";
        render();
        return;
    }

    api = createCloudBackend(CONFIG);
    render();
    pollLoop();

    // Pausa as leituras quando a aba fica em segundo plano e atualiza ao voltar
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            clearTimeout(pollTimer);
            loopId += 1;
        } else {
            pollLoop();
        }
    });
}

init();
