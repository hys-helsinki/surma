import { test, expect } from "./fixtures";
import { createPlayer, makeUmpire } from "./helpers/factories";
import { playerPageUrl } from "./helpers/player-page";

/* The contact language chosen at registration is shown only to umpires. */

test.describe("user contact language on the player page", () => {
  test("umpire sees the language the player chose", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const tournament = await createTournament();
    const player = await createPlayer(tournament.id);
    await prisma.user.update({
      where: { id: player.userId },
      data: { language: "EN" }
    });
    const umpire = await createUser({ tournamentId: tournament.id });
    await makeUmpire(umpire.id, tournament.id);
    await loginAs(umpire);

    await page.goto(playerPageUrl(tournament.id, player.userId));
    await expect(page.locator(".user-language")).toHaveText(
      "Pelaajan valitsema kieli: EN"
    );
  });

  test("the language defaults to Finnish", async ({
    umpireSetup: { tournament },
    umpirePage: page
  }) => {
    const player = await createPlayer(tournament.id);

    await page.goto(playerPageUrl(tournament.id, player.userId));
    await expect(page.locator(".user-language")).toHaveText(
      "Pelaajan valitsema kieli: FI"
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

  test("umpire sees the language of a user who hasn't registered as a player yet", async ({
    umpireSetup: { tournament },
    umpirePage: page,
    createUser,
    prisma
  }) => {
    const user = await createUser({ tournamentId: tournament.id });
    await prisma.user.update({
      where: { id: user.id },
      data: { language: "EN" }
    });

    await page.goto(playerPageUrl(tournament.id, user.id));
    await expect(
      page.getByText("Pelaaja ei ole vielä täyttänyt tietojaan")
    ).toBeVisible();
    await expect(page.getByText("Kieli: EN", { exact: true })).toBeVisible();
  });
});
