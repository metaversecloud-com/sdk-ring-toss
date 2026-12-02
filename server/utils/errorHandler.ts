// Request fields that help debugging without identifying a player. Never add
// interactiveNonce, displayName, username, profileId or visitorId here.
const SAFE_REQUEST_FIELDS = ["urlSlug", "assetId", "uniqueName", "sceneDropId", "webhookType"];

const pickSafeFields = (source: any) => {
  const picked: Record<string, unknown> = {};
  for (const key of SAFE_REQUEST_FIELDS) {
    if (source?.[key] !== undefined && source[key] !== "") picked[key] = source[key];
  }
  return picked;
};

/**
 * One-line summary of an SDK/Axios error: status, SDK method and the API's own
 * message. Never the stack, the request config or an HTML response body.
 */
export const describeError = (error: any) => {
  const source = error?.originalError ?? error;
  const status = error?.status ?? source?.status ?? source?.response?.status;
  let message: string =
    typeof error === "string"
      ? error
      : source?.data?.errors?.[0]?.message || error?.message || source?.message || String(error);
  if (/<\s*(!doctype|html|head|title|body|h1)\b/i.test(message)) message = "non-JSON (HTML) response";
  return {
    status,
    sdkMethod: source?.sdkMethod,
    message: message.slice(0, 300),
  };
};

// The SDK answers 409 when another request holds the data object lock (e.g. two
// players pressing Join or Start at the same time). The caller already gets a
// 409 back; this is contention, not a failure.
const isLockContention = (error: any) => {
  const { status, message } = describeError(error);
  return status === 409 && /data object is busy|lock/i.test(message);
};

export const errorHandler = ({
  error,
  functionName,
  message,
  req,
  res,
}: {
  error: any;
  functionName: string;
  message: string;
  req?: any;
  res?: any;
}) => {
  try {
    if (process.env.NODE_ENV === "development") {
      console.error("❌ Error:", error);
    } else if (isLockContention(error)) {
      console.info(JSON.stringify({ level: "info", event: "rejected", functionName, reason: "data object locked" }));
    } else {
      console.error(
        JSON.stringify({
          errorContext: {
            message,
            functionName,
          },
          requestContext: {
            requestId: req?.id,
            ...pickSafeFields(req?.query),
            ...pickSafeFields(req?.body),
          },
          error: describeError(error),
        }),
      );
    }

    if (res && !res.headersSent) return res.status(error.status || 500).send({ error, message, success: false });

    return { error };
  } catch (e) {
    console.error("❌ Error printing the logs", e);
    if (res && !res.headersSent) return res.status(500).send({ error: e, message, success: false });
    return { error: e };
  }
};
