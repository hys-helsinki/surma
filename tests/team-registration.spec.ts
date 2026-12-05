import { randomUUID } from "crypto";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

/*
 * In team games the registration page shows the team form instead of the
 * user form: one member registers the whole team (1–4 players) at once.
 */

const registrationUrl = (tournamentId: string) =>
  `/tournaments/${tournamentId}/registration`;

const uniqueEmail = () => `e2e-team-${randomUUID()}@example.test`;

type Member = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};

const member = (n: number): Member => ({
  firstName: `Jäsen${n}`,
  lastName: "Tiimiläinen",
  email: uniqueEmail(),
  phone: `04000000${n}`
});

/** The form's <label>s aren't tied to the inputs, so locate fields by name. */
const field = (page: Page, index: number, name: keyof Member) =>
  page.locator(`[name="users[${index}].${name}"]`);

const fillMember = async (page: Page, index: number, m: Member) => {
  for (const [name, value] of Object.entries(m)) {
    await field(page, index, name as keyof Member).fill(value);
  }
};

const addMemberButton = (page: Page) =>
  page.getByRole("button", { name: "Lisää pelaaja" });

const submit = (page: Page) =>
  page.getByRole("button", { name: "Ilmoittaudu" }).click();

test.describe("team registration form", () => {
  test("is shown for a team game instead of the user form", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));

    await expect(page.getByText(`"${tournament.name}"`)).toBeVisible();
    await expect(page.locator('[name="teamName"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pelaaja 1" })).toBeVisible();
    // The user form's fields are not there.
    await expect(page.locator('[name="firstName"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Luo käyttäjä" })).toHaveCount(
      0
    );
  });

  test("registers a team with several players", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament({ teamGame: true });
    const members = [member(1), member(2)];

    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Varjojen veljeskunta");
    await fillMember(page, 0, members[0]);
    await addMemberButton(page).click();
    // Emails are normalized to lower case for NextAuth.
    await fillMember(page, 1, {
      ...members[1],
      email: members[1].email.toUpperCase()
    });
    await submit(page);

    await expect(
      page.getByRole("heading", { name: "Ilmoittautuminen onnistui!" })
    ).toBeVisible();

    const team = await prisma.team.findFirstOrThrow({
      where: { tournamentId: tournament.id },
      include: { users: { orderBy: { firstName: "asc" } } }
    });
    expect(team.name).toBe("Varjojen veljeskunta");
    expect(team.users).toHaveLength(2);
    for (let i = 0; i < members.length; i++) {
      expect(team.users[i]).toMatchObject({
        ...members[i],
        tournamentId: tournament.id
      });
    }
  });

  test("a single player can register alone", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Yksinäinen susi");
    await fillMember(page, 0, member(1));
    await submit(page);

    await expect(
      page.getByRole("heading", { name: "Ilmoittautuminen onnistui!" })
    ).toBeVisible();
    const team = await prisma.team.findFirstOrThrow({
      where: { tournamentId: tournament.id },
      include: { users: true }
    });
    expect(team.users).toHaveLength(1);
  });

  test("players can be added up to the maximum and removed", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));
    const removeButtons = page.getByRole("button", { name: "Poista pelaaja" });

    // The first player can't be removed.
    await expect(removeButtons).toHaveCount(0);

    for (let i = 0; i < 3; i++) await addMemberButton(page).click();
    await expect(page.getByRole("heading", { name: /^Pelaaja \d$/ })).toHaveText(
      ["Pelaaja 1", "Pelaaja 2", "Pelaaja 3", "Pelaaja 4"]
    );
    // A team has at most four players.
    await expect(addMemberButton(page)).toHaveCount(0);
    await expect(removeButtons).toHaveCount(3);

    // Removing a player removes their fields and allows adding again.
    await field(page, 1, "firstName").fill("Poistettava");
    await field(page, 2, "firstName").fill("Jäävä");
    await removeButtons.first().click();
    await expect(page.getByRole("heading", { name: /^Pelaaja \d$/ })).toHaveCount(
      3
    );
    await expect(field(page, 1, "firstName")).toHaveValue("Jäävä");
    await expect(addMemberButton(page)).toBeVisible();
  });

  test("team name and every player field are required", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));
    await addMemberButton(page).click();
    await submit(page);

    // Team name + four fields for both players.
    await expect(page.locator(".registration-error")).toHaveCount(9);
    await expect(
      page.locator('div:has(> input[name="teamName"]) > .registration-error')
    ).toHaveText("Pakollinen");
    await expect(
      page.locator(
        'div:has(> input[name="users[1].email"]) > .registration-error'
      )
    ).toHaveText("Pakollinen");
    expect(
      await prisma.team.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
  });

  test("phone number must be numeric", async ({ page, createTournament }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Tiimi");
    await fillMember(page, 0, { ...member(1), phone: "040-abc" });
    await submit(page);

    await expect(
      page.locator(
        'div:has(> input[name="users[0].phone"]) > .registration-error'
      )
    ).toHaveText("Syötä vain numeroita");
    await expect(
      page.getByRole("heading", { name: "Ilmoittautuminen onnistui!" })
    ).toHaveCount(0);
  });

  test("an email that is already in use is rejected", async ({
    page,
    createTournament,
    createUser,
    prisma
  }) => {
    const tournament = await createTournament({ teamGame: true });
    const taken = await createUser({ email: uniqueEmail() });

    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Tiimi");
    await fillMember(page, 0, { ...member(1), email: taken.email });
    await submit(page);

    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Jokin annetuista sähköposteista ei kelpaa. Kokeile toista osoitetta"
    );
    // Nothing is saved: the team and its users are created together.
    expect(
      await prisma.team.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
    expect(
      await prisma.user.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
  });

  test("shows a generic error when the server fails", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.route("**/api/team/create", (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } })
    );

    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Tiimi");
    await fillMember(page, 0, member(1));
    await submit(page);

    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Jotain meni pieleen. Ota yhteyttä tuomaristoon"
    );
  });

  test("pressing Enter does not submit the form", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament({ teamGame: true });
    await page.goto(registrationUrl(tournament.id));
    await page.locator('[name="teamName"]').fill("Tiimi");
    await fillMember(page, 0, member(1));
    await field(page, 0, "phone").press("Enter");

    // Give a possible submit time to happen.
    await page.waitForTimeout(1000);
    expect(
      await prisma.team.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
  });
});
