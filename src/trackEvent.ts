import { createAppwriteClient } from "./appwriteClient";

export type EventType = "referral.created" | string;

export interface TrackEventInput {
  workspaceId: string;
  type: EventType;
  payload: Record<string, unknown>;
  idempotencyKey: string;
}

export interface TrackedEventResult {
  eventId: string;
  created: boolean;
  referralId?: string;
}

const { databases, config, ID, Query } = createAppwriteClient();

export const trackEvent = async ({
  workspaceId,
  type,
  payload,
  idempotencyKey
}: TrackEventInput): Promise<TrackedEventResult> => {
 
  try {
    const payloadJson = JSON.stringify(payload);

    const eventDoc = await databases.createDocument(
      config.databaseId,
      config.collections.events,
      ID.unique(),
      {
        workspaceId,
        type,
        payload: payloadJson,
        idempotencyKey
      }
    );

    let referralId: string | undefined;

    if (type === "referral.created") {
      const referralPayloadJson = payloadJson;
      const referralDoc = await databases.createDocument(
        config.databaseId,
        config.collections.referrals,
        ID.unique(),
        {
          workspaceId,
          eventId: eventDoc.$id,
          payload: referralPayloadJson
        }
      );
      referralId = referralDoc.$id;
    }

    return {
      eventId: eventDoc.$id,
      created: true,
      referralId
    };
  } catch (error: any) {
    
    const code = error?.code ?? error?.response?.code;

    if (code === 409) {
      const existing = await databases.listDocuments(
        config.databaseId,
        config.collections.events,
        [
          Query.equal("workspaceId", workspaceId),
          Query.equal("idempotencyKey", idempotencyKey)
        ]
      );

      const eventDoc = existing.documents[0];

      return {
        eventId: eventDoc.$id,
        created: false
      };
    }

    throw error;
  }
};

