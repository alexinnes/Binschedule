const { BlobServiceClient } = require("@azure/storage-blob");

const CONTAINER_NAME = "binschedule";
const BLOB_NAME = "schedule.json";
const ALLOWED_BINS = new Set(["green", "blue", "grey", "brown", "purple"]);

const DEFAULT_SCHEDULE = {
  village: "Carmunnock",
  postcode: "G76",
  updatedAt: new Date().toISOString(),
  collections: [
    { date: "2026-12-07", bins: ["green", "blue"], note: "" },
    { date: "2026-12-14", bins: ["grey", "brown"], note: "" },
    { date: "2026-12-21", bins: ["green", "blue"], note: "" },
    { date: "2026-12-28", bins: ["grey"], note: "Holiday week · No Brown bin" },
    { date: "2027-01-04", bins: ["green", "blue"], note: "" },
    { date: "2027-01-11", bins: ["grey", "brown"], note: "" }
  ]
};

function getClientPrincipal(req) {
  const header = req.headers["x-ms-client-principal"];
  if (!header) return null;
  try {
    return JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

async function streamToString(readable) {
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function validatePayload(body) {
  if (!body || !Array.isArray(body.collections)) {
    return "Payload must contain a collections array.";
  }
  for (const item of body.collections) {
    if (!item.date || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      return `Invalid date format: ${item.date}`;
    }
    if (!Array.isArray(item.bins) || item.bins.length === 0) {
      return `Collection on ${item.date} must include at least one bin.`;
    }
    for (const bin of item.bins) {
      if (!ALLOWED_BINS.has(bin)) {
        return `Unsupported bin type: ${bin}`;
      }
    }
  }
  return null;
}

module.exports = async function (context, req) {
  const connStr = process.env.SCHEDULE_STORAGE_CONNECTION;
  if (!connStr) {
    context.res = {
      status: 500,
      headers: { "Content-Type": "application/json" },
      body: { error: "Missing SCHEDULE_STORAGE_CONNECTION setting." }
    };
    return;
  }

  const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
  const containerClient = blobServiceClient.getContainerClient(CONTAINER_NAME);
  await containerClient.createIfNotExists();
  const blockBlobClient = containerClient.getBlockBlobClient(BLOB_NAME);

  if (req.method === "GET") {
    try {
      const exists = await blockBlobClient.exists();
      if (!exists) {
        context.res = {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-cache"
          },
          body: DEFAULT_SCHEDULE
        };
        return;
      }

      const download = await blockBlobClient.download(0);
      const raw = await streamToString(download.readableStreamBody);
      context.res = {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-cache"
        },
        body: JSON.parse(raw)
      };
    } catch (err) {
      context.log.error("GET /api/schedule failed:", err);
      context.res = {
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: { error: "Failed to load schedule from storage." }
      };
    }
    return;
  }

  if (req.method === "POST") {
    const principal = getClientPrincipal(req);
    const roles = principal?.userRoles || [];
    if (!roles.includes("admin")) {
      context.res = {
        status: 403,
        headers: { "Content-Type": "application/json" },
        body: { error: "Forbidden: admin role required." }
      };
      return;
    }

    const validationError = validatePayload(req.body);
    if (validationError) {
      context.res = {
        status: 400,
        headers: { "Content-Type": "application/json" },
        body: { error: validationError }
      };
      return;
    }

    const sortedCollections = [...req.body.collections]
      .map((c) => ({
        date: c.date,
        bins: Array.from(new Set(c.bins)),
        note: typeof c.note === "string" ? c.note.trim() : ""
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const updated = {
      village: "Carmunnock",
      postcode: "G76",
      updatedAt: new Date().toISOString(),
      updatedBy: principal.userDetails || "admin",
      collections: sortedCollections
    };

    try {
      const payload = JSON.stringify(updated, null, 2);
      await blockBlobClient.upload(payload, Buffer.byteLength(payload), {
        blobHTTPHeaders: { blobContentType: "application/json" }
      });

      context.res = {
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: updated
      };
    } catch (err) {
      context.log.error("POST /api/schedule failed:", err);
      context.res = {
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: { error: "Failed to save schedule to storage." }
      };
    }
  }
};