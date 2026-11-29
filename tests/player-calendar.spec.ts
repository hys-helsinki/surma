import type { Page } from "@playwright/test";
import { test as base, expect } from "./fixtures";
import { createPlayer, makeUmpire } from "./helpers/factories";
import { playerPageUrl } from "./helpers/player-page";
import {
  buildCalendar,
  calendarDay,
  calendarDayHeader,
  calendarField,
  expectShownDates,
  openCalendarEditor,
  saveCalendar,
  tournamentDates,
  tournamentTimes,
  type CalendarData
} from "./helpers/calendar";

type CalendarFixtures = {
  /**
   * A two-week tournament starting in a week, with a player whose calendar
   * has an entry ("Päivä N") for every day.
   */
  calendarSetup: {
    url: string;
    dates: string[];
    calendar: CalendarData;
    playerId: string;
    userId: string;
    tournamentId: string;
  };
  /** `page` logged in as the calendarSetup player. */
  calendarPage: Page;
};

const test = base.extend<CalendarFixtures>({
  calendarSetup: async ({ createTournament }, use) => {
    const times = tournamentTimes(7, 14);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const calendar = buildCalendar(dates, (i) => `Päivä ${i + 1}`);
    const player = await createPlayer(tournament.id, { calendar });
    await use({
      url: playerPageUrl(tournament.id, player.userId),
      dates,
      calendar,
      playerId: player.id,
      userId: player.userId,
      tournamentId: tournament.id
    });
  },

  calendarPage: async ({ page, calendarSetup, loginAs }, use) => {
    await loginAs({ id: calendarSetup.userId });
    await use(page);
  }
});

