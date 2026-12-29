import { test, expect } from "./fixtures";
import type { Team } from "@prisma/client";
import {
  createPlayer,
  createRing,
  createTeam,
  makeUmpire
} from "./helpers/factories";
import { prisma } from "./helpers/db";

/*
 * These endpoints used to call their async authorization check without
 * `await`, so the (always truthy) Promise let every request through.
 * The API is called the same way the app does: a JSON string body without
 * a content type, which the handlers JSON.parse themselves.
 */

test.describe("PUT /api/user/update/[id]", () => {
  const update = { address: "Murtautujankatu 666" };

  test("player can update their own details", async ({
    playerPage,
    playerSetup,
    prisma
  }) => {
    const { player } = playerSetup;
    const res = await playerPage.request.put(
      `/api/user/update/${player.userId}`,
      { data: JSON.stringify(update) }
    );
    expect(res.status()).toBe(200);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.address).toBe(update.address);
  });

  test("another player cannot update someone else's details", async ({
    page,
    loginAs,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const attacker = await createPlayer(tournament.id);
    await loginAs(attacker.user);

    const res = await page.request.put(`/api/user/update/${player.userId}`, {
      data: JSON.stringify(update)
    });
    expect(res.status()).toBe(403);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.address).toBe(player.address);
  });

  test("anonymous visitor cannot update details", async ({
    page,
    playerSetup,
    prisma
  }) => {
    const { player } = playerSetup;
    const res = await page.request.put(`/api/user/update/${player.userId}`, {
      data: JSON.stringify(update)
    });
    expect(res.status()).toBe(403);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.address).toBe(player.address);
  });

  test("umpire of the tournament can update a player's details", async ({
    page,
    loginAs,
    createUser,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const umpire = await createUser({ tournamentId: tournament.id });
    await makeUmpire(umpire.id, tournament.id);
    await loginAs(umpire);

    const res = await page.request.put(`/api/user/update/${player.userId}`, {
      data: JSON.stringify(update)
    });
    expect(res.status()).toBe(200);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.address).toBe(update.address);
  });

  test("umpire of another tournament cannot update a player's details", async ({
    umpirePage,
    playerSetup,
    prisma
  }) => {
    const { player } = playerSetup;
    const res = await umpirePage.request.put(
      `/api/user/update/${player.userId}`,
      { data: JSON.stringify(update) }
    );
    expect(res.status()).toBe(403);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.address).toBe(player.address);
  });
});

test.describe("PATCH /api/player/[id]/state", () => {
  test("player cannot change a player's state", async ({
    playerPage,
    playerSetup,
    prisma
  }) => {
    const { player } = playerSetup;
    const res = await playerPage.request.patch(
      `/api/player/${player.id}/state`,
      { data: JSON.stringify({ state: "DEAD", teamGame: false }) }
    );
    expect(res.status()).toBe(403);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.state).toBe("ACTIVE");
  });

  test("umpire of the tournament can change a player's state", async ({
    page,
    loginAs,
    createUser,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const umpire = await createUser({ tournamentId: tournament.id });
    await makeUmpire(umpire.id, tournament.id);
    await loginAs(umpire);

    const res = await page.request.patch(`/api/player/${player.id}/state`, {
      data: JSON.stringify({ state: "DEAD", teamGame: false })
    });
    expect(res.status()).toBe(200);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.state).toBe("DEAD");
  });
});

test.describe("PUT /api/tournament/[id]/update", () => {
  test("player cannot update the tournament", async ({
    playerPage,
    playerSetup,
    prisma
  }) => {
    const { tournament } = playerSetup;
    const res = await playerPage.request.put(
      `/api/tournament/${tournament.id}/update`,
      { data: JSON.stringify({ name: "Kaapattu turnaus" }) }
    );
    expect(res.status()).toBe(403);
    const saved = await prisma.tournament.findUniqueOrThrow({
      where: { id: tournament.id }
    });
    expect(saved.name).toBe(tournament.name);
  });

  test("umpire can update their tournament", async ({
    umpirePage,
    umpireSetup,
    prisma
  }) => {
    const { tournament } = umpireSetup;
    const res = await umpirePage.request.put(
      `/api/tournament/${tournament.id}/update`,
      { data: JSON.stringify({ name: `${tournament.name} (muokattu)` }) }
    );
    expect(res.status()).toBe(200);
    const saved = await prisma.tournament.findUniqueOrThrow({
      where: { id: tournament.id }
    });
    expect(saved.name).toBe(`${tournament.name} (muokattu)`);
  });
});

