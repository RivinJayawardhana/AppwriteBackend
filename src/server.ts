import express from "express";
import bodyParser from "body-parser";
import cors from "cors";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { trackEvent } from "./trackEvent";
import { createAppwriteClient } from "./appwriteClient";

dotenv.config();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(bodyParser.json());

// Serve built frontend in production (when web/dist exists)
const webDist = path.join(process.cwd(), "web", "dist");
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
}

const { databases, config, Query } = createAppwriteClient();

app.post("/events", async (req, res) => {
  try {
    const { workspaceId, type, payload, idempotencyKey } = req.body;

    if (!workspaceId || !type || !idempotencyKey) {
      return res.status(400).json({
        error: "workspaceId, type and idempotencyKey are required"
      });
    }

    const result = await trackEvent({
      workspaceId,
      type,
      payload: payload ?? {},
      idempotencyKey
    });

    return res.status(200).json(result);
  } catch (error: any) {
    console.error("Error in POST /events", error);
    return res.status(500).json({
      error: "Internal server error",
      details: error?.message ?? "Unknown error"
    });
  }
});

app.get("/events", async (req, res) => {
  try {
    const workspaceId = req.query.workspaceId as string | undefined;
    const type = req.query.type as string | undefined;

    if (!workspaceId) {
      return res.status(400).json({
        error: "workspaceId query parameter is required"
      });
    }

    const docs = await databases.listDocuments(config.databaseId, config.collections.events, [
      Query.equal("workspaceId", workspaceId),
      ...(type ? [Query.equal("type", type)] : [])
    ]);

    return res.status(200).json({
      total: docs.total,
      events: docs.documents
    });
  } catch (error: any) {
    console.error("Error in GET /events", error);
    return res.status(500).json({
      error: "Internal server error",
      details: error?.message ?? "Unknown error"
    });
  }
});

const port = process.env.PORT || 3000;

// SPA fallback: serve index.html for non-API routes
if (fs.existsSync(webDist)) {
  app.get("*", (_req, res, next) => {
    const index = path.join(webDist, "index.html");
    if (fs.existsSync(index)) res.sendFile(index);
    else next();
  });
}

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