test.describe("player calendar", () => {
  test("shows the first week of an upcoming tournament", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);

    await expectShownDates(page, dates.slice(0, 7));
    await expect(calendarDay(page, dates[0])).toContainText("Päivä 1");
    await expect(calendarDay(page, dates[6])).toContainText("Päivä 7");
    await expect(page.getByText("Päivä 8", { exact: true })).toHaveCount(0);
  });

  test("can be browsed a week at a time", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);
    const next = page.getByRole("button", { name: "Seuraava" });
    const previous = page.getByRole("button", { name: "Edellinen" });

    // First week: only "next".
    await expect(previous).toHaveCount(0);
    await next.click();

    // Last (second) week: only "previous".
    await expectShownDates(page, dates.slice(7, 14));
    await expect(calendarDay(page, dates[13])).toContainText("Päivä 14");
    await expect(next).toHaveCount(0);

    await previous.click();
    await expectShownDates(page, dates.slice(0, 7));
  });

  test("a partial last week shows only the remaining days", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const times = tournamentTimes(7, 10);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const player = await createPlayer(tournament.id, {
      calendar: buildCalendar(dates)
    });
    await loginAs(player.user);

    await page.goto(playerPageUrl(tournament.id, player.userId));
    await page.getByRole("button", { name: "Seuraava" }).click();
    await expectShownDates(page, dates.slice(7));
  });

  test("opens on the current week while the tournament is running", async ({
    page,
    createTournament,
    loginAs
  }) => {
    // Started 8 days ago, so today is in the second week.
    const times = tournamentTimes(-8, 15);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const player = await createPlayer(tournament.id, {
      calendar: buildCalendar(dates)
    });
    await loginAs(player.user);

    await page.goto(playerPageUrl(tournament.id, player.userId));
    await expectShownDates(page, dates.slice(7, 14));
    await expect(page.getByRole("button", { name: "Edellinen" })).toBeVisible();
  });

  test("renders entries as Markdown", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const times = tournamentTimes(7, 7);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const calendar = buildCalendar(dates);
    calendar[0][1] = "**Luennolla** klo 10–12\nSalilla klo 18";
    const player = await createPlayer(tournament.id, { calendar });
    await loginAs(player.user);

    await page.goto(playerPageUrl(tournament.id, player.userId));
    const day = calendarDay(page, dates[0]);
    await expect(day.locator("strong")).toHaveText("Luennolla");
    // remark-breaks turns single newlines into line breaks.
    await expect(day.locator("br")).toHaveCount(1);
    await expect(day).toContainText("Salilla klo 18");
  });

  test("is not shown for a player without a calendar", async ({
    playerPage,
    playerSetup
  }) => {
    const { tournament, player } = playerSetup;
    await playerPage.goto(playerPageUrl(tournament.id, player.userId));

    await expect(
      playerPage.getByRole("heading", { name: "Pekka Pelaaja", level: 1 })
    ).toBeVisible();
    await expect(playerPage.locator(".calendar")).toHaveCount(0);
    await expect(
      playerPage.getByRole("button", { name: "Muokkaa kalenteria" })
    ).toHaveCount(0);
  });

  test("player can edit their calendar", async ({
    calendarPage: page,
    calendarSetup: { url, dates, calendar, playerId },
    prisma
  }) => {
    await page.goto(url);
    await openCalendarEditor(page);

    // The form has a field for every tournament day, prefilled.
    await expect(page.locator(".calendar textarea")).toHaveCount(dates.length);
    await expect(calendarField(page, 0)).toHaveValue("Päivä 1");
    await expect(calendarField(page, 13)).toHaveValue("Päivä 14");

    await calendarField(page, 1).fill("Töissä koko päivän");
    await calendarField(page, 9).fill("");
    await saveCalendar(page);

    // The view shows the new values right away...
    await expect(calendarDay(page, dates[1])).toContainText(
      "Töissä koko päivän"
    );
    await expect(page.getByText("Päivä 2", { exact: true })).toHaveCount(0);

    // ...only the edited days changed in the database...
    const expected = calendar.map(([date, content], i) => [
      date,
      i === 1 ? "Töissä koko päivän" : i === 9 ? "" : content
    ]);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: playerId }
    });
    expect(saved.calendar).toEqual(expected);

    // ...and they are still there after a reload.
    await page.reload();
    await expect(calendarDay(page, dates[1])).toContainText(
      "Töissä koko päivän"
    );
    await page.getByRole("button", { name: "Seuraava" }).click();
    await expect(calendarDay(page, dates[9])).not.toContainText("Päivä 10");
  });

  test("cancelling the edit keeps the old calendar", async ({
    calendarPage: page,
    calendarSetup: { url, dates, calendar, playerId },
    prisma
  }) => {
    await page.goto(url);
    await openCalendarEditor(page);
    await calendarField(page, 0).fill("Ei tallenneta");
    await page.getByRole("button", { name: "Peruuta" }).click();

    await expect(calendarDay(page, dates[0])).toContainText("Päivä 1");
    await expect(page.getByText("Ei tallenneta")).toHaveCount(0);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: playerId }
    });
    expect(saved.calendar).toEqual(calendar);
  });

  test("umpire sees the player's calendar but cannot edit it", async ({
    calendarSetup: { url, dates, tournamentId },
    page,
    createUser,
    loginAs
  }) => {
    const umpire = await createUser({ firstName: "Tuomari", tournamentId });
    await makeUmpire(umpire.id, tournamentId);
    await loginAs(umpire);

    await page.goto(url);
    await expect(calendarDay(page, dates[0])).toContainText("Päivä 1");
    await expect(
      page.getByRole("button", { name: "Muokkaa kalenteria" })
    ).toHaveCount(0);
  });
});

