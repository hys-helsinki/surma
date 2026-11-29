import { test, expect } from "./fixtures";
import { createPlayer } from "./helpers/factories";
import { playerPageUrl } from "./helpers/player-page";

test.describe("user contact language (mobile)", () => {
  test("umpire sees the language the player chose", async ({
    umpireSetup: { tournament },
    umpirePage: page,
    prisma
  }) => {
    const player = await createPlayer(tournament.id);
    await prisma.user.update({
      where: { id: player.userId },
      data: { language: "EN" }
    });

    await page.goto(playerPageUrl(tournament.id, player.userId));
    await expect(page.locator(".user-language")).toHaveText(
      "Pelaajan valitsema kieli: EN"
    );
  });

  test("player does not see the language on their own page", async ({
    playerPage: page,
    playerSetup: { tournament, player }
  }) => {
    await page.goto(playerPageUrl(tournament.id, player.userId));
    await expect(page.locator(".status")).toBeVisible();
    await expect(page.locator(".user-language")).toHaveCount(0);
  });
});
