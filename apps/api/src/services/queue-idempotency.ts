import type { PrismaClient } from "@prisma/client";
import type { QueueEvent } from "./queue.js";

export interface QueueEventInbox {
  has(eventId: string): Promise<boolean>;
  mark(event: QueueEvent): Promise<void>;
}

export function withQueueEventIdempotency(
  inbox: QueueEventInbox,
  handler: (event: QueueEvent) => Promise<void>
): (event: QueueEvent) => Promise<void> {
  return async (event) => {
    if (await inbox.has(event.eventId)) return;
    await handler(event);
    await inbox.mark(event);
  };
}

export function createPrismaQueueEventInbox(
  prisma: Pick<PrismaClient, "processedQueueEvent">
): QueueEventInbox {
  return {
    has: async (eventId) => Boolean(await prisma.processedQueueEvent.findUnique({
      where: { eventId },
      select: { eventId: true }
    })),
    mark: async (event) => {
      try {
        await prisma.processedQueueEvent.create({
          data: {
            eventId: event.eventId,
            eventType: event.eventType,
            aggregateId: event.aggregateId
          }
        });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return;
        throw error;
      }
    }
  };
}