test.describe("PATCH /api/player/[id]", () => {
  test("another player cannot update someone else's player data", async ({
    page,
    loginAs,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const attacker = await createPlayer(tournament.id);
    await loginAs(attacker.user);

    const res = await page.request.patch(`/api/player/${player.userId}`, {
      data: JSON.stringify({ alias: "Kaapattu" })
    });
    expect(res.status()).toBe(403);
    const saved = await prisma.player.findUniqueOrThrow({
      where: { id: player.id }
    });
    expect(saved.alias).toBe(player.alias);
  });
});

test.describe("POST /api/player/[id]/wanted", () => {
  test("player cannot issue a wanted notice", async ({
    playerPage,
    playerSetup
  }) => {
    const { player } = playerSetup;
    const res = await playerPage.request.post(
      `/api/player/${player.id}/wanted`
    );
    expect(res.status()).toBe(403);
  });
});

test.describe("POST /api/sign-cloudinary-params", () => {
  const sign = (
    page: import("@playwright/test").Page,
    tournamentId: string,
    userId: string
  ) =>
    page.request.post("/api/sign-cloudinary-params", {
      data: {
        paramsToSign: {
          public_id: userId,
          folder: `hys_surma/${tournamentId}`,
          timestamp: Math.floor(Date.now() / 1000)
        }
      }
    });

  test("player can sign an upload of their own picture", async ({
    playerPage,
    playerSetup
  }) => {
    const { tournament, player } = playerSetup;
    const res = await sign(playerPage, tournament.id, player.userId);
    expect(res.status()).toBe(200);
    expect((await res.json()).signature).toBeTruthy();
  });

  test("player cannot sign an upload over another player's picture", async ({
    playerPage,
    playerSetup
  }) => {
    const { tournament } = playerSetup;
    const other = await createPlayer(tournament.id);
    const res = await sign(playerPage, tournament.id, other.userId);
    expect(res.status()).toBe(403);
  });

  test("anonymous visitor cannot sign uploads", async ({
    page,
    playerSetup
  }) => {
    const { tournament, player } = playerSetup;
    const res = await sign(page, tournament.id, player.userId);
    expect(res.status()).toBe(403);
  });
});

test.describe("ring endpoints", () => {
  test("non-umpire cannot create a ring", async ({
    playerPage,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const other = await createPlayer(tournament.id);
    const res = await playerPage.request.post("/api/tournament/rings", {
      data: JSON.stringify({
        name: "Kaapattu rinki",
        tournamentId: tournament.id,
        assignments: [{ hunterId: player.id, targetId: other.id }]
      })
    });
    expect(res.status()).toBe(403);
    expect(
      await prisma.assignmentRing.count({
        where: { tournamentId: tournament.id }
      })
    ).toBe(0);
  });

  test("non-umpire cannot delete a ring or an assignment", async ({
    playerPage,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const other = await createPlayer(tournament.id);
    const ring = await createRing(tournament.id, [player, other]);

    const ringRes = await playerPage.request.delete("/api/tournament/rings", {
      data: JSON.stringify({ ringId: ring.id, tournamentId: tournament.id })
    });
    expect(ringRes.status()).toBe(403);

    const assignment = await prisma.assignment.findFirstOrThrow({
      where: { ringId: ring.id }
    });
    const assignmentRes = await playerPage.request.delete(
      "/api/tournament/assignments",
      { data: assignment.id }
    );
    expect(assignmentRes.status()).toBe(403);

    expect(await prisma.assignment.count({ where: { ringId: ring.id } })).toBe(
      2
    );
  });

  test("umpire of another tournament cannot delete a ring", async ({
    umpirePage,
    umpireSetup,
    playerSetup,
    prisma
  }) => {
    const { tournament, player } = playerSetup;
    const other = await createPlayer(tournament.id);
    const ring = await createRing(tournament.id, [player, other]);

    // Claiming their own tournament's id doesn't make the foreign ring theirs.
    const res = await umpirePage.request.delete("/api/tournament/rings", {
      data: JSON.stringify({
        ringId: ring.id,
        tournamentId: umpireSetup.tournament.id
      })
    });
    expect([403, 404]).toContain(res.status());
    expect(
      await prisma.assignmentRing.findUnique({ where: { id: ring.id } })
    ).not.toBeNull();
  });

  test("player lists in API responses only include the tournament's own players", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const { tournament } = umpireSetup;
    const mine = await createPlayer(tournament.id);
    const res = await umpirePage.request.patch(`/api/player/${mine.id}/state`, {
      data: JSON.stringify({ state: "DETECTIVE", teamGame: false })
    });
    expect(res.status()).toBe(200);
    const { updatedPlayerList } = await res.json();
    const ids = updatedPlayerList.map((p: { id: string }) => p.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(playerSetup.player.id);
  });
});

/*
 * Ring and assignment endpoints must not accept or touch data from other
 * tournaments, and anonymous calls must get a 403 instead of crashing on a
 * missing session.
 */

/** A team tournament setup: two teams with two players each. */
const createTeamsWithPlayers = async (tournamentId: string) => {
  const teams = await Promise.all([
    createTeam(tournamentId),
    createTeam(tournamentId)
  ]);
  for (const team of teams) {
    await createPlayer(tournamentId, { teamId: team.id });
    await createPlayer(tournamentId, { teamId: team.id });
  }
  return teams;
};

/** A team ring where `hunting` hunts `target`, with matching player assignments. */
const createTeamRing = async (
  tournamentId: string,
  hunting: Team,
  target: Team
) => {
  const teamRing = await prisma.teamAssignmentRing.create({
    data: {
      name: `E2E-tiimirinki ${Math.random().toString(36).slice(2, 8)}`,
      tournamentId,
      assignments: {
        create: { huntingTeamId: hunting.id, targetTeamId: target.id }
      }
    },
    include: { assignments: true }
  });
  const [hunters, targets] = await Promise.all(
    [hunting, target].map((team) =>
      prisma.player.findMany({ where: { teamId: team.id } })
    )
  );
  await prisma.assignmentRing.create({
    data: {
      name: teamRing.name,
      tournamentId,
      assignments: {
        createMany: {
          data: hunters.flatMap((h) =>
            targets.map((t) => ({
              hunterId: h.id,
              targetId: t.id,
              teamAssignmentRingId: teamRing.id
            }))
          )
        }
      }
    }
  });
  return teamRing;
};

/** Empty rings in another tournament that cleanups must leave alone. */
const createForeignEmptyRings = async (tournamentId: string, name?: string) => {
  const ring = await prisma.assignmentRing.create({
    data: { tournamentId, name: name ?? "Vieras tyhjä rinki" }
  });
  const teamRing = await prisma.teamAssignmentRing.create({
    data: { tournamentId, name: name ?? "Vieras tyhjä tiimirinki" }
  });
  return { ring, teamRing };
};

const expectRingsToExist = async (rings: {
  ring: { id: string };
  teamRing: { id: string };
}) => {
  expect(
    await prisma.assignmentRing.findUnique({ where: { id: rings.ring.id } })
  ).not.toBeNull();
  expect(
    await prisma.teamAssignmentRing.findUnique({
      where: { id: rings.teamRing.id }
    })
  ).not.toBeNull();
};

test.describe("anonymous calls to ring endpoints", () => {
  test("get 403 instead of a server error", async ({ page, playerSetup }) => {
    const { tournament, player } = playerSetup;
    const other = await createPlayer(tournament.id);
    const ring = await createRing(tournament.id, [player, other]);
    const assignment = await prisma.assignment.findFirstOrThrow({
      where: { ringId: ring.id }
    });
    const [team1, team2] = await createTeamsWithPlayers(tournament.id);
    const teamRing = await createTeamRing(tournament.id, team1, team2);

    const requests = [
      page.request.post("/api/tournament/rings", {
        data: JSON.stringify({
          name: "Anonyymi rinki",
          tournamentId: tournament.id,
          assignments: [{ hunterId: player.id, targetId: other.id }]
        })
      }),
      page.request.post("/api/tournament/assignments", {
        data: JSON.stringify([
          { ringId: ring.id, hunterId: other.id, targetId: player.id }
        ])
      }),
      page.request.delete("/api/tournament/assignments", {
        data: assignment.id
      }),
      page.request.post("/api/team-rings/create", {
        data: JSON.stringify({
          name: "Anonyymi tiimirinki",
          tournamentId: tournament.id,
          assignments: [{ huntingTeamId: team2.id, targetTeamId: team1.id }]
        })
      }),
      page.request.delete("/api/team-rings/delete", {
        data: JSON.stringify({
          ringId: teamRing.id,
          tournamentId: tournament.id
        })
      }),
      page.request.post("/api/team-assignments/create", {
        data: JSON.stringify([
          {
            teamAssignmentRingId: teamRing.id,
            huntingTeamId: team2.id,
            targetTeamId: team1.id
          }
        ])
      }),
      page.request.delete("/api/team-assignments/delete", {
        data: teamRing.assignments[0].id
      })
    ];
    for (const res of await Promise.all(requests)) {
      expect(res.status(), res.url()).toBe(403);
    }
    expect(await prisma.assignment.count({ where: { ringId: ring.id } })).toBe(
      2
    );
    expect(
      await prisma.teamAssignment.count({
        where: { teamAssignmentRingId: teamRing.id }
      })
    ).toBe(1);
  });
});

test.describe("ring endpoints reject other tournaments' data", () => {
  test("umpire cannot create a ring with another tournament's players", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const { tournament } = umpireSetup;
    const mine = await createPlayer(tournament.id);
    const res = await umpirePage.request.post("/api/tournament/rings", {
      data: JSON.stringify({
        name: "Sekarinki",
        tournamentId: tournament.id,
        assignments: [
          { hunterId: mine.id, targetId: playerSetup.player.id },
          { hunterId: playerSetup.player.id, targetId: mine.id }
        ]
      })
    });
    expect(res.status()).toBe(400);
    expect(
      await prisma.assignmentRing.count({
        where: { tournamentId: tournament.id }
      })
    ).toBe(0);
    expect(
      await prisma.assignment.count({
        where: { hunterId: playerSetup.player.id }
      })
    ).toBe(0);
  });

  test("umpire cannot add another tournament's players to their ring", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const { tournament } = umpireSetup;
    const mine = [
      await createPlayer(tournament.id),
      await createPlayer(tournament.id)
    ];
    const ring = await createRing(tournament.id, mine);

    const res = await umpirePage.request.post("/api/tournament/assignments", {
      data: JSON.stringify([
        {
          ringId: ring.id,
          hunterId: mine[0].id,
          targetId: playerSetup.player.id
        }
      ])
    });
    expect(res.status()).toBe(403);
    expect(await prisma.assignment.count({ where: { ringId: ring.id } })).toBe(
      2
    );
  });

  test("umpire cannot smuggle assignments into a foreign ring after an authorized one", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const { tournament, player } = playerSetup;
    const foreignPlayers = [player, await createPlayer(tournament.id)];
    const foreignRing = await createRing(tournament.id, foreignPlayers);
    const mine = [
      await createPlayer(umpireSetup.tournament.id),
      await createPlayer(umpireSetup.tournament.id)
    ];
    const myRing = await createRing(umpireSetup.tournament.id, mine);

    const res = await umpirePage.request.post("/api/tournament/assignments", {
      data: JSON.stringify([
        { ringId: myRing.id, hunterId: mine[0].id, targetId: mine[1].id },
        {
          ringId: foreignRing.id,
          hunterId: foreignPlayers[0].id,
          targetId: foreignPlayers[1].id
        }
      ])
    });
    expect(res.status()).toBe(403);
    expect(
      await prisma.assignment.count({ where: { ringId: foreignRing.id } })
    ).toBe(2);
    expect(
      await prisma.assignment.count({ where: { ringId: myRing.id } })
    ).toBe(2);
  });

  test("umpire cannot create a team ring with another tournament's team", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const { tournament } = umpireSetup;
    const [myTeam] = await createTeamsWithPlayers(tournament.id);
    const [foreignTeam] = await createTeamsWithPlayers(
      playerSetup.tournament.id
    );

    const res = await umpirePage.request.post("/api/team-rings/create", {
      data: JSON.stringify({
        name: "Sekatiimirinki",
        tournamentId: tournament.id,
        assignments: [
          { huntingTeamId: myTeam.id, targetTeamId: foreignTeam.id }
        ]
      })
    });
    expect(res.status()).toBe(400);
    expect(
      await prisma.teamAssignmentRing.count({
        where: { tournamentId: tournament.id }
      })
    ).toBe(0);
  });

  test("umpire cannot add another tournament's team or ring to team assignments", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const [team1, team2] = await createTeamsWithPlayers(
      umpireSetup.tournament.id
    );
    const myTeamRing = await createTeamRing(
      umpireSetup.tournament.id,
      team1,
      team2
    );
    const [foreign1, foreign2] = await createTeamsWithPlayers(
      playerSetup.tournament.id
    );
    const foreignTeamRing = await createTeamRing(
      playerSetup.tournament.id,
      foreign1,
      foreign2
    );

    const payloads = [
      // A foreign team in the umpire's own ring
      [
        {
          teamAssignmentRingId: myTeamRing.id,
          huntingTeamId: team2.id,
          targetTeamId: foreign1.id
        }
      ],
      // An authorized entry followed by one for a foreign ring
      [
        {
          teamAssignmentRingId: myTeamRing.id,
          huntingTeamId: team2.id,
          targetTeamId: team1.id
        },
        {
          teamAssignmentRingId: foreignTeamRing.id,
          huntingTeamId: foreign2.id,
          targetTeamId: foreign1.id
        }
      ]
    ];
    for (const payload of payloads) {
      const res = await umpirePage.request.post(
        "/api/team-assignments/create",
        { data: JSON.stringify(payload) }
      );
      expect(res.status()).toBe(403);
    }
    for (const ring of [myTeamRing, foreignTeamRing]) {
      expect(
        await prisma.teamAssignment.count({
          where: { teamAssignmentRingId: ring.id }
        })
      ).toBe(1);
    }
  });
});

