import { app } from "./app.js";

const port = Number(process.env.PORT ?? 3000);

// Local interface only: the phone goes through the Vite proxy.
app.listen(port, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`API listening on http://127.0.0.1:${port}`);
});
