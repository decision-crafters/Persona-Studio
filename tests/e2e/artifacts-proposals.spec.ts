import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * 011 T033 (quickstart A3, A4). Runs while ARTIFACT_PROPOSALS_REVIEWED is on
 * (#182). Skips if a later change turns the literal off.
 */
const proposalsOn = /^export const ARTIFACT_PROPOSALS_REVIEWED = true;$/m.test(
  readFileSync("lib/server/mcp/policy.ts", "utf8"),
);

test("approve and decline artifact proposals, then compare and restore", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop only");
  test.skip(!proposalsOn, "artifact proposals are off until the Q14 review");
  test.setTimeout(120_000);
  await signIn(page);
  await createPersona(page, "Artifact Keeper");
  const personaUrl = page.url().replace(/\/edit\?tab=knowledge$/, "");
  await page.goto(personaUrl);
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("Propose an artifact titled Keeper log.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("New artifact")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByText("Declined.")).toBeVisible();

  await page
    .getByRole("textbox", { name: "Message" })
    .fill("Propose an artifact titled Keeper log.");
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const open = page.getByRole("link", { name: /Open Keeper log/ });
  await expect(open).toBeVisible({ timeout: 30_000 });
  const href = await open.getAttribute("href");
  const artifactId = href?.split("/artifacts/")[1];
  expect(artifactId).toBeTruthy();

  await page
    .getByRole("textbox", { name: "Message" })
    .fill(`Revise artifact ${artifactId}`);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/Revise v1/)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("button", { name: "Approve", exact: true })
    .last()
    .click();
  // Wait for the approval to land before leaving the page: going straight to the artifact
  // raced it, and the page could load without version 2 (CI on #142).
  await expect(
    page.getByRole("link", { name: /Open Keeper log v2/ }),
  ).toBeVisible({ timeout: 30_000 });

  await page.goto(`/artifacts/${artifactId}`);
  await page.getByLabel("Left version").selectOption("1");
  await page.getByLabel("Right version").selectOption("2");
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText("Added")).toBeVisible();
  await page.getByLabel("Restore").selectOption("1");
  await page.getByRole("button", { name: "Restore as new version" }).click();
  await expect(page.getByRole("link", { name: /v3 · restore/ })).toBeVisible();
});
