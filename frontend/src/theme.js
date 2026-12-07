export const PAL = {
  graphite: ["#111111", "#f6f6f6"], crimson: ["#be123c", "#fbf7f7"], indigo: ["#4338ca", "#f7f7fc"],
  teal: ["#0f766e", "#f5faf9"], emerald: ["#15803d", "#f6faf7"], orange: ["#c2410c", "#faf8f5"], midnight: ["#e8e8e8", "#0e0e10", 1],
};

export function paint(name = localStorage.getItem("tb_theme") || "graphite") {
  const [ac, bg, dark] = PAL[name] || PAL.graphite;
  const s = document.documentElement.style;
  const v = dark
    ? { bg, card: "#19191c", tx: "#ededed", mut: "#9a9aa0", ac, on: "#111", bd: "#303034", sf: "#242428", ok: "#7fd1a5", okb: "#17352a", bad: "#ff9d80", badb: "#3b1f1c" }
    : { bg, card: "#fff", tx: "#1a1a1a", mut: "#666", ac, on: "#fff", bd: "#e4e4e4", sf: `color-mix(in srgb,${ac} 8%,#fff)`, ok: "#057642", okb: "#e3f3ea", bad: "#b24020", badb: "#fbe9e3" };
  Object.entries(v).forEach(([k, val]) => s.setProperty(`--${k}`, val));
  s.setProperty("--bg2", bg);
  s.setProperty("--cv", dark ? "linear-gradient(120deg,#222,#444)" : `linear-gradient(120deg,${ac},color-mix(in srgb,${ac} 55%,#000))`);
  s.setProperty("color-scheme", dark ? "dark" : "light");
  localStorage.setItem("tb_theme", name);
}