test.describe("ring cleanups stay within the tournament", () => {
  for (const teamGame of [false, true]) {
    test(`killing a player keeps other tournaments' empty rings (teamGame: ${teamGame})`, async ({
      umpirePage,
      umpireSetup,
      playerSetup
    }) => {
      const foreignRings = await createForeignEmptyRings(
        playerSetup.tournament.id
      );
      const mine = [
        await createPlayer(umpireSetup.tournament.id),
        await createPlayer(umpireSetup.tournament.id)
      ];
      await createRing(umpireSetup.tournament.id, mine);

      const res = await umpirePage.request.patch(
        `/api/player/${mine[0].id}/state`,
        { data: JSON.stringify({ state: "DEAD", teamGame }) }
      );
      expect(res.status()).toBe(200);
      await expectRingsToExist(foreignRings);
    });
  }

  test("deleting an assignment keeps other tournaments' empty rings", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const foreignRings = await createForeignEmptyRings(
      playerSetup.tournament.id
    );
    const mine = [
      await createPlayer(umpireSetup.tournament.id),
      await createPlayer(umpireSetup.tournament.id)
    ];
    const ring = await createRing(umpireSetup.tournament.id, mine);
    const assignment = await prisma.assignment.findFirstOrThrow({
      where: { ringId: ring.id }
    });

    const res = await umpirePage.request.delete("/api/tournament/assignments", {
      data: assignment.id
    });
    expect(res.status()).toBe(200);
    await expectRingsToExist(foreignRings);
  });

  test("deleting a team assignment keeps other tournaments' empty rings", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const foreignRings = await createForeignEmptyRings(
      playerSetup.tournament.id
    );
    const [team1, team2] = await createTeamsWithPlayers(
      umpireSetup.tournament.id
    );
    const teamRing = await createTeamRing(
      umpireSetup.tournament.id,
      team1,
      team2
    );

    const res = await umpirePage.request.delete(
      "/api/team-assignments/delete",
      { data: teamRing.assignments[0].id }
    );
    expect(res.status()).toBe(200);
    // The umpire's own ring became empty and is cleaned up.
    expect(
      await prisma.teamAssignmentRing.findUnique({ where: { id: teamRing.id } })
    ).toBeNull();
    await expectRingsToExist(foreignRings);
  });

  test("deleting a team ring keeps another tournament's empty ring with the same name", async ({
    umpirePage,
    umpireSetup,
    playerSetup
  }) => {
    const [team1, team2] = await createTeamsWithPlayers(
      umpireSetup.tournament.id
    );
    const teamRing = await createTeamRing(
      umpireSetup.tournament.id,
      team1,
      team2
    );
    const foreignRings = await createForeignEmptyRings(
      playerSetup.tournament.id,
      teamRing.name
    );

    const res = await umpirePage.request.delete("/api/team-rings/delete", {
      data: JSON.stringify({
        ringId: teamRing.id,
        tournamentId: umpireSetup.tournament.id
      })
    });
    expect(res.status()).toBe(200);
    expect(
      await prisma.assignmentRing.count({
        where: { tournamentId: umpireSetup.tournament.id }
      })
    ).toBe(0);
    await expectRingsToExist(foreignRings);
  });
});

