import { Client, Databases, ID, Query } from "node-appwrite";
import dotenv from "dotenv";


dotenv.config();

export interface AppwriteConfig {
  endpoint: string;
  projectId: string;
  apiKey: string;
  databaseId: string;
  collections: {
    workspaces: string;
    customers: string;
    events: string;
    referrals: string;
  };
}

export const loadConfig = (): AppwriteConfig => {
  const {
    APPWRITE_ENDPOINT,
    APPWRITE_PROJECT_ID,
    APPWRITE_API_KEY,
    APPWRITE_DATABASE_ID,
    APPWRITE_COLLECTION_WORKSPACES,
    APPWRITE_COLLECTION_CUSTOMERS,
    APPWRITE_COLLECTION_EVENTS,
    APPWRITE_COLLECTION_REFERRALS
  } = process.env;

  if (
    !APPWRITE_ENDPOINT ||
    !APPWRITE_PROJECT_ID ||
    !APPWRITE_API_KEY ||
    !APPWRITE_DATABASE_ID ||
    !APPWRITE_COLLECTION_WORKSPACES ||
    !APPWRITE_COLLECTION_CUSTOMERS ||
    !APPWRITE_COLLECTION_EVENTS ||
    !APPWRITE_COLLECTION_REFERRALS
  ) {
    throw new Error("Missing required Appwrite environment variables");
  }

  return {
    endpoint: APPWRITE_ENDPOINT,
    projectId: APPWRITE_PROJECT_ID,
    apiKey: APPWRITE_API_KEY,
    databaseId: APPWRITE_DATABASE_ID,
    collections: {
      workspaces: APPWRITE_COLLECTION_WORKSPACES,
      customers: APPWRITE_COLLECTION_CUSTOMERS,
      events: APPWRITE_COLLECTION_EVENTS,
      referrals: APPWRITE_COLLECTION_REFERRALS
    }
  };
};

export const createAppwriteClient = () => {
  const config = loadConfig();

  const client = new Client();
  client.setEndpoint(config.endpoint);
  client.setProject(config.projectId);
  client.setKey(config.apiKey);

  const databases = new Databases(client);

  return {
    client,
    databases,
    config,
    ID,
    Query
  };
};
