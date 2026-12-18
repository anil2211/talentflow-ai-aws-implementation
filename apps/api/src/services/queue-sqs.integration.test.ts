import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  ChangeMessageVisibilityCommand,
  CreateQueueCommand,
  DeleteQueueCommand,
  GetQueueAttributesCommand,
  ReceiveMessageCommand,
  SendMessageCommand,
  SQSClient
} from "@aws-sdk/client-sqs";

const endpoint = process.env.SQS_TEST_ENDPOINT_URL;

test("SQS redrives an unacknowledged poison message into its configured DLQ", { skip: !endpoint }, async () => {
  const client = new SQSClient({
    endpoint,
    region: process.env.AWS_REGION ?? "us-east-1",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test"
    }
  });
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  let sourceUrl: string | undefined;
  let dlqUrl: string | undefined;

  try {
    const deadLetter = await client.send(new CreateQueueCommand({ QueueName: `talentflow-dlq-${suffix}` }));
    dlqUrl = deadLetter.QueueUrl;
    assert.ok(dlqUrl);

    const attributes = await client.send(new GetQueueAttributesCommand({
      QueueUrl: dlqUrl,
      AttributeNames: ["QueueArn"]
    }));
    const dlqArn = attributes.Attributes?.QueueArn;
    assert.ok(dlqArn);

    const source = await client.send(new CreateQueueCommand({
      QueueName: `talentflow-source-${suffix}`,
      Attributes: {
        VisibilityTimeout: "1",
        RedrivePolicy: JSON.stringify({ deadLetterTargetArn: dlqArn, maxReceiveCount: "1" })
      }
    }));
    sourceUrl = source.QueueUrl;
    assert.ok(sourceUrl);

    await client.send(new SendMessageCommand({ QueueUrl: sourceUrl, MessageBody: "poison-message" }));

    let movedToDlq = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const sourceMessages = await client.send(new ReceiveMessageCommand({
        QueueUrl: sourceUrl,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: 0,
        VisibilityTimeout: 1
      }));
      const receipt = sourceMessages.Messages?.[0]?.ReceiptHandle;
      if (receipt) {
        // Simulate a consumer that repeatedly fails and never acknowledges.
        await client.send(new ChangeMessageVisibilityCommand({
          QueueUrl: sourceUrl,
          ReceiptHandle: receipt,
          VisibilityTimeout: 0
        }));
      }

      const deadLetterMessages = await client.send(new ReceiveMessageCommand({
        QueueUrl: dlqUrl,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: 0
      }));
      if (deadLetterMessages.Messages?.some((message) => message.Body === "poison-message")) {
        movedToDlq = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    assert.equal(movedToDlq, true, "SQS should move a message exceeding maxReceiveCount into the DLQ");
  } finally {
    if (sourceUrl) await client.send(new DeleteQueueCommand({ QueueUrl: sourceUrl }));
    if (dlqUrl) await client.send(new DeleteQueueCommand({ QueueUrl: dlqUrl }));
    client.destroy();
  }
});
