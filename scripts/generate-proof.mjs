import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = "/work";
const proofDir = path.join(root, "proof");
const baseUrl = process.env.ARC_FOUNDRY_URL ?? "http://127.0.0.1:4173/";

fs.mkdirSync(proofDir, { recursive: true });

async function withPage(fn, recordName = null) {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext(recordName ? {
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: proofDir, size: { width: 1280, height: 720 } },
  } : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await fn(page);
  const video = recordName ? await page.video().path() : null;
  await context.close();
  await browser.close();
  if (recordName && video) fs.copyFileSync(video, path.join(proofDir, recordName));
}

async function buildBoard(page) {
  await page.evaluate(async () => {
    const api = window.__foundry;
    api.startRun({ map: "substation", difficulty: "easy" });
    api.setCharge(9999);
    const buildOne = (type, quality, col, row, settle = 1500) => {
      api.setNextRoll(type, quality);
      api.placeRock(col, row);
      const snap = api.snapshot();
      const id = snap.towers[snap.towers.length - 1].id;
      api.keep(id);
      api.step(settle);
    };
    buildOne("discharge", 5, 8, 8, 1200);
    buildOne("coil", 4, 14, 12, 1200);
    buildOne("arcnode", 3, 20, 16, 1200);
    buildOne("capacitor", 2, 28, 14, 1200);
    buildOne("regulator", 5, 16, 22, 1200);
    api.setWave(18);
  });
}

await withPage(async (page) => {
  await page.screenshot({ path: path.join(proofDir, "title.png") });
});

await withPage(async (page) => {
  await buildBoard(page);
  await page.evaluate(() => {
    const api = window.__foundry;
    const snap = api.snapshot();
    const coil = snap.towers.find((tower) => tower.type === "coil");
    if (coil) api.select(coil.id);
    api.spawnUnit("slug", { count: 4, wave: 18 });
    api.spawnUnit("cluster", { count: 10, wave: 18 });
    api.step(120);
  });
  await page.screenshot({ path: path.join(proofDir, "gameplay.png") });
});

await withPage(async (page) => {
  await page.evaluate(() => {
    const api = window.__foundry;
    api.startRun({ map: "switchyard", difficulty: "easy" });
    api.setWave(9);
    api.setIntegrity(1);
    api.spawnUnit("slug", { count: 1, wave: 9 });
    api.step(2400);
  });
  await page.screenshot({ path: path.join(proofDir, "game-over.png") });
});

await withPage(async (page) => {
  await page.evaluate(() => {
    const api = window.__foundry;
    api.startRun({ map: "substation", difficulty: "easy" });
    api.setCharge(400);
    api.setNextRoll("capacitor", 5);
    api.placeRock(8, 8);
    api.setNextRoll("choke", 1);
    api.placeRock(12, 8);
    api.setNextRoll("rectifier", 1);
    api.placeRock(16, 8);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const api = window.__foundry;
    const first = api.snapshot().towers.find((tower) => tower.kind === "candidate");
    if (first) api.keep(first.id);
    api.setAutoStep(true);
  });
  await page.waitForTimeout(2200);
  await page.evaluate(() => {
    const api = window.__foundry;
    api.setAutoStep(false);
    while (api.snapshot().phase !== "build") api.step(60);
    api.upgradeQuality();
    api.setNextRoll("coil", 1);
    api.placeRock(22, 10);
    api.setNextRoll("coil", 1);
    api.placeRock(26, 10);
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const api = window.__foundry;
    const snap = api.snapshot();
    const coil = snap.towers.find((tower) => tower.kind === "candidate" && tower.type === "coil");
    if (coil) api.combine(coil.id);
    api.setAutoStep(true);
  });
  await page.waitForTimeout(3200);
}, "systems.webm");

await withPage(async (page) => {
  await buildBoard(page);
  await page.evaluate(() => {
    const api = window.__foundry;
    api.setIntegrity(4);
    api.setWave(45);
    api.spawnUnit("cluster", { count: 24, wave: 45 });
    api.spawnUnit("slug", { count: 8, wave: 45 });
    api.spawnUnit("dynamo", { count: 1, wave: 45 });
    api.spawnUnit("filament", { count: 4, wave: 45 });
    api.setAutoStep(true);
  });
  await page.waitForTimeout(7000);
}, "pressure.webm");

console.log("proof generated");
