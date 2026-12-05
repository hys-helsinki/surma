import { randomUUID } from "crypto";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { playerPageUrl } from "./helpers/player-page";
import { tournamentDates, tournamentTimes } from "./helpers/calendar";

/*
 * Registration has two steps: the user form on
 * /tournaments/[id]/registration creates the user (and sends a magic link),
 * and after logging in the user fills in the player form on their own
 * player page.
 */

const registrationUrl = (tournamentId: string) =>
  `/tournaments/${tournamentId}/registration`;

/** Fills the user form. Its <label>s aren't tied to the inputs, so use names. */
const fillUserForm = async (page: Page, email: string) => {
  await page.locator('[name="firstName"]').fill("Ilmo");
  await page.locator('[name="lastName"]').fill("Ittautuja");
  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="phone"]').fill("0401234567");
};

const submitUserForm = (page: Page) =>
  page.getByRole("button", { name: "Luo käyttäjä" }).click();

/**
 * Emails used by the current test. Tests in one worker run one at a time, so
 * afterEach can clean up exactly these without touching parallel tests.
 */
let usedEmails: string[] = [];

const registrationEmail = () => {
  const email = `e2e-registration-${randomUUID()}@example.test`;
  usedEmails.push(email);
  return email;
};

test.afterEach(async ({ prisma }) => {
  // Magic-link tokens are not tied to a user, so they don't cascade.
  await prisma.verificationToken.deleteMany({
    where: { identifier: { in: usedEmails } }
  });
  usedEmails = [];
});

const DAY_MS = 24 * 60 * 60 * 1000;

test.describe("user registration form: contact language", () => {
  test("Finnish is selected by default and saved", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();

    await page.goto(registrationUrl(tournament.id));
    await expect(
      page.getByText(
        "Millä kielellä haluat, että tuomaristo ottaa sinuun yhteyttä?"
      )
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: "Suomi" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Englanti" })).not.toBeChecked();

    await fillUserForm(page, email);
    await submitUserForm(page);

    // The form signs the user in with a magic link after creating the user.
    await expect(page).toHaveURL(/verify-request/);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.language).toBe("FI");
    expect(user.tournamentId).toBe(tournament.id);
  });

  test("user can choose English", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();

    await page.goto(registrationUrl(tournament.id));
    await fillUserForm(page, email);
    await page.getByRole("radio", { name: "Englanti" }).check();
    await expect(page.getByRole("radio", { name: "Suomi" })).not.toBeChecked();
    await submitUserForm(page);

    await expect(page).toHaveURL(/verify-request/);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.language).toBe("EN");
  });

  test("API defaults the language to Finnish when it is not given", async ({
    request,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();

    const res = await request.post("/api/user/create", {
      data: JSON.stringify({
        tournamentId: tournament.id,
        firstName: "Ilmo",
        lastName: "Ittautuja",
        email,
        phone: "0401234567"
      })
    });
    expect(res.status()).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.language).toBe("FI");
  });
});

