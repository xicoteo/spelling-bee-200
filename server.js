const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { DatabaseSync } = require("node:sqlite");

const PORT = 8080;
const DB_DIR = path.join(__dirname, "database");
const DB_PATH = path.join(DB_DIR, "buzzybee_clientes.sqlite");
const JSON_BACKUP_PATH = path.join(DB_DIR, "clientes_backup.json");

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// ============================================================================
// INICIALIZACIÓN DE BASE DE DATOS SQLITE
// ============================================================================
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    avatar TEXT DEFAULT '🐝',
    age INTEGER DEFAULT 9,
    grade TEXT DEFAULT '4° Primaria',
    parent_name TEXT DEFAULT '',
    honey INTEGER DEFAULT 0,
    streak INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    best_blitz_score INTEGER DEFAULT 0,
    oral_count INTEGER DEFAULT 0,
    mastered_json TEXT DEFAULT '[]',
    tricky_json TEXT DEFAULT '[]',
    mistakes_json TEXT DEFAULT '{}',
    recovery_json TEXT DEFAULT '{}',
    medals_json TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    word_id INTEGER,
    word TEXT,
    mode TEXT,
    result TEXT,
    pron_score INTEGER,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
  );
`);

// Crear un alumno inicial por defecto si la tabla está vacía
const countRow = db.prepare("SELECT COUNT(*) as total FROM clients").get();
if (!countRow || countRow.total === 0) {
  db.prepare(`
    INSERT INTO clients (name, avatar, age, grade, parent_name, tricky_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run("Campeón Principal", "🐝", 9, "4° Primaria", "Familia", JSON.stringify([140, 155, 178, 187, 192]));
}

function parseJsonSafe(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch (e) {
    return fallback;
  }
}