test.describe("player pages of other tournaments", () => {
  for (const [name, path] of [
    ["player page", "users"],
    ["target page", "targets"]
  ]) {
    test(`umpire cannot open another tournament's ${name} through their own tournament's URL`, async ({
      umpirePage,
      umpireSetup,
      playerSetup
    }) => {
      const res = await umpirePage.request.get(
        `/tournaments/${umpireSetup.tournament.id}/${path}/${playerSetup.player.userId}`,
        { maxRedirects: 0 }
      );
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toBe("/personal");
    });
  }
});

test.describe("POST /api/player/create", () => {
  const playerData = (tournamentId: string, userId: string) =>
    JSON.stringify({
      tournamentId,
      userId,
      alias: "Varjo",
      address: "Testikatu 1, Helsinki",
      learningInstitution: "Helsingin yliopisto"
    });

  test("user can create their own player", async ({
    page,
    loginAs,
    createTournament,
    createUser,
    prisma
  }) => {
    const tournament = await createTournament();
    const user = await createUser({ tournamentId: tournament.id });
    await loginAs(user);

    const res = await page.request.post("/api/player/create", {
      data: playerData(tournament.id, user.id)
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).player.alias).toBe("Varjo");
    const saved = await prisma.player.findUniqueOrThrow({
      where: { userId: user.id }
    });
    expect(saved.learningInstitution).toBe("Helsingin yliopisto");
  });

  test("anonymous visitor cannot create a player", async ({
    page,
    createTournament,
    createUser,
    prisma
  }) => {
    const tournament = await createTournament();
    const user = await createUser({ tournamentId: tournament.id });

    const res = await page.request.post("/api/player/create", {
      data: playerData(tournament.id, user.id)
    });
    expect(res.status()).toBe(401);
    expect(
      await prisma.player.findUnique({ where: { userId: user.id } })
    ).toBe(null);
  });

  test("user cannot create a player for someone else", async ({
    page,
    loginAs,
    createTournament,
    createUser,
    prisma
  }) => {
    const tournament = await createTournament();
    const victim = await createUser({ tournamentId: tournament.id });
    const attacker = await createUser({ tournamentId: tournament.id });
    await loginAs(attacker);

    const res = await page.request.post("/api/player/create", {
      data: playerData(tournament.id, victim.id)
    });
    expect(res.status()).toBe(403);
    expect(
      await prisma.player.findUnique({ where: { userId: victim.id } })
    ).toBe(null);
  });
});
