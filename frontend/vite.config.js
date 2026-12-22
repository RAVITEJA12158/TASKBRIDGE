import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API = process.env.VITE_API_URL || "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  // Listen on the LAN so the app can be opened on a phone during development.
  // API calls still pass through this server, so the phone does not need to
  // know the computer's API address.
  server: { host: "0.0.0.0", port: 5173, proxy: { "/api": API, "/socket.io": { target: API, ws: true } } },
  preview: { host: "0.0.0.0" },
});