function formatClientRow(row) {
  if (!row) return null;
  const masteredIds = parseJsonSafe(row.mastered_json, []);
  const trickyIds = parseJsonSafe(row.tricky_json, []);
  const mistakesByWord = parseJsonSafe(row.mistakes_json, {});
  const recoveryStreak = parseJsonSafe(row.recovery_json, {});
  const medals = parseJsonSafe(row.medals_json, []);

  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar || "🐝",
    age: row.age || 9,
    grade: row.grade || "",
    parentName: row.parent_name || "",
    honey: row.honey || 0,
    streak: row.streak || 0,
    bestStreak: row.best_streak || 0,
    bestBlitzScore: row.best_blitz_score || 0,
    oralCount: row.oral_count || 0,
    masteredIds,
    trickyIds,
    mistakesByWord,
    recoveryStreak,
    medals,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function syncJsonBackup() {
  try {
    const rows = db.prepare("SELECT * FROM clients ORDER BY id ASC").all();
    const clients = rows.map(formatClientRow);
    fs.writeFileSync(JSON_BACKUP_PATH, JSON.stringify({ updatedAt: new Date().toISOString(), clients }, null, 2), "utf8");
  } catch (e) {
    console.warn("No se pudo actualizar clientes_backup.json:", e.message);
  }
}
syncJsonBackup();

// ============================================================================
// SERVIDOR HTTP + API REST DE CLIENTES
// ============================================================================
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  try {
    // 1. GET /api/clients -> Listar todos los clientes
    if (pathname === "/api/clients" && req.method === "GET") {
      const rows = db.prepare("SELECT * FROM clients ORDER BY updated_at DESC, id ASC").all();
      const clients = rows.map(formatClientRow);
      sendJson(res, 200, { ok: true, clients });
      return;
    }

    // 2. POST /api/clients -> Crear nuevo cliente/alumno
    if (pathname === "/api/clients" && req.method === "POST") {
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) {
        sendJson(res, 400, { ok: false, error: "El nombre del alumno es obligatorio." });
        return;
      }
      const avatar = String(body.avatar || "🐝").trim();
      const age = parseInt(body.age, 10) || 9;
      const grade = String(body.grade || "4° Primaria").trim();
      const parentName = String(body.parentName || "").trim();

      const info = db
        .prepare(`
          INSERT INTO clients (name, avatar, age, grade, parent_name)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(name, avatar, age, grade, parentName);

      const created = db.prepare("SELECT * FROM clients WHERE id = ?").get(info.lastInsertRowid);
      syncJsonBackup();
      sendJson(res, 201, { ok: true, client: formatClientRow(created) });
      return;
    }

    // 3. GET /api/clients/:id -> Detalle de cliente + historial de actividad
    const clientMatch = pathname.match(/^\/api\/clients\/(\d+)$/);
    if (clientMatch && req.method === "GET") {
      const clientId = parseInt(clientMatch[1], 10);
      const row = db.prepare("SELECT * FROM clients WHERE id = ?").get(clientId);
      if (!row) {
        sendJson(res, 404, { ok: false, error: "Cliente no encontrado" });
        return;
      }
      const logs = db
        .prepare("SELECT * FROM activity_logs WHERE client_id = ? ORDER BY id DESC LIMIT 40")
        .all(clientId);
      sendJson(res, 200, { ok: true, client: formatClientRow(row), logs });
      return;
    }

    // 4. DELETE /api/clients/:id -> Eliminar cliente
    if (clientMatch && req.method === "DELETE") {
      const clientId = parseInt(clientMatch[1], 10);
      const totalRow = db.prepare("SELECT COUNT(*) as total FROM clients").get();
      if (totalRow.total <= 1) {
        sendJson(res, 400, { ok: false, error: "Debe existir al menos un perfil activo en la base de datos." });
        return;
      }
      db.prepare("DELETE FROM activity_logs WHERE client_id = ?").run(clientId);
      db.prepare("DELETE FROM clients WHERE id = ?").run(clientId);
      syncJsonBackup();
      sendJson(res, 200, { ok: true });
      return;
    }

    // 5. PUT /api/clients/:id/progress -> Guardar progreso y actividad de un cliente
    const progressMatch = pathname.match(/^\/api\/clients\/(\d+)\/progress$/);
    if (progressMatch && req.method === "PUT") {
      const clientId = parseInt(progressMatch[1], 10);
      const existing = db.prepare("SELECT * FROM clients WHERE id = ?").get(clientId);
      if (!existing) {
        sendJson(res, 404, { ok: false, error: "Cliente no encontrado" });
        return;
      }

      const body = await readJsonBody(req);
      const honey = typeof body.honey === "number" ? body.honey : existing.honey;
      const streak = typeof body.streak === "number" ? body.streak : existing.streak;
      const bestStreak = typeof body.bestStreak === "number" ? body.bestStreak : existing.best_streak;
      const bestBlitzScore = typeof body.bestBlitzScore === "number" ? body.bestBlitzScore : existing.best_blitz_score;
      const oralCount = typeof body.oralCount === "number" ? body.oralCount : existing.oral_count;
      const masteredJson = Array.isArray(body.masteredIds) ? JSON.stringify(body.masteredIds) : existing.mastered_json;
      const trickyJson = Array.isArray(body.trickyIds) ? JSON.stringify(body.trickyIds) : existing.tricky_json;
      const mistakesJson = body.mistakesByWord ? JSON.stringify(body.mistakesByWord) : existing.mistakes_json;
      const recoveryJson = body.recoveryStreak ? JSON.stringify(body.recoveryStreak) : existing.recovery_json;
      const medalsJson = Array.isArray(body.medals) ? JSON.stringify(body.medals) : existing.medals_json;

      db.prepare(`
        UPDATE clients
        SET honey = ?,
            streak = ?,
            best_streak = ?,
            best_blitz_score = ?,
            oral_count = ?,
            mastered_json = ?,
            tricky_json = ?,
            mistakes_json = ?,
            recovery_json = ?,
            medals_json = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(
        honey,
        streak,
        bestStreak,
        bestBlitzScore,
        oralCount,
        masteredJson,
        trickyJson,
        mistakesJson,
        recoveryJson,
        medalsJson,
        clientId
      );

      // Si viene un evento de práctica (logEvent), guardarlo en activity_logs
      if (body.logEvent && body.logEvent.word) {
        const ev = body.logEvent;
        db.prepare(`
          INSERT INTO activity_logs (client_id, word_id, word, mode, result, pron_score)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          clientId,
          ev.wordId || null,
          String(ev.word),
          String(ev.mode || "bee"),
          String(ev.result || "correct"),
          typeof ev.pronScore === "number" ? ev.pronScore : null
        );
      }

      syncJsonBackup();
      const updated = db.prepare("SELECT * FROM clients WHERE id = ?").get(clientId);
      sendJson(res, 200, { ok: true, client: formatClientRow(updated) });
      return;
    }

    // 6. GET /api/export.csv -> Exportar tabla de clientes a Excel (CSV)
    if (pathname === "/api/export.csv" && req.method === "GET") {
      const rows = db.prepare("SELECT * FROM clients ORDER BY id ASC").all();
      const header = [
        "ID",
        "Alumno",
        "Edad",
        "Grado",
        "Padre/Contacto",
        "Gotas de Miel (XP)",
        "Palabras Dominadas (de 200)",
        "Porcentaje Avance",
        "Palabras con Error Pendientes",
        "Mejor Racha",
        "Record Reto 60s",
        "Practicas Orales",
        "Ultima Actividad"
      ];
      const csvLines = [header.join(",")];
      for (const r of rows) {
        const c = formatClientRow(r);
        const masteredCount = c.masteredIds.length;
        const pct = Math.round((masteredCount / 200) * 100) + "%";
        const errCount = Object.keys(c.mistakesByWord).filter(k => c.mistakesByWord[k] > 0).length;
        const line = [
          c.id,
          `"${c.name.replace(/"/g, '""')}"`,
          c.age,
          `"${c.grade.replace(/"/g, '""')}"`,
          `"${c.parentName.replace(/"/g, '""')}"`,
          c.honey,
          masteredCount,
          pct,
          errCount,
          c.bestStreak,
          c.bestBlitzScore,
          c.oralCount,
          `"${c.updatedAt || ""}"`
        ];
        csvLines.push(line.join(","));
      }
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="reporte_clientes_spelling_bee.csv"'
      });
      // Agregar BOM UTF-8 para que Excel abra acentos perfectamente
      res.end("\uFEFF" + csvLines.join("\r\n"));
      return;
    }
  } catch (apiErr) {
    console.error("Error en API:", apiErr);
    sendJson(res, 500, { ok: false, error: apiErr.message });
    return;
  }

  // Archivos estáticos
  const filePath = path.join(__dirname, pathname === "/" ? "index.html" : pathname);
  const ext = path.extname(filePath).toLowerCase();
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}).listen({ port: PORT, host: "::", ipv6Only: false }, () => {
  const nets = os.networkInterfaces();
  const lanIps = [];
  for (const ifaceList of Object.values(nets)) {
    for (const net of ifaceList || []) {
      if (net.family === "IPv4" && !net.internal) {
        lanIps.push(net.address);
      }
    }
  }
  console.log(`Servidor BuzzyBee + Base de Datos SQLite activo en:`);
  console.log(`  - PC Local:       http://localhost:${PORT} (IPv4/IPv6)`);
  for (const ip of lanIps) {
    console.log(`  - Red Local LAN:  http://${ip}:${PORT}`);
  }
  console.log(`  - Base de Datos:  ${DB_PATH}`);
});