test.describe("player calendar days", () => {
  test("every day is expanded by default", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);

    for (let i = 0; i < 7; i++) {
      await expect(calendarDayHeader(page, dates[i])).toHaveAttribute(
        "aria-expanded",
        "true"
      );
      await expect(page.getByText(`Päivä ${i + 1}`, { exact: true })).toBeVisible();
    }
  });

  test("a day can be collapsed and expanded again", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);
    const header = calendarDayHeader(page, dates[1]);

    await header.click();
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Päivä 2", { exact: true })).toBeHidden();
    // The other days stay open.
    await expect(page.getByText("Päivä 1", { exact: true })).toBeVisible();
    await expect(page.getByText("Päivä 3", { exact: true })).toBeVisible();

    await header.click();
    await expect(header).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Päivä 2", { exact: true })).toBeVisible();
  });

  test("collapsed days are remembered after a reload", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);
    await calendarDayHeader(page, dates[0]).click();
    await calendarDayHeader(page, dates[4]).click();
    await expect(page.getByText("Päivä 5", { exact: true })).toBeHidden();

    await page.reload();
    await expect(calendarDayHeader(page, dates[0])).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(calendarDayHeader(page, dates[4])).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(calendarDayHeader(page, dates[1])).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await expect(page.getByText("Päivä 1", { exact: true })).toBeHidden();
    await expect(page.getByText("Päivä 2", { exact: true })).toBeVisible();
  });

  test("collapsed days stay collapsed when browsing weeks", async ({
    calendarPage: page,
    calendarSetup: { url, dates }
  }) => {
    await page.goto(url);
    await page.getByRole("button", { name: "Seuraava" }).click();
    await calendarDayHeader(page, dates[8]).click();

    await page.getByRole("button", { name: "Edellinen" }).click();
    await expect(calendarDayHeader(page, dates[1])).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await page.getByRole("button", { name: "Seuraava" }).click();
    await expect(calendarDayHeader(page, dates[8])).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(calendarDayHeader(page, dates[9])).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  test("the remembered state is per player", async ({
    calendarPage: page,
    calendarSetup: { url, dates, tournamentId },
    loginAs
  }) => {
    await page.goto(url);
    await calendarDayHeader(page, dates[0]).click();
    await expect(calendarDayHeader(page, dates[0])).toHaveAttribute(
      "aria-expanded",
      "false"
    );

    // Another player of the same tournament in the same browser.
    const other = await createPlayer(tournamentId, {
      calendar: buildCalendar(dates, (i) => `Toinen ${i + 1}`)
    });
    await loginAs(other.user);
    await page.goto(playerPageUrl(tournamentId, other.userId));
    await expect(calendarDayHeader(page, dates[0])).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await expect(page.getByText("Toinen 1", { exact: true })).toBeVisible();
  });
});

test.describe("calendar Markdown: empty lines", () => {
  const setupWithEntry = async (
    { page, createTournament, loginAs },
    entry: string
  ) => {
    const times = tournamentTimes(7, 7);
    const tournament = await createTournament(times);
    const dates = tournamentDates(times.startTime, times.endTime);
    const calendar = buildCalendar(dates);
    calendar[0][1] = entry;
    const player = await createPlayer(tournament.id, { calendar });
    await loginAs(player.user);
    await page.goto(playerPageUrl(tournament.id, player.userId));
    return calendarDay(page, dates[0]).locator(".MuiAccordionDetails-root");
  };

  test("an empty line is shown as an empty paragraph", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const details = await setupWithEntry(
      { page, createTournament, loginAs },
      "Aamu\n\nIlta"
    );
    await expect(details.locator("p")).toHaveText(["Aamu", " ", "Ilta"]);
  });

  test("every extra empty line adds an empty paragraph", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const details = await setupWithEntry(
      { page, createTournament, loginAs },
      "Aamu\n\n\n\nIlta"
    );
    await expect(details.locator("p")).toHaveText([
      "Aamu",
      " ",
      " ",
      " ",
      "Ilta"
    ]);
  });

  test("Windows line endings are handled like normal ones", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const details = await setupWithEntry(
      { page, createTournament, loginAs },
      "Aamu\r\n\r\nIlta\r\nYö"
    );
    await expect(details.locator("p")).toHaveText(["Aamu", " ", "Ilta\nYö"]);
    await expect(details.locator("p").nth(2).locator("br")).toHaveCount(1);
  });

  test("a list can be ended with an empty line", async ({
    page,
    createTournament,
    loginAs
  }) => {
    const details = await setupWithEntry(
      { page, createTournament, loginAs },
      "- Luento\n- Sali\n\nMuuten kotona"
    );
    await expect(details.locator("li")).toHaveText(["Luento", "Sali"]);
    // The text after the list is a paragraph of its own, not in the last item.
    await expect(
      details.locator("li").filter({ hasText: "Muuten kotona" })
    ).toHaveCount(0);
    await expect(details.locator("p").last()).toHaveText("Muuten kotona");
  });
});