test.describe("user registration form", () => {
  test("shows the form with the tournament's name", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament();
    await page.goto(registrationUrl(tournament.id));

    await expect(
      page.getByRole("heading", { name: "Ilmoittautuminen", level: 1 })
    ).toBeVisible();
    await expect(page.getByText(`"${tournament.name}"`)).toBeVisible();
    for (const name of ["firstName", "lastName", "email", "phone"]) {
      await expect(page.locator(`[name="${name}"]`)).toBeVisible();
    }
  });

  test("creates the user and sends a magic link", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();

    await page.goto(registrationUrl(tournament.id));
    // The address is normalized to lower case for NextAuth.
    await fillUserForm(page, email.toUpperCase());
    await submitUserForm(page);

    await expect(page).toHaveURL(/verify-request/);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({
      firstName: "Ilmo",
      lastName: "Ittautuja",
      phone: "0401234567",
      tournamentId: tournament.id,
      role: "USER"
    });
    // Not a player until the second step is done.
    expect(
      await prisma.player.findUnique({ where: { userId: user.id } })
    ).toBe(null);
    expect(
      await prisma.verificationToken.count({ where: { identifier: email } })
    ).toBe(1);
  });

  test("every field is required", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    await page.goto(registrationUrl(tournament.id));
    await submitUserForm(page);

    await expect(page.locator(".registration-error")).toHaveText([
      "Pakollinen",
      "Pakollinen",
      "Pakollinen",
      "Pakollinen"
    ]);
    // Fixing a field removes its error.
    await page.locator('[name="firstName"]').fill("Ilmo");
    await expect(page.locator(".registration-error")).toHaveCount(3);
    expect(
      await prisma.user.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
  });

  test("pressing Enter does not submit the form", async ({
    page,
    createTournament,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();
    await page.goto(registrationUrl(tournament.id));
    await fillUserForm(page, email);
    await page.locator('[name="phone"]').press("Enter");

    // Give a possible submit time to happen.
    await page.waitForTimeout(1000);
    await expect(page).not.toHaveURL(/verify-request/);
    expect(await prisma.user.findUnique({ where: { email } })).toBe(null);
  });

  test("an email that is already in use is rejected", async ({
    page,
    createTournament,
    createUser,
    prisma
  }) => {
    const tournament = await createTournament();
    const email = registrationEmail();
    await createUser({ email });

    await page.goto(registrationUrl(tournament.id));
    await fillUserForm(page, email.toUpperCase());
    await submitUserForm(page);

    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Annettu sähköpostiosoite ei kelpaa. Kokeile toista osoitetta"
    );
    await expect(page).not.toHaveURL(/verify-request/);
    expect(
      await prisma.user.count({ where: { tournamentId: tournament.id } })
    ).toBe(0);
  });

  test("shows a generic error when the server fails", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament();
    await page.route("**/api/user/create", (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } })
    );

    await page.goto(registrationUrl(tournament.id));
    await fillUserForm(page, registrationEmail());
    await submitUserForm(page);

    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Jotain meni pieleen. Ota yhteyttä tuomaristoon"
    );
    // The button is usable again for a retry.
    await expect(
      page.getByRole("button", { name: "Luo käyttäjä" })
    ).toBeEnabled();
  });

  test("is shown in English on the English site", async ({
    page,
    createTournament
  }) => {
    const tournament = await createTournament();
    await page.goto(`/en${registrationUrl(tournament.id)}`);

    await expect(page.getByText("First name", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Create user" }).click();
    await expect(page.locator(".registration-error").first()).toHaveText(
      "Required"
    );
  });

  test("is not shown before registration opens", async ({
    page,
    createTournament
  }) => {
    const now = Date.now();
    const tournament = await createTournament({
      registrationStartTime: new Date(now + DAY_MS),
      registrationEndTime: new Date(now + 6 * DAY_MS)
    });
    await page.goto(registrationUrl(tournament.id));

    await expect(page.getByText("Ilmoittautuminen ei ole auki")).toBeVisible();
    await expect(page.locator('[name="email"]')).toHaveCount(0);
  });

  test("is not shown after registration has closed", async ({
    page,
    createTournament
  }) => {
    const now = Date.now();
    const tournament = await createTournament({
      registrationStartTime: new Date(now - 6 * DAY_MS),
      registrationEndTime: new Date(now - DAY_MS)
    });
    await page.goto(registrationUrl(tournament.id));

    await expect(page.getByText("Ilmoittautuminen ei ole auki")).toBeVisible();
    await expect(page.locator('[name="email"]')).toHaveCount(0);
  });

  test("a logged-in player is redirected to their own page", async ({
    playerPage: page,
    playerSetup: { tournament, player }
  }) => {
    await page.goto(registrationUrl(tournament.id));
    await expect(page).toHaveURL(playerPageUrl(tournament.id, player.userId));
  });
});

