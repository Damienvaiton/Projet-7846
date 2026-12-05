import { pino, type DestinationStream } from "pino";
import { pinoHttp } from "pino-http";

export const createLogger = (destination?: DestinationStream) =>
  pino({ level: process.env.LOG_LEVEL ?? "info" }, destination);

/**
 * Logs one line per request. Headers, bodies, query strings and client addresses
 * are left out: they can carry personal data such as a position.
 */
export const requestLogger = (logger: ReturnType<typeof createLogger>) =>
  pinoHttp({
    logger,
    serializers: {
      req: (req: { id: unknown; method: string; url: string }) => ({
        id: req.id,
        method: req.method,
        path: req.url.split("?")[0],
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
    customLogLevel: (_req, res, error) => {
      if (error || res.statusCode >= 500) return "error";
      return res.statusCode >= 400 ? "warn" : "info";
    },
  });
