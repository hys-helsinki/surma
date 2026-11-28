import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authConfig } from "../auth/[...nextauth]";
import {
  RingWithAssignments,
  TeamRingWithAssignments,
  UmpirePagePlayer
} from "../../../types/umpirepage";
import { umpirePagePlayerSelect } from "../../../lib/prisma-selects";

const isCurrentUserAuthorized = async (tournamentId, req, res) => {
  const session = await getServerSession(req, res, authConfig);
  if (!session || !tournamentId) return false;

  const umpire = await prisma.umpire.findFirst({
    where: {
      userId: session.user.id,
      tournamentId: tournamentId
    }
  });
  return !!umpire;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "POST") {
    const data = JSON.parse(req.body);
    // TODO make a dynamic route to supply tournament id as path parameter and move this before method check
    if (!(await isCurrentUserAuthorized(data.tournamentId, req, res))) {
      console.log("Unauthorized ring creation attempt!");
      return res.status(403).end();
    }

    if (!Array.isArray(data.assignments)) return res.status(400).end();
    const teamIds = Array.from(
      new Set<string>(
        data.assignments.flatMap((a) => [a.huntingTeamId, a.targetTeamId])
      )
    );
    const teamsInTournament = await prisma.team.count({
      where: { id: { in: teamIds }, tournamentId: data.tournamentId }
    });
    if (teamsInTournament !== teamIds.length) {
      return res.status(400).end();
    }

    const createdRing: TeamRingWithAssignments =
      await prisma.teamAssignmentRing.create({
        data: {
          name: data.name,
          tournamentId: data.tournamentId,
          assignments: {
            createMany: {
              data: data.assignments
            }
          }
        },
        include: {
          assignments: true
        }
      });

    const teams = await prisma.team.findMany({
      where: { tournamentId: data.tournamentId },
      include: {
        players: true
      }
    });

    let playerAssignments = [];

    createdRing.assignments.forEach((assignment) => {
      const hunterPlayers = teams.find(
        (team) => team.id === assignment.huntingTeamId
      ).players;

      const targetPlayers = teams
        .find((team) => team.id === assignment.targetTeamId)
        ?.players.filter((player) => player.state === "ACTIVE");

      hunterPlayers.forEach((hunter) => {
        targetPlayers.forEach((target) => {
          playerAssignments.push({
            hunterId: hunter.id,
            targetId: target.id,
            teamAssignmentRingId: createdRing.id
          });
        });
      });
    });

    await prisma.assignmentRing.create({
      data: {
        tournamentId: createdRing.tournamentId,
        name: createdRing.name,
        assignments: {
          createMany: {
            data: playerAssignments
          }
        }
      }
    });

    const updatedPlayers: UmpirePagePlayer[] = await prisma.player.findMany({
      where: { tournamentId: data.tournamentId },
      select: umpirePagePlayerSelect
    });

    const playerRings: RingWithAssignments[] =
      await prisma.assignmentRing.findMany({
        where: {
          tournamentId: data.tournamentId,
          assignments: {
            some: {}
          }
        },
        include: {
          assignments: true
        }
      });

    res.json({ createdRing, players: updatedPlayers, playerRings });
  }
}