test.describe("player registration form", () => {
  /** A logged-in user who has created their user but not their player yet. */
  const openPlayerForm = async ({
    page,
    createTournament,
    createUser,
    loginAs,
    days = 3
  }) => {
    const times = tournamentTimes(7, days);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const user = await createUser({
      firstName: "Ilmo",
      tournamentId: tournament.id
    });
    await loginAs(user);
    await page.goto(playerPageUrl(tournament.id, user.id));
    await expect(
      page.getByRole("button", { name: "Ilmoittaudu" })
    ).toBeVisible();
    return { tournament, user, dates };
  };

  test("shows the Markdown note and the pro title tooltip", async ({
    page,
    createTournament,
    createUser,
    loginAs
  }) => {
    await openPlayerForm({ page, createTournament, createUser, loginAs });

    await expect(page.getByText("Kentät tukevat")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Markdown-syntaksia" })
    ).toBeVisible();
    // The old calendar-only note is gone.
    await expect(page.getByText("Kalenteri tukee")).toHaveCount(0);
    await expect(page.getByText("Opinahjo", { exact: true })).toBeVisible();

    await page
      .getByRole("button", { name: /Ammattilaistitteleitä myönnetään/ })
      .hover();
    await expect(page.getByRole("tooltip")).toContainText(
      "Ammattilaistitteleitä myönnetään kokeneille salamurhaajille"
    );
  });

  test("learning institution is required", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const { user } = await openPlayerForm({
      page,
      createTournament,
      createUser,
      loginAs
    });

    await page.locator('[name="alias"]').fill("Varjo");
    await page.locator('[name="address"]').fill("Testikatu 1, Helsinki");
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    await expect(page.locator(".registration-error")).toHaveText([
      "Pakollinen"
    ]);
    // The error is shown under the learning institution field.
    await expect(
      page.locator(
        'div:has(> input[name="learningInstitution"]) > .registration-error'
      )
    ).toHaveText("Pakollinen");
    expect(await prisma.player.findUnique({ where: { userId: user.id } })).toBe(
      null
    );
  });

  test("player can register with calendar entries", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const { user, dates } = await openPlayerForm({
      page,
      createTournament,
      createUser,
      loginAs
    });

    await page.locator('[name="alias"]').fill("Varjo");
    await page.locator('[name="address"]').fill("Testikatu 1, Helsinki");
    await page
      .locator('[name="learningInstitution"]')
      .fill("Helsingin yliopisto");

    // A calendar field for every tournament day, labelled with the date.
    await expect(page.locator('textarea[name^="calendar"]')).toHaveCount(
      dates.length
    );
    for (let i = 0; i < dates.length; i++) {
      await expect(page.locator(`label[for="calendar${i}"]`)).toHaveText(
        dates[i]
      );
    }
    await page.locator("#calendar0").fill("Luennolla klo 10–12");
    await page.locator("#calendar2").fill("Salilla klo 18");

    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    // The page turns into the player page once the player is created.
    await expect(page.getByRole("button", { name: "Ilmoittaudu" })).toHaveCount(
      0
    );
    const player = await prisma.player.findUniqueOrThrow({
      where: { userId: user.id }
    });
    expect(player.alias).toBe("Varjo");
    expect(player.learningInstitution).toBe("Helsingin yliopisto");
    // Same [date, content] format as the player page's calendar editor saves.
    expect(player.calendar).toEqual([
      [dates[0], "Luennolla klo 10–12"],
      [dates[1], ""],
      [dates[2], "Salilla klo 18"]
    ]);

    await page.reload();
    await expect(page.locator(".calendar")).toContainText(
      "Luennolla klo 10–12"
    );
    await expect(page.locator(".calendar")).toContainText("Salilla klo 18");
  });

  test("alias, address and learning institution are required", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const { user } = await openPlayerForm({
      page,
      createTournament,
      createUser,
      loginAs
    });
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    for (const name of ["alias", "address", "learningInstitution"]) {
      await expect(
        page.locator(`div:has(> input[name="${name}"]) > .registration-error`)
      ).toHaveText("Pakollinen");
    }
    // The optional fields have no errors.
    await expect(page.locator(".registration-error")).toHaveCount(3);
    expect(await prisma.player.findUnique({ where: { userId: user.id } })).toBe(
      null
    );
  });

  test("saves every field and adds the pro title to the name", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const { user } = await openPlayerForm({
      page,
      createTournament,
      createUser,
      loginAs
    });
    const values = {
      alias: "Varjo",
      address: "Testikatu 1, Helsinki",
      learningInstitution: "Helsingin yliopisto",
      eyeColor: "Ruskeat",
      hair: "Pitkät ja mustat",
      height: "170 cm",
      safetyNotes: "Ei pelata kotona",
      other: "Kulkee bussilla"
    };
    for (const [name, value] of Object.entries(values)) {
      await page.locator(`[name="${name}"]`).fill(value);
    }
    await page.locator('select[name="title"]').selectOption("KK");
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    await expect(
      page.getByRole("heading", { name: "KK Ilmo Käyttäjä", level: 1 })
    ).toBeVisible();
    const player = await prisma.player.findUniqueOrThrow({
      where: { userId: user.id },
      include: { user: true }
    });
    expect(player).toMatchObject({ ...values, title: "KK", confirmed: false });
    expect(player.user.firstName).toBe("KK Ilmo");
  });

  test("without a pro title the name stays as it was", async ({
    page,
    createTournament,
    createUser,
    loginAs,
    prisma
  }) => {
    const { user } = await openPlayerForm({
      page,
      createTournament,
      createUser,
      loginAs
    });
    await page.locator('[name="alias"]').fill("Varjo");
    await page.locator('[name="address"]').fill("Testikatu 1, Helsinki");
    await page
      .locator('[name="learningInstitution"]')
      .fill("Helsingin yliopisto");
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    await expect(
      page.getByRole("heading", { name: "Ilmo Käyttäjä", level: 1 })
    ).toBeVisible();
    const player = await prisma.player.findUniqueOrThrow({
      where: { userId: user.id },
      include: { user: true }
    });
    expect(player.title).toBe(null);
    expect(player.user.firstName).toBe("Ilmo");
  });

  test("is not shown after registration has closed", async ({
    page,
    createTournament,
    createUser,
    loginAs
  }) => {
    const now = Date.now();
    const tournament = await createTournament({
      registrationStartTime: new Date(now - 6 * DAY_MS),
      registrationEndTime: new Date(now - DAY_MS)
    });
    const user = await createUser({ tournamentId: tournament.id });
    await loginAs(user);
    await page.goto(playerPageUrl(tournament.id, user.id));

    await expect(page.getByText("Ilmoittautuminen ei ole auki")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ilmoittaudu" })).toHaveCount(
      0
    );
  });

  test("shows an error when the registration fails", async ({
    page,
    createTournament,
    createUser,
    loginAs
  }) => {
    await openPlayerForm({ page, createTournament, createUser, loginAs });
    await page.route("**/api/player/create**", (route) =>
      route.fulfill({ status: 500, body: "Internal Server Error" })
    );

    await page.locator('[name="alias"]').fill("Varjo");
    await page.locator('[name="address"]').fill("Testikatu 1, Helsinki");
    await page
      .locator('[name="learningInstitution"]')
      .fill("Helsingin yliopisto");
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    // A non-JSON error response must not break the error handling.
    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Jotain meni pieleen. Ota yhteyttä tuomaristoon"
    );
    await expect(page.getByRole("button", { name: "Ilmoittaudu" })).toBeVisible();
  });

  test("shows an error when the network request fails", async ({
    page,
    createTournament,
    createUser,
    loginAs
  }) => {
    await openPlayerForm({ page, createTournament, createUser, loginAs });
    await page.route("**/api/player/create**", (route) => route.abort());

    await page.locator('[name="alias"]').fill("Varjo");
    await page.locator('[name="address"]').fill("Testikatu 1, Helsinki");
    await page
      .locator('[name="learningInstitution"]')
      .fill("Helsingin yliopisto");
    await page.getByRole("button", { name: "Ilmoittaudu" }).click();

    await expect(page.locator(".MuiAlert-root")).toHaveText(
      "Jotain meni pieleen. Ota yhteyttä tuomaristoon"
    );
  });
});
