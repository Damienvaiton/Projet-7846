import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);

// Local interface only: the phone goes through the Vite proxy.
const server = createApp().listen(port, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`API listening on http://127.0.0.1:${port}`);
});

// Drop slow clients instead of keeping their connections open.
server.headersTimeout = 5_000;
server.requestTimeout = 10_000;
