const { BlobServiceClient } = require("@azure/storage-blob");

const CONTAINER_NAME = "binschedule";
const BLOB_NAME = "schedule.json";
const ALLOWED_BINS = new Set(["green", "blue", "grey", "brown", "purple"]);

const DEFAULT_SCHEDULE = {
  village: "Carmunnock",
  postcode: "G76",
  updatedAt: null,
  updatedBy: null,
  collections: [
    { date: "2026-12-06", bins: ["brown", "green"], note: "" },
    { date: "2026-12-13", bins: ["grey"], note: "" },
    { date: "2026-12-20", bins: ["brown"], note: "" },
    { date: "2026-12-24", bins: ["purple"], note: "Thursday collection" },
    { date: "2026-12-27", bins: ["green", "blue"], note: "" }
  ]
};

function getClientPrincipal(req) {
  const header = req.headers && req.headers["x-ms-client-principal"];
  if (!header) return null;
  try {
    const decoded = Buffer.from(header, "base64").toString("utf8");
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

function isAdmin(principal) {
  if (!principal || !Array.isArray(principal.userRoles)) return false;
  return principal.userRoles.map((r) => String(r).toLowerCase()).includes("admin");
}

function normalizeCollections(rawList) {
  if (!Array.isArray(rawList)) {
    throw new Error("Payload must include a 'collections' array.");
  }

  const byDate = new Map();

  for (const item of rawList) {
    if (!item || typeof item !== "object") {
      throw new Error("Each collection item must be an object.");
    }

    const dateStr = String(item.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new Error(`Invalid date '${dateStr}'. Use YYYY-MM-DD.`);
    }

    const parsedDate = new Date(`${dateStr}T12:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateStr) {
      throw new Error(`Calendar date '${dateStr}' does not exist.`);
    }

    if (!Array.isArray(item.bins)) {
      throw new Error(`Entry for ${dateStr} must have a 'bins' array.`);
    }

    const cleanBins = [...new Set(
      item.bins
        .map((b) => String(b || "").trim().toLowerCase())
        .filter((b) => ALLOWED_BINS.has(b))
    )];

    const noteStr = typeof item.note === "string" ? item.note.trim().slice(0, 160) : "";

    byDate.set(dateStr, {
      date: dateStr,
      bins: cleanBins,
      note: noteStr
    });
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function getBlockBlobClient(connStr) {
  const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
  const containerClient = blobServiceClient.getContainerClient(CONTAINER_NAME);
  await containerClient.createIfNotExists();
  return containerClient.getBlockBlobClient(BLOB_NAME);
}

async function readStoredSchedule(connStr) {
  const blobClient = await getBlockBlobClient(connStr);
  const exists = await blobClient.exists();
  if (!exists) {
    return { ...DEFAULT_SCHEDULE };
  }

  const downloadResponse = await blobClient.download();
  const chunks = [];
  for await (const chunk of downloadResponse.readableStreamBody) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const rawJson = Buffer.concat(chunks).toString("utf8");
  const parsed = JSON.parse(rawJson);

  return {
    village: parsed.village || "Carmunnock",
    postcode: parsed.postcode || "G76",
    updatedAt: parsed.updatedAt || null,
    updatedBy: parsed.updatedBy || null,
    collections: Array.isArray(parsed.collections) ? parsed.collections : []
  };
}

async function writeStoredSchedule(connStr, payload) {
  const blobClient = await getBlockBlobClient(connStr);
  const body = JSON.stringify(payload, null, 2);
  await blobClient.upload(body, Buffer.byteLength(body), {
    blobHTTPHeaders: { blobContentType: "application/json; charset=utf-8" }
  });
}

function jsonResponse(context, status, body, extraHeaders = {}) {
  context.res = {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    },
    body
  };
}

module.exports = async function (context, req) {
  try {
    const method = (req.method || "GET").toUpperCase();
    const connStr = (process.env.SCHEDULE_STORAGE_CONNECTION || "").trim();

    if (!connStr) {
      jsonResponse(context, 500, {
        error: "Missing SCHEDULE_STORAGE_CONNECTION environment variable."
      });
      return;
    }

    if (method === "GET") {
      const schedule = await readStoredSchedule(connStr);
      jsonResponse(context, 200, schedule, {
        "Cache-Control": "no-store, no-cache, must-revalidate"
      });
      return;
    }

    if (method === "POST") {
      const principal = getClientPrincipal(req);
      if (!principal) {
        jsonResponse(context, 401, { error: "Authentication required." });
        return;
      }
      if (!isAdmin(principal)) {
        jsonResponse(context, 403, { error: "Admin role required to update schedule." });
        return;
      }

      const normalizedCollections = normalizeCollections(req.body && req.body.collections);
      const updatedPayload = {
        village: "Carmunnock",
        postcode: "G76",
        updatedAt: new Date().toISOString(),
        updatedBy: principal.userDetails || principal.userId || "admin",
        collections: normalizedCollections
      };

      await writeStoredSchedule(connStr, updatedPayload);
      jsonResponse(context, 200, updatedPayload, {
        "Cache-Control": "no-store, no-cache, must-revalidate"
      });
      return;
    }

    jsonResponse(context, 405, { error: `Method ${method} not allowed.` });
  } catch (err) {
    context.log.error("Error in /api/schedule:", err);
    jsonResponse(context, 500, {
      error: err && err.message ? err.message : "Unexpected server error in /api/schedule."
    });
  }
};