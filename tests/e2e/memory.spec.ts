import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPersona, signIn } from "./helpers";

/**
 * T090 (quickstart V12; FR-026, FR-027, SC-012; roadmap C-12): the persona proposes a
 * memory, nothing is stored until the owner accepts it, an accepted memory shapes a new
 * conversation, and once deleted it no longer does.
 */
test.describe.configure({ mode: "serial" });

const NAME = "Memory Keeper";
const MEMORY = /three contrasting options/;

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

async function newConversation(page: Page, chatUrl: string) {
  await page.goto(chatUrl);
  await page.getByRole("button", { name: "Conversations" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await expect(page).not.toHaveURL(chatUrl);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
}

const lastReply = (page: Page) => page.locator(".persona-message").last();

test("accept a memory, see it applied, then delete it", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "one owner per database; desktop only",
  );
  await signIn(page);
  const editor = await createPersona(page, NAME);
  await page.goto(editor.replace(/\/edit\?tab=knowledge$/, ""));
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const chatUrl = page.url();

  // 1. A proposal card shows the text and its origin; nothing is stored yet.
  await ask(page, "I prefer three contrasting options.");
  const card = page.getByRole("region", {
    name: `Memory proposal from ${NAME}`,
  });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText(MEMORY);
  await expect(card).toContainText("Nothing is saved until you accept.");
  await expect(card).toContainText("From your message");
  const cardA11y = await new AxeBuilder({ page })
    .include(".memory-card")
    .analyze();
  expect(
    cardA11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
  await page.goto(editor.replace("tab=knowledge", "tab=memory"));
  const accepted = page.getByRole("list", { name: "Accepted memories" });
  const pending = page.getByRole("list", { name: "Pending proposals" });
  await expect(pending).toContainText(MEMORY);
  await expect(accepted).not.toContainText(MEMORY);

  // 2. Accept it in chat; the decision survives a reload.
  await page.goto(chatUrl);
  await card.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(card).toContainText("Saved to memory");
  await page.reload();
  await expect(card).toContainText("Saved to memory");
  await expect(
    card.getByRole("button", { name: "Accept", exact: true }),
  ).toHaveCount(0);

  // 3. The Memory tab lists it with its date; the context panel shows it.
  await page.goto(editor.replace("tab=knowledge", "tab=memory"));
  await expect(accepted).toContainText(MEMORY);
  await expect(pending).not.toContainText(MEMORY);
  const tabA11y = await new AxeBuilder({ page })
    .include(".memory-panel")
    .analyze();
  expect(
    tabA11y.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);

  // 4. A new conversation reflects it.
  await newConversation(page, chatUrl);
  await page.getByRole("button", { name: "Toggle persona context" }).click();
  await page.getByRole("tab", { name: "Memory" }).click();
  await expect(
    page.getByRole("complementary", { name: "Persona context" }),
  ).toContainText(MEMORY);
  await ask(page, "Suggest a title for my story.");
  await expect(lastReply(page)).toContainText(MEMORY, { timeout: 20_000 });

  // 5. Delete it; a newer conversation no longer reflects it.
  await page.goto(editor.replace("tab=knowledge", "tab=memory"));
  await accepted
    .getByRole("button", { name: /^Delete memory: .*three contrasting/ })
    .click();
  await expect(accepted).not.toContainText(MEMORY);
  await newConversation(page, chatUrl);
  await ask(page, "Suggest a title for my story.");
  await expect(lastReply(page)).toContainText("My knowledge", {
    timeout: 20_000,
  });
  await expect(lastReply(page)).not.toContainText(MEMORY);

  // 6. R6 (R4 carry-over): the original conversation's card shows it was deleted.
  await page.goto(chatUrl);
  await expect(card).toContainText("Saved, then deleted in the Memory tab");
});
